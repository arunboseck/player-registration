import { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { getTournamentById, addTournamentRegistration, uploadPhotoToStorage, getPlayerByMobile, addPlayer, getActiveBanForPlayer, getActiveBanForMobile } from '../utils/firebaseStorage';
import { ref as dbRef, get } from 'firebase/database';
import { database } from '../firebase/config';
import PhotoCropModal from '../components/PhotoCropModal';
import './TournamentRegister.css';

/**
 * Humanized ban duration, e.g. "1 day", "2 months", "1 year 3 months".
 * Uses the same "ago"-style calendar math as relative-time helpers, but
 * expressed as a flat span between two dates rather than relative to now.
 */
const formatBanDuration = (startDate, endDate) => {
  if (!startDate || !endDate) return '';
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return '';

  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();
  let days = end.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonth = new Date(end.getFullYear(), end.getMonth(), 0);
    days += prevMonth.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const parts = [];
  if (years > 0) parts.push(`${years} year${years > 1 ? 's' : ''}`);
  if (months > 0) parts.push(`${months} month${months > 1 ? 's' : ''}`);
  if (days > 0 || parts.length === 0) parts.push(`${days} day${days !== 1 ? 's' : ''}`);

  return parts.join(' ');
};

/**
 * UPI's "tn" (transaction note) is only reliably shown by payment apps when
 * it's short (most apps truncate or drop it beyond ~25 chars) and when a
 * "tr" (transaction reference) is also present - some apps' QR scanners
 * (notably Google Pay's in-app scanner) skip rendering the note entirely
 * without one. Keeping the note short and always including a reference
 * fixes the note not appearing when scanning the QR with GPay's scanner.
 */
const buildUpiNote = (tournament) => {
  const note = tournament.name || '';
  return note.length > 25 ? note.slice(0, 25) : note;
};

const buildUpiRef = (tournament) => {
  // tr must be alphanumeric plus . and - only, max 35 chars
  return `TRN${(tournament.id || '').replace(/[^a-zA-Z0-9.-]/g, '').slice(0, 30)}`;
};

/*
 * App-specific UPI deep links (same payload as the QR code, just a
 * different URI scheme per app). NOTE: NPCI's UPI Consolidated Circular
 * (clause 7.9) requires Payer PSPs to block P2P intent-based transactions -
 * i.e. any app-to-app "pay" link (this button, a QR scan, doesn't matter)
 * targeting a *personal* VPA can be declined by the payer's bank with a
 * generic "bank limit reached" / "transaction failed" message. This is a
 * regulatory restriction enforced by the banks, not something a website can
 * work around via the URL payload (dropping the note, changing the amount
 * format, etc. does not change this). If a payer's bank enforces it, they
 * must fall back to scanning the QR code or paying manually via the UPI ID /
 * phone number below - both still work since the app treats that as a
 * normal person-initiated payment rather than a merchant-site redirect.
 */
const buildUpiAppLink = (tournament, scheme) => {
  const params = `pa=${encodeURIComponent(tournament.upiId)}&pn=${encodeURIComponent(tournament.upiPayeeName || tournament.name)}&am=${encodeURIComponent(tournament.entryFee)}&cu=INR&tn=${encodeURIComponent(buildUpiNote(tournament))}&tr=${encodeURIComponent(buildUpiRef(tournament))}`;
  return `${scheme}?${params}`;
};

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const POSITIONS = [
  'ALL ROUNDER', 'LEFT ARM MEDIUM (BOWLING)', 'LEFT ARM FAST MEDIUM (BOWLING)',
  'LEFT ARM FAST (BOWLING)', 'LEFT HAND BATTING (BATTER)', 'RIGHT ARM MEDIUM (BOWLING)',
  'RIGHT ARM FAST MEDIUM (BOWLING)', 'RIGHT ARM FAST (BOWLING)', 'RIGHT HAND BATTING (BATTER)',
  'WICKET KEEPER BATTER'
];

const TournamentRegister = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState(null);
  const [loading, setLoading] = useState(true);
  const [success, setSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '', mobile: '', dateOfBirth: '', bloodGroup: '', place: '', position: '', photo: '',
    jerseyName: '', jerseyNumber: '', tshirtSize: '', shortSize: '', sleeveType: ''
  });
  const [dob, setDob] = useState({ day: '', month: '', year: '' });
  const [rawPhotoForCrop, setRawPhotoForCrop] = useState(null);
  const dayRef = useRef(null);
  const monthRef = useRef(null);
  const yearRef = useRef(null);

  // Refs for mandatory fields, used to auto-scroll/focus the first missing
  // field on submit (iOS Safari does not show/scroll to its native
  // required-field validation UI, so we handle this ourselves).
  const nameRef = useRef(null);
  const mobileRef = useRef(null);
  const bloodGroupRef = useRef(null);
  const placeRef = useRef(null);
  const positionRef = useRef(null);
  const photoRef = useRef(null);
  const jerseyNameRef = useRef(null);
  const jerseyNumberRef = useRef(null);
  const tshirtSizeRef = useRef(null);
  const shortSizeRef = useRef(null);
  const sleeveTypeRef = useRef(null);
  const paymentScreenshotRef = useRef(null);

  // Scrolls the given field into view, focuses it, and shows the error message.
  const goToInvalidField = (ref, message) => {
    setError(true);
    setErrorMessage(message);
    setTimeout(() => {
      setError(false);
      setErrorMessage('');
    }, 5000);
    if (ref?.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Delay focus slightly so it happens after the smooth scroll settles.
      setTimeout(() => ref.current?.focus(), 300);
    }
  };

  // Two-step registration states
  const [showSearch, setShowSearch] = useState(true);
  const [searchMobile, setSearchMobile] = useState('');
  const [searching, setSearching] = useState(false);
  const [foundPlayer, setFoundPlayer] = useState(null);
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [alreadyRegisteredPlayer, setAlreadyRegisteredPlayer] = useState(null);
  const [banned, setBanned] = useState(false);
  const [bannedInfo, setBannedInfo] = useState(null);

  // UPI payment states
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);
  const [upiPhoneCopied, setUpiPhoneCopied] = useState(false);

  useEffect(() => {
    const loadTournament = async () => {
      try {
        setLoading(true);
        const tournamentData = await getTournamentById(id);
        if (tournamentData) {
          setTournament(tournamentData);
          // If the organizer has disabled "Join with Existing Player", skip
          // straight to the new-player registration form.
          if (tournamentData.allowExistingPlayerSearch === false) {
            setShowSearch(false);
            setShowRegisterForm(true);
          }
        }
      } catch (error) {
        console.error('Error loading tournament:', error);
      } finally {
        setLoading(false);
      }
    };
    loadTournament();
  }, [id]);

  // Generate the UPI QR code once the tournament (with payment settings) is loaded
  useEffect(() => {
    const generateQr = async () => {
      if (tournament?.paymentEnabled && tournament?.upiId && tournament?.entryFee) {
        try {
          const upiUrl = `upi://pay?pa=${encodeURIComponent(tournament.upiId)}&pn=${encodeURIComponent(tournament.upiPayeeName || tournament.name)}&am=${encodeURIComponent(tournament.entryFee)}&cu=INR&tn=${encodeURIComponent(buildUpiNote(tournament))}&tr=${encodeURIComponent(buildUpiRef(tournament))}`;
          const dataUrl = await QRCode.toDataURL(upiUrl, {
            width: 260,
            margin: 1,
            color: { dark: '#1e293b', light: '#ffffff' }
          });
          setQrCodeDataUrl(dataUrl);
        } catch (err) {
          console.error('Error generating UPI QR code:', err);
        }
      }
    };
    generateQr();
  }, [tournament]);

  const handleCopyUpiId = () => {
    if (tournament?.upiId) {
      navigator.clipboard.writeText(tournament.upiId).then(() => {
        setUpiCopied(true);
        setTimeout(() => setUpiCopied(false), 2000);
      }).catch(() => {});
    }
  };

  const handleCopyUpiPhoneNumber = () => {
    if (tournament?.upiPhoneNumber) {
      navigator.clipboard.writeText(tournament.upiPhoneNumber).then(() => {
        setUpiPhoneCopied(true);
        setTimeout(() => setUpiPhoneCopied(false), 2000);
      }).catch(() => {});
    }
  };

  const handlePaymentScreenshotChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setPaymentError('');
      const reader = new FileReader();
      reader.onloadend = () => {
        setPaymentScreenshot(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSearchPlayer = async () => {
    if (!searchMobile.trim() || searchMobile.length < 10) {
      setError(true);
      setErrorMessage('Please enter a valid 10-digit mobile number');
      setTimeout(() => setError(false), 3000);
      return;
    }

    setSearching(true);
    setFoundPlayer(null);
    setAlreadyRegistered(false);
    setAlreadyRegisteredPlayer(null);

    try {
      const player = await getPlayerByMobile(searchMobile.trim());

      if (player) {
        // Check if this player is currently banned from registering
        const activeBan = await getActiveBanForPlayer(player.id) || await getActiveBanForMobile(player.mobile);
        if (activeBan) {
          setBanned(true);
          setBannedInfo({ ...activeBan, photo: player.photo || '', playerName: player.name || '' });
          setSearching(false);
          return;
        }

        // Check if player is already registered for this tournament
        const sanitizedMobile = searchMobile.trim().replace(/[^0-9]/g, '');
        const uniqueRegistrationKey = `${id}_${sanitizedMobile}`;
        const uniqueCheckRef = dbRef(database, `tournament_registrations_unique/${uniqueRegistrationKey}`);
        const uniqueSnapshot = await get(uniqueCheckRef);

        if (uniqueSnapshot.exists()) {
          // Player is already registered
          console.log('Already registered player data:', player);
          console.log('Player photo URL:', player.photo);
          setAlreadyRegistered(true);
          setAlreadyRegisteredPlayer({
            ...player,
            tournamentName: tournament.name
          });
        } else {
          // Player found and not registered yet
          setFoundPlayer(player);
        }
      } else {
        setError(true);
        setErrorMessage('No player found with this mobile number. Click "Register New Player" to continue.');
        setTimeout(() => setError(false), 5000);
      }
    } catch (error) {
      console.error('Error searching player:', error);
      setError(true);
      setErrorMessage('Error searching for player. Please try again.');
      setTimeout(() => setError(false), 3000);
    } finally {
      setSearching(false);
    }
  };

  const handleQuickJoin = async () => {
    if (!foundPlayer) return;

    // Defensive re-check: block registration if the player was banned since being found
    const activeBan = await getActiveBanForPlayer(foundPlayer.id) || await getActiveBanForMobile(foundPlayer.mobile);
    if (activeBan) {
      setBanned(true);
      setBannedInfo({ ...activeBan, photo: foundPlayer.photo || '', playerName: foundPlayer.name || '' });
      setFoundPlayer(null);
      return;
    }

    // Require payment screenshot when payment collection is enabled for this tournament
    if (tournament?.paymentEnabled && !paymentScreenshot) {
      setPaymentError('Please upload your payment screenshot to complete registration.');
      return;
    }

    setSubmitting(true);
    setIsSubmitting(true);

    try {
      let paymentScreenshotURL = '';
      if (tournament?.paymentEnabled && paymentScreenshot) {
        const tempId = `pay_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        paymentScreenshotURL = await uploadPhotoToStorage(paymentScreenshot, tempId);
      }

      const registrationData = {
        name: foundPlayer.name,
        mobile: foundPlayer.mobile,
        dateOfBirth: foundPlayer.dateOfBirth,
        bloodGroup: foundPlayer.bloodGroup,
        place: foundPlayer.place,
        position: foundPlayer.position,
        photo: foundPlayer.photo || '',
        registeredAt: new Date().toISOString(),
        ...(tournament?.paymentEnabled && {
          paymentStatus: 'pending',
          paymentScreenshot: paymentScreenshotURL,
          utrNumber: utrNumber.trim(),
          entryFee: tournament.entryFee,
        }),
      };

      const result = await addTournamentRegistration(id, registrationData, tournament?.registrationFields || {});

      if (!result.success) {
        // Player is already registered - show the already registered modal
        setAlreadyRegistered(true);
        setAlreadyRegisteredPlayer({
          ...foundPlayer,
          tournamentName: tournament.name
        });
        setFoundPlayer(null);
      } else {
        // Success - show success message and reset
        setSuccess(true);
        setSuccessMessage(`🎉 ${foundPlayer.name} successfully registered for ${tournament.name}!`);

        // Reset search form after 3 seconds
        setTimeout(() => {
          setFoundPlayer(null);
          setSearchMobile('');
          setSuccess(false);
        }, 3000);
        setPaymentScreenshot('');
        setUtrNumber('');
      }
    } catch (error) {
      console.error('Error registering player:', error);
      setError(true);
      setErrorMessage('Failed to register. Please try again.');
      setTimeout(() => setError(false), 4000);
    } finally {
      setSubmitting(false);
      setIsSubmitting(false);
    }
  };

  const handleShowRegisterForm = () => {
    setShowSearch(false);
    setShowRegisterForm(true);
    // Pre-fill mobile if searched
    if (searchMobile.trim()) {
      setFormData(prev => ({ ...prev, mobile: searchMobile.trim() }));
    }
  };

  const handleBackToSearch = () => {
    setShowSearch(true);
    setShowRegisterForm(false);
    setFoundPlayer(null);
    setSearchMobile('');
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'mobile') {
      // Allow only digits, max 10 characters (no spaces or special characters)
      const digitsOnly = value.replace(/[^0-9]/g, '').slice(0, 10);
      setFormData((prev) => ({ ...prev, mobile: digitsOnly }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleDobChange = (field, value) => {
    // Allow only numbers
    const numericValue = value.replace(/[^0-9]/g, '');

    if (field === 'day') {
      if (numericValue.length <= 2) {
        const dayValue = numericValue === '' ? '' : Math.min(parseInt(numericValue) || 0, 31).toString();
        setDob((prev) => ({ ...prev, day: dayValue }));
        if (numericValue.length === 2) {
          monthRef.current?.focus();
        }
      }
    } else if (field === 'month') {
      if (numericValue.length <= 2) {
        const monthValue = numericValue === '' ? '' : Math.min(parseInt(numericValue) || 0, 12).toString();
        setDob((prev) => ({ ...prev, month: monthValue }));
        if (numericValue.length === 2) {
          yearRef.current?.focus();
        }
      }
    } else if (field === 'year') {
      if (numericValue.length <= 4) {
        setDob((prev) => ({ ...prev, year: numericValue }));
      }
    }

    // Update formData with combined date
    const newDob = { ...dob, [field]: numericValue };
    if (newDob.day && newDob.month && newDob.year && newDob.year.length === 4) {
      const formattedDate = `${newDob.year}-${newDob.month.padStart(2, '0')}-${newDob.day.padStart(2, '0')}`;
      setFormData((prev) => ({ ...prev, dateOfBirth: formattedDate }));
    }
  };

  const handleDobKeyDown = (field, e) => {
    // Handle backspace to go to previous field
    if (e.key === 'Backspace') {
      if (field === 'month' && dob.month === '') {
        dayRef.current?.focus();
      } else if (field === 'year' && dob.year === '') {
        monthRef.current?.focus();
      }
    }
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        // Hold the raw upload aside and open the crop modal; the cropped
        // result (not the raw upload) is what actually lands in formData.
        setRawPhotoForCrop(reader.result);
      };
      reader.readAsDataURL(file);
    }
    // Allow re-selecting the same file later (e.g. after cancelling a crop).
    e.target.value = '';
  };

  const handleCropSave = (croppedDataUrl) => {
    setFormData((prev) => ({ ...prev, photo: croppedDataUrl }));
    setRawPhotoForCrop(null);
  };

  const handleCropCancel = () => {
    setRawPhotoForCrop(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Prevent multiple submissions
    if (submitting) {
      return;
    }

    // Validate every mandatory field in the order it appears on the form,
    // and auto-scroll/focus the first one that's missing so the user can
    // fill it in right away (iOS Safari doesn't show/scroll to its own
    // native required-field validation UI, so we can't rely on that alone).
    if (!formData.name.trim()) {
      goToInvalidField(nameRef, 'Please enter the player\'s full name.');
      return;
    }
    if (!formData.mobile || formData.mobile.length < 10) {
      goToInvalidField(mobileRef, 'Please enter a valid 10-digit mobile number.');
      return;
    }
    const regFields = tournament?.registrationFields || {};
    if (regFields.dateOfBirth !== false && !formData.dateOfBirth) {
      goToInvalidField(dayRef, 'Please enter the player\'s date of birth.');
      return;
    }
    if (regFields.bloodGroup !== false && !formData.bloodGroup) {
      goToInvalidField(bloodGroupRef, 'Please select a blood group.');
      return;
    }
    if (regFields.place !== false && !formData.place.trim()) {
      goToInvalidField(placeRef, 'Please enter the player\'s place.');
      return;
    }
    if (regFields.position !== false && !formData.position) {
      goToInvalidField(positionRef, 'Please select a position.');
      return;
    }
    if (regFields.photo !== false && !formData.photo) {
      goToInvalidField(photoRef, 'Player photo is required. Please upload a photo before submitting.');
      return;
    }
    if (tournament?.showJerseyDetails !== false) {
      const jerseyFields = tournament?.jerseyFields || {};
      if (jerseyFields.jerseyName !== false && !formData.jerseyName.trim()) {
        goToInvalidField(jerseyNameRef, 'Please enter the jersey name.');
        return;
      }
      if (jerseyFields.jerseyNumber !== false && !formData.jerseyNumber.trim()) {
        goToInvalidField(jerseyNumberRef, 'Please enter the jersey number.');
        return;
      }
      if (jerseyFields.tshirtSize !== false && !formData.tshirtSize.trim()) {
        goToInvalidField(tshirtSizeRef, 'Please enter the T-shirt size.');
        return;
      }
      if (jerseyFields.shortSize !== false && !formData.shortSize.trim()) {
        goToInvalidField(shortSizeRef, 'Please enter the short size.');
        return;
      }
      if (jerseyFields.sleeveType !== false && !formData.sleeveType) {
        goToInvalidField(sleeveTypeRef, 'Please select a sleeve type.');
        return;
      }
    }

    // Require payment screenshot when payment collection is enabled for this tournament
    if (tournament?.paymentEnabled && !paymentScreenshot) {
      setPaymentError('Please upload your payment screenshot to complete registration.');
      if (paymentScreenshotRef.current) {
        paymentScreenshotRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    // Block registration if this mobile number is currently banned
    const activeBan = await getActiveBanForMobile(formData.mobile);
    if (activeBan) {
      setBanned(true);
      setBannedInfo({ ...activeBan, photo: formData.photo || '', playerName: formData.name || '' });
      return;
    }

    // Check for recent submission lock (prevents double-click and race conditions)
    const lockKey = `registration_lock_${id}_${formData.mobile}`;
    const lockTime = localStorage.getItem(lockKey);
    if (lockTime && Date.now() - parseInt(lockTime) < 5000) {
      setError(true);
      setErrorMessage('Please wait a moment before submitting again.');
      setTimeout(() => {
        setError(false);
        setErrorMessage('');
      }, 3000);
      return;
    }

    // Set lock
    localStorage.setItem(lockKey, Date.now().toString());
    setSubmitting(true);
    setIsSubmitting(true);
    setIsSubmitting(true);

    try {
      // Upload photo to Cloudinary first (if it's base64)
      let photoURL = formData.photo;
      if (formData.photo && formData.photo.startsWith('data:image/')) {
        console.log('📤 Uploading photo to Cloudinary...');
        try {
          // Generate a unique ID for this registration photo
          const tempId = `reg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          photoURL = await uploadPhotoToStorage(formData.photo, tempId);
          console.log('✅ Photo uploaded to Cloudinary:', photoURL.substring(0, 50) + '...');
        } catch (photoError) {
          console.error('❌ Photo upload failed:', photoError);
          setError(true);
          setErrorMessage('Failed to upload photo. Please try again.');
          setSubmitting(false);
          setIsSubmitting(false);
          localStorage.removeItem(lockKey);
          setTimeout(() => {
            setError(false);
            setErrorMessage('');
          }, 5000);
          return;
        }
      }

      // Step 1: Add player to main players list (with Cloudinary URL)
      // addPlayer now handles duplicate checking internally
      console.log('📝 Adding player to main players list...');
      const playerData = {
        name: formData.name,
        mobile: formData.mobile,
        dateOfBirth: formData.dateOfBirth,
        bloodGroup: formData.bloodGroup,
        place: formData.place,
        position: formData.position,
        photo: photoURL // Cloudinary URL
      };

      await addPlayer(playerData);
      console.log('✅ Player check/add complete');

      // Upload payment screenshot to Cloudinary (if payment is enabled for this tournament)
      let paymentScreenshotURL = '';
      if (tournament?.paymentEnabled && paymentScreenshot) {
        console.log('📤 Uploading payment screenshot...');
        try {
          const tempId = `pay_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          paymentScreenshotURL = await uploadPhotoToStorage(paymentScreenshot, tempId);
        } catch (payError) {
          console.error('❌ Payment screenshot upload failed:', payError);
          setError(true);
          setErrorMessage('Failed to upload payment screenshot. Please try again.');
          setSubmitting(false);
          setIsSubmitting(false);
          localStorage.removeItem(lockKey);
          setTimeout(() => {
            setError(false);
            setErrorMessage('');
          }, 5000);
          return;
        }
      }

      // Step 2: Add tournament registration with Cloudinary URL
      console.log('🏆 Registering player for tournament...');
      const registrationData = {
        ...formData,
        photo: photoURL,
        ...(tournament?.paymentEnabled && {
          paymentStatus: 'pending',
          paymentScreenshot: paymentScreenshotURL,
          utrNumber: utrNumber.trim(),
          entryFee: tournament.entryFee,
        }),
      };
      const result = await addTournamentRegistration(id, registrationData, registrationFields);

      if (!result.success) {
        // Player is already registered for this tournament
        setError(true);
        setErrorMessage(result.message);
        setSubmitting(false);
        setIsSubmitting(false);
        setIsSubmitting(false);
        // Remove lock on error
        localStorage.removeItem(lockKey);
        setTimeout(() => {
          setError(false);
          setErrorMessage('');
        }, 6000);
        return;
      }

      // Success - registration added
      setSuccess(true);
      setSuccessMessage(result.message);
      setFormData({
        name: '', mobile: '', dateOfBirth: '', bloodGroup: '', place: '', position: '', photo: '',
        jerseyName: '', jerseyNumber: '', tshirtSize: '', shortSize: '', sleeveType: ''
      });
      setDob({ day: '', month: '', year: '' }); // Reset date fields
      setPaymentScreenshot('');
      setUtrNumber('');

      // Keep submitting true for a bit longer to prevent rapid re-submission
      setTimeout(() => {
        setSubmitting(false);
        setIsSubmitting(false);
        setIsSubmitting(false);
        // Remove lock after successful submission
        localStorage.removeItem(lockKey);
      }, 3000);

      setTimeout(() => {
        setSuccess(false);
        setSuccessMessage('');
      }, 5000);
    } catch (error) {
      setError(true);
      setErrorMessage('Error registering for tournament. Please try again.');
      setSubmitting(false);
        setIsSubmitting(false);
        setIsSubmitting(false);
      setTimeout(() => {
        setError(false);
        setErrorMessage('');
      }, 5000);
    }
  };

  // Shared UPI payment section — rendered both in the quick-join flow and the full registration form
  const renderPaymentSection = () => {
    if (!tournament?.paymentEnabled) return null;

    return (
      <div className="upi-payment-section">
        <div className="upi-payment-header">
          <span className="upi-payment-badge">💳 Entry Fee Payment</span>
          <h4>Pay ₹{tournament.entryFee} via UPI to Complete Registration</h4>
          <p>Scan the QR code with your UPI app (Google Pay, PhonePe, Paytm, etc.) or pay to the UPI ID / phone number below, then upload your payment screenshot.</p>
        </div>

        <div className="upi-payment-body">
          <div className="upi-qr-wrap">
            {qrCodeDataUrl ? (
              <img src={qrCodeDataUrl} alt="UPI QR Code" className="upi-qr-image" />
            ) : (
              <div className="upi-qr-placeholder">Generating QR code…</div>
            )}
            <p className="upi-qr-hint">👆 Scan this with your UPI app's camera/scanner to pay</p>
          </div>

          <div className="upi-details-wrap">
            <div className="upi-detail-row">
              <span className="upi-detail-label">UPI ID</span>
              <div className="upi-id-copy">
                <span className="upi-detail-value">{tournament.upiId}</span>
                <button type="button" className="upi-copy-btn" onClick={handleCopyUpiId}>
                  {upiCopied ? '✓ Copied' : 'Copy'}
                </button>
              </div>
            </div>
            {tournament.upiPhoneNumber && (
              <div className="upi-detail-row">
                <span className="upi-detail-label">Pay via Phone Number</span>
                <div className="upi-id-copy">
                  <span className="upi-detail-value">{tournament.upiPhoneNumber}</span>
                  <button type="button" className="upi-copy-btn" onClick={handleCopyUpiPhoneNumber}>
                    {upiPhoneCopied ? '✓ Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}
            <div className="upi-detail-row">
              <span className="upi-detail-label">Payee Name</span>
              <span className="upi-detail-value">{tournament.upiPayeeName || tournament.name}</span>
            </div>
            <div className="upi-detail-row">
              <span className="upi-detail-label">Amount</span>
              <span className="upi-detail-value upi-amount">₹{tournament.entryFee}</span>
            </div>

            <div className="upi-upload-group">
              <label>Upload Payment Screenshot *</label>
              <input ref={paymentScreenshotRef} type="file" accept="image/*" onChange={handlePaymentScreenshotChange} />
              {paymentScreenshot && (
                <div className="photo-preview upi-screenshot-preview">
                  <img src={paymentScreenshot} alt="Payment Screenshot" />
                  <span className="photo-uploaded">✓ Screenshot uploaded</span>
                </div>
              )}
            </div>

            <div className="upi-upload-group">
              <label>UTR / Transaction Reference No. (optional)</label>
              <input
                type="text"
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                placeholder="12-digit UTR number from your UPI app"
              />
            </div>

            {paymentError && <span className="error-message">{paymentError}</span>}
            <p className="upi-verify-note">
              ℹ️ Your payment will be verified manually by the organizer before your slot is confirmed.
            </p>
          </div>
        </div>
      </div>
    );
  };

  // Show loading state while tournament is being fetched
  if (loading) {
    return (
      <div className="public-register-container">
        <div className="public-register-content">
          <div className="public-header" style={{textAlign: 'center', padding: '3rem 1.5rem'}}>
            <div className="loading-spinner" style={{
              margin: '2rem auto',
              width: '50px',
              height: '50px',
              border: '4px solid #f3f4f6',
              borderTop: '4px solid #667eea',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite'
            }}></div>
            <h2 style={{fontSize: '1.5rem', marginTop: '1rem', color: '#64748b'}}>Loading Tournament...</h2>
            <p style={{fontSize: '0.95rem', color: '#94a3b8', marginTop: '0.5rem'}}>
              Please wait while we load the registration form.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Show error if tournament not found after loading
  if (!tournament) {
    return (
      <div className="public-register-container">
        <div className="public-register-content">
          <div className="public-header" style={{textAlign: 'center', padding: '3rem 1.5rem'}}>
            <h1 style={{fontSize: '2rem', marginBottom: '1rem', color: '#dc2626'}}>⚠️ Tournament Not Found</h1>
            <p style={{fontSize: '1.1rem', marginBottom: '1.5rem', color: '#64748b'}}>
              The tournament you're trying to register for doesn't exist or the registration link is invalid.
            </p>
            <p style={{fontSize: '0.95rem', color: '#94a3b8'}}>
              Please contact the tournament organizer for the correct registration link.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const jerseyFields = tournament?.jerseyFields || {};
  const registrationFields = tournament?.registrationFields || {};

  return (
    <div className="public-register-container">
      <div className="public-register-content">
        {/* Tournament Poster Header */}
        {tournament.tournamentPoster ? (
          <div style={{
            width: '100%',
            maxWidth: '450px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <img
              src={tournament.tournamentPoster}
              alt={tournament.name}
              style={{
                width: '100%',
                maxHeight: '90vh',
                display: 'block',
                objectFit: 'contain',
                borderRadius: '20px',
                boxShadow: '0 10px 40px rgba(0,0,0,0.15)'
              }}
            />
          </div>
        ) : (
          <div className="public-header">
            <h1>{tournament.name}</h1>
            <p><strong>{tournament.location}</strong></p>
            <p>{new Date(tournament.startDate).toLocaleDateString()} - {new Date(tournament.endDate).toLocaleDateString()}</p>
            <div className="tournament-description-richtext" style={{marginTop: '1rem'}} dangerouslySetInnerHTML={{ __html: tournament.description }} />
          </div>
        )}

        {/* Check if auction date has passed, or registration was manually closed - Show only closed message */}
        {tournament.registrationClosed || (tournament.auctionDate && new Date(tournament.auctionDate) <= new Date()) ? (
          <div style={{
            maxWidth: '650px',
            margin: '0 auto',
            padding: '0.5rem',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            animation: 'fadeInScale 0.6s ease-out'
          }}>
            <style>{`
              @keyframes fadeInScale {
                from {
                  opacity: 0;
                  transform: scale(0.9) translateY(20px);
                }
                to {
                  opacity: 1;
                  transform: scale(1) translateY(0);
                }
              }
              @keyframes float {
                0%, 100% { transform: translateY(0px); }
                50% { transform: translateY(-10px); }
              }
              .closed-icon {
                animation: float 3s ease-in-out infinite;
              }
            `}</style>

            {/* Main Closed Message Card */}
            <div style={{
              padding: '1.5rem',
              background: 'linear-gradient(135deg, #f59e0b 0%, #dc2626 100%)',
              borderRadius: '20px',
              boxShadow: '0 20px 60px rgba(220, 38, 38, 0.3)',
              textAlign: 'center',
              color: 'white',
              position: 'relative',
              overflow: 'auto',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column'
            }}>
              {/* Animated Background Pattern */}
              <div style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'radial-gradient(circle at 20% 50%, rgba(255,255,255,0.1) 0%, transparent 50%), radial-gradient(circle at 80% 50%, rgba(255,255,255,0.1) 0%, transparent 50%)',
                pointerEvents: 'none'
              }}></div>

              {/* Content */}
              <div style={{ position: 'relative', zIndex: 1 }}>
                <div className="closed-icon" style={{
                  fontSize: '2.25rem',
                  marginBottom: '0.5rem',
                  filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.2))'
                }}>
                  🚫
                </div>

                <h2 style={{
                  fontSize: '1.4rem',
                  fontWeight: '800',
                  marginBottom: '0.4rem',
                  color: 'white',
                  letterSpacing: '-0.5px',
                  textShadow: '0 2px 4px rgba(0,0,0,0.1)'
                }}>
                  Registration Closed
                </h2>

                <p style={{
                  fontSize: '0.85rem',
                  marginBottom: '0.75rem',
                  opacity: '0.95',
                  lineHeight: '1.4'
                }}>
                  {tournament.auctionDate && new Date(tournament.auctionDate) <= new Date()
                    ? 'The auction has started! Player registration for this tournament is now closed.'
                    : 'Player registration for this tournament has been closed by the organizer.'}
                </p>

                {tournament.auctionDate && (
                  <div style={{
                    background: 'rgba(255,255,255,0.15)',
                    borderRadius: '10px',
                    padding: '0.6rem 0.75rem',
                    marginBottom: '0.75rem',
                    backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255,255,255,0.2)'
                  }}>
                    <div style={{ fontSize: '0.7rem', opacity: '0.9', marginBottom: '0.2rem', fontWeight: '500' }}>
                      Auction Date
                    </div>
                    <div style={{ fontSize: '0.85rem', fontWeight: '700' }}>
                      {new Date(tournament.auctionDate).toLocaleDateString('en-US', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric'
                      })}
                    </div>
                  </div>
                )}

                {/* Organizer Details Section */}
                <div style={{
                  background: 'rgba(255,255,255,0.95)',
                  borderRadius: '10px',
                  padding: '0.85rem',
                  color: '#1f2937',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                  overflowY: 'auto'
                }}>
                  <div style={{
                    fontSize: '0.7rem',
                    fontWeight: '600',
                    color: '#6b7280',
                    marginBottom: '0.6rem',
                    textTransform: 'uppercase',
                    letterSpacing: '1px'
                  }}>
                    Contact Organizer{(tournament.organizers && tournament.organizers.length > 1) ? 's' : ''}
                  </div>

                  {/* Display multiple organizers or fallback to single organizer */}
                  {tournament.organizers && tournament.organizers.length > 0 ? (
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      gap: '0.75rem'
                    }}>
                      {tournament.organizers.map((organizer, index) => (
                        <div key={index} style={{
                          textAlign: 'center',
                          flex: '1 1 110px',
                          maxWidth: '150px'
                        }}>
                          {organizer.photo && (
                            <div style={{
                              width: '48px',
                              height: '48px',
                              borderRadius: '50%',
                              margin: '0 auto 0.35rem',
                              overflow: 'hidden',
                              border: '2px solid #f59e0b',
                              boxShadow: '0 4px 8px rgba(0,0,0,0.1)'
                            }}>
                              <img
                                src={organizer.photo}
                                alt={organizer.name}
                                style={{
                                  width: '100%',
                                  height: '100%',
                                  objectFit: 'cover'
                                }}
                              />
                            </div>
                          )}

                          {organizer.name && (
                            <div style={{
                              fontSize: '0.85rem',
                              fontWeight: '700',
                              color: '#111827',
                              marginBottom: '0.35rem',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}>
                              {organizer.name}
                            </div>
                          )}

                          {organizer.mobile && (
                            <a href={`tel:${organizer.mobile}`} style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              padding: '0.4rem 0.75rem',
                              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                              color: 'white',
                              borderRadius: '8px',
                              fontSize: '0.75rem',
                              fontWeight: '600',
                              textDecoration: 'none',
                              boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
                              transition: 'all 0.3s ease',
                              cursor: 'pointer'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.transform = 'translateY(-2px)';
                              e.currentTarget.style.boxShadow = '0 6px 16px rgba(16, 185, 129, 0.4)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.transform = 'translateY(0)';
                              e.currentTarget.style.boxShadow = '0 4px 12px rgba(16, 185, 129, 0.3)';
                            }}>
                              📞 {organizer.mobile}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : tournament.organizerName || tournament.organizerMobile || tournament.organizerPhoto ? (
                    // Backward compatibility: Display old single organizer format
                    <div style={{ textAlign: 'center' }}>
                      {tournament.organizerPhoto && (
                        <div style={{
                          width: '48px',
                          height: '48px',
                          borderRadius: '50%',
                          margin: '0 auto 0.35rem',
                          overflow: 'hidden',
                          border: '2px solid #f59e0b',
                          boxShadow: '0 4px 8px rgba(0,0,0,0.1)'
                        }}>
                          <img
                            src={tournament.organizerPhoto}
                            alt={tournament.organizerName}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover'
                            }}
                          />
                        </div>
                      )}

                      {tournament.organizerName && (
                        <div style={{
                          fontSize: '0.85rem',
                          fontWeight: '700',
                          color: '#111827',
                          marginBottom: '0.35rem'
                        }}>
                          {tournament.organizerName}
                        </div>
                      )}

                      {tournament.organizerMobile && (
                        <a href={`tel:${tournament.organizerMobile}`} style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.4rem 0.75rem',
                          background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                          color: 'white',
                          borderRadius: '8px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          textDecoration: 'none',
                          boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
                          transition: 'all 0.3s ease',
                          cursor: 'pointer'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = 'translateY(-2px)';
                          e.currentTarget.style.boxShadow = '0 6px 16px rgba(16, 185, 129, 0.4)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = 'translateY(0)';
                          e.currentTarget.style.boxShadow = '0 4px 12px rgba(16, 185, 129, 0.3)';
                        }}>
                          📞 {tournament.organizerMobile}
                        </a>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        ) : (
        <div className="tournament-register-layout" style={{
          display: 'grid',
          gridTemplateColumns: '300px 1fr',
          gap: '2rem',
          alignItems: 'center'
        }}>
          {/* Organizer Details Sidebar - Left */}
          {((tournament.organizers && tournament.organizers.length > 0) || tournament.organizerName) && (
            <div style={{
              position: 'sticky',
              top: '2rem'
            }}>
              <div style={{
                background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                borderRadius: '16px',
                padding: '1.75rem',
                color: 'white',
                boxShadow: '0 10px 40px rgba(0,0,0,0.15)',
                maxHeight: '90vh',
                overflowY: 'auto'
              }}>
                <h3 style={{
                  fontSize: '1.2rem',
                  marginBottom: '1.25rem',
                  fontWeight: '600',
                  textAlign: 'center',
                  borderBottom: '2px solid rgba(255,255,255,0.3)',
                  paddingBottom: '0.75rem'
                }}>
                  Tournament Organizer{(tournament.organizers && tournament.organizers.length > 1) ? 's' : ''}
                </h3>

                {/* Display multiple organizers or fallback to single organizer */}
                {tournament.organizers && tournament.organizers.length > 0 ? (
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1.25rem'
                  }}>
                    {tournament.organizers.map((organizer, index) => (
                      <div key={index}>
                        {organizer.photo && (
                          <div style={{
                            textAlign: 'center',
                            marginBottom: '1rem'
                          }}>
                            <img
                              src={organizer.photo}
                              alt={organizer.name}
                              style={{
                                width: '100px',
                                height: '100px',
                                borderRadius: '50%',
                                objectFit: 'cover',
                                border: '4px solid rgba(255,255,255,0.9)',
                                boxShadow: '0 5px 20px rgba(0,0,0,0.2)'
                              }}
                            />
                          </div>
                        )}

                        <div style={{
                          background: 'rgba(255,255,255,0.15)',
                          borderRadius: '12px',
                          padding: '1.1rem',
                          backdropFilter: 'blur(10px)',
                          marginBottom: tournament.organizers.length > 1 && index < tournament.organizers.length - 1 ? '0.5rem' : '0'
                        }}>
                          <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.9rem'
                          }}>
                            {organizer.name && (
                              <div>
                                <div style={{
                                  fontSize: '0.8rem',
                                  opacity: '0.9',
                                  marginBottom: '0.35rem',
                                  fontWeight: '500'
                                }}>
                                  Name
                                </div>
                                <div style={{
                                  fontSize: '1.05rem',
                                  fontWeight: '600',
                                  wordBreak: 'break-word'
                                }}>
                                  {organizer.name}
                                </div>
                              </div>
                            )}

                            {organizer.mobile && (
                              <div>
                                <div style={{
                                  fontSize: '0.8rem',
                                  opacity: '0.9',
                                  marginBottom: '0.35rem',
                                  fontWeight: '500'
                                }}>
                                  Contact
                                </div>
                                <div style={{
                                  fontSize: '1.05rem',
                                  fontWeight: '600',
                                  letterSpacing: '0.5px',
                                  wordBreak: 'break-word'
                                }}>
                                  📞 {organizer.mobile}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {tournament.organizers.length > 1 && index < tournament.organizers.length - 1 && (
                          <div style={{
                            height: '1px',
                            background: 'rgba(255,255,255,0.2)',
                            margin: '0.75rem 0'
                          }} />
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  // Backward compatibility: Display old single organizer format
                  <>
                    {tournament.organizerPhoto && (
                      <div style={{
                        textAlign: 'center',
                        marginBottom: '1.25rem'
                      }}>
                        <img
                          src={tournament.organizerPhoto}
                          alt={tournament.organizerName}
                          style={{
                            width: '100px',
                            height: '100px',
                            borderRadius: '50%',
                            objectFit: 'cover',
                            border: '4px solid rgba(255,255,255,0.9)',
                            boxShadow: '0 5px 20px rgba(0,0,0,0.2)'
                          }}
                        />
                      </div>
                    )}

                    <div style={{
                      background: 'rgba(255,255,255,0.15)',
                      borderRadius: '12px',
                      padding: '1.1rem',
                      backdropFilter: 'blur(10px)'
                    }}>
                      <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.9rem'
                      }}>
                        {tournament.organizerName && (
                          <div>
                            <div style={{
                              fontSize: '0.8rem',
                              opacity: '0.9',
                              marginBottom: '0.35rem',
                              fontWeight: '500'
                            }}>
                              Name
                            </div>
                            <div style={{
                              fontSize: '1.05rem',
                              fontWeight: '600',
                              wordBreak: 'break-word'
                            }}>
                              {tournament.organizerName}
                            </div>
                          </div>
                        )}

                        {tournament.organizerMobile && (
                          <div>
                            <div style={{
                              fontSize: '0.8rem',
                              opacity: '0.9',
                              marginBottom: '0.35rem',
                              fontWeight: '500'
                            }}>
                              Contact
                            </div>
                            <div style={{
                              fontSize: '1.05rem',
                              fontWeight: '600',
                              letterSpacing: '0.5px',
                              wordBreak: 'break-word'
                            }}>
                              📞 {tournament.organizerMobile}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}

                <div style={{
                  marginTop: '1.25rem',
                  padding: '0.85rem',
                  background: 'rgba(255,255,255,0.1)',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
                  lineHeight: '1.5',
                  textAlign: 'center'
                }}>
                  For queries, contact the organizer{(tournament.organizers && tournament.organizers.length > 1) ? 's' : ''}
                </div>
              </div>
            </div>
          )}

          {/* Registration Form - Right */}
          <div className="public-player-form">
            <h2>Register for {tournament.name}</h2>

          {/* Search Player Section */}
          {showSearch && !showRegisterForm && (
            <div className="search-player-section">
              <div className="search-header">
                <h3>🔍 Search Existing Player</h3>
                <p>Enter your mobile number to check if you're already registered in our system</p>
              </div>

              <div className="search-box-container">
                <input
                  type="tel"
                  placeholder="Enter 10-digit mobile number"
                  value={searchMobile}
                  onChange={(e) => setSearchMobile(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                  onKeyPress={(e) => e.key === 'Enter' && handleSearchPlayer()}
                  maxLength="10"
                  className="search-mobile-input"
                  disabled={searching}
                />
                <button
                  onClick={handleSearchPlayer}
                  disabled={searching || searchMobile.length !== 10}
                  className="btn-search-player"
                >
                  {searching ? '🔍 Searching...' : '🔍 Search Player'}
                </button>
              </div>

              {/* Found Player Card */}
              {foundPlayer && (
                <div className="found-player-card">
                  <div className="found-player-header">
                    <h4>Player Found!</h4>
                  </div>
                  <div className="found-player-details">
                    {foundPlayer.photo && (
                      <div className="found-player-photo">
                        <img src={foundPlayer.photo} alt={foundPlayer.name} />
                      </div>
                    )}
                    <div className="found-player-info">
                      <p><strong>Name:</strong> {foundPlayer.name}</p>
                      <p><strong>Mobile:</strong> {foundPlayer.mobile}</p>
                      <p><strong>Position:</strong> {foundPlayer.position}</p>
                      <p><strong>Place:</strong> {foundPlayer.place}</p>
                      <p><strong>Blood Group:</strong> {foundPlayer.bloodGroup}</p>
                    </div>
                  </div>

                  {renderPaymentSection()}

                  <button
                    onClick={handleQuickJoin}
                    disabled={submitting}
                    className="btn-quick-join"
                  >
                    {submitting ? '⏳ Joining Tournament...' : '✅ Click here to Join this Tournament'}
                  </button>
                </div>
              )}

              <div className="register-new-section">
                <div className="divider">
                  <span>OR</span>
                </div>
                <p>Not registered in our system yet?</p>
                <button
                  onClick={handleShowRegisterForm}
                  className="btn-register-new"
                >
                  📝 Register as New Player
                </button>
              </div>
            </div>
          )}

          {/* Already Registered Modal - MOVED TO PORTAL AT END OF FILE */}

          {/* Full Registration Form */}
          {showRegisterForm && !showSearch && (
            <div className="full-registration-section">
              {tournament.allowExistingPlayerSearch !== false && (
                <button onClick={handleBackToSearch} className="btn-back-to-search">
                  ← Back to Search
                </button>
              )}
              <div className="form-header">
                <h3>New Player Registration</h3>
                <p>Fill in the details below to register for the tournament</p>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Full Name *</label>
                    <input ref={nameRef} type="text" name="name" value={formData.name} onChange={handleChange} required />
                  </div>
                  <div className="form-group">
                    <label>Mobile Number *</label>
                    <input
                      ref={mobileRef}
                      type="tel"
                      name="mobile"
                      value={formData.mobile}
                      onChange={handleChange}
                      onKeyPress={(e) => {
                        if (!/[0-9]/.test(e.key)) {
                          e.preventDefault();
                        }
                      }}
                      onPaste={(e) => {
                        const pasted = (e.clipboardData || window.clipboardData).getData('text');
                        if (/[^0-9]/.test(pasted)) {
                          e.preventDefault();
                        }
                      }}
                      inputMode="numeric"
                      pattern="[0-9]{10}"
                      maxLength={10}
                      title="Enter exactly 10 digits, no spaces or special characters"
                      placeholder="10-digit mobile number"
                      required
                    />
                  </div>
                </div>

                {(registrationFields.dateOfBirth !== false || registrationFields.bloodGroup !== false) && (
                  <div className="form-row">
                    {registrationFields.dateOfBirth !== false && (
                      <div className="form-group">
                        <label>Date of Birth (DD/MM/YYYY) *</label>
                        <div className="dob-input-container">
                          <input
                            ref={dayRef}
                            type="text"
                            placeholder="DD"
                            value={dob.day}
                            onChange={(e) => handleDobChange('day', e.target.value)}
                            onKeyDown={(e) => handleDobKeyDown('day', e)}
                            maxLength={2}
                            className="dob-input"
                            required
                          />
                          <span className="dob-separator">/</span>
                          <input
                            ref={monthRef}
                            type="text"
                            placeholder="MM"
                            value={dob.month}
                            onChange={(e) => handleDobChange('month', e.target.value)}
                            onKeyDown={(e) => handleDobKeyDown('month', e)}
                            maxLength={2}
                            className="dob-input"
                            required
                          />
                          <span className="dob-separator">/</span>
                          <input
                            ref={yearRef}
                            type="text"
                            placeholder="YYYY"
                            value={dob.year}
                            onChange={(e) => handleDobChange('year', e.target.value)}
                            onKeyDown={(e) => handleDobKeyDown('year', e)}
                            maxLength={4}
                            className="dob-input dob-input-year"
                            required
                          />
                        </div>
                      </div>
                    )}
                    {registrationFields.bloodGroup !== false && (
                      <div className="form-group">
                        <label>Blood Group *</label>
                        <select ref={bloodGroupRef} name="bloodGroup" value={formData.bloodGroup} onChange={handleChange} required>
                          <option value="">Select Blood Group</option>
                          {BLOOD_GROUPS.map(bg => <option key={bg} value={bg}>{bg}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {(registrationFields.place !== false || registrationFields.position !== false) && (
                  <div className="form-row">
                    {registrationFields.place !== false && (
                      <div className="form-group">
                        <label>Place *</label>
                        <input ref={placeRef} type="text" name="place" value={formData.place} onChange={handleChange} required />
                      </div>
                    )}
                    {registrationFields.position !== false && (
                      <div className="form-group">
                        <label>Position *</label>
                        <select ref={positionRef} name="position" value={formData.position} onChange={handleChange} required>
                          <option value="">Select Position</option>
                          {POSITIONS.map(pos => <option key={pos} value={pos}>{pos}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {registrationFields.photo !== false && (
                  <div className="form-group" style={{marginBottom: '1.25rem'}}>
                    <label>Player Photo *</label>
                    <input ref={photoRef} type="file" accept="image/*" onChange={handlePhotoChange} required />
                    {formData.photo && (
                      <div className="photo-preview">
                        <img src={formData.photo} alt="Preview" />
                        <span className="photo-uploaded">✓ Photo uploaded</span>
                      </div>
                    )}
                  </div>
                )}

                {tournament.showJerseyDetails !== false && (
                  <>
                    <div className="form-section-divider">
                      <h3>Jersey Details</h3>
                    </div>

                    {(jerseyFields.jerseyName !== false || jerseyFields.jerseyNumber !== false) && (
                      <div className="form-row">
                        {jerseyFields.jerseyName !== false && (
                          <div className="form-group">
                            <label>Jersey Name *</label>
                            <input ref={jerseyNameRef} type="text" name="jerseyName" value={formData.jerseyName} onChange={handleChange} required />
                          </div>
                        )}
                        {jerseyFields.jerseyNumber !== false && (
                          <div className="form-group">
                            <label>Jersey Number *</label>
                            <input ref={jerseyNumberRef} type="text" name="jerseyNumber" value={formData.jerseyNumber} onChange={handleChange} required />
                          </div>
                        )}
                      </div>
                    )}

                    {(jerseyFields.tshirtSize !== false || jerseyFields.shortSize !== false) && (
                      <div className="form-row">
                        {jerseyFields.tshirtSize !== false && (
                          <div className="form-group">
                            <label>T-Shirt Size *</label>
                            <input ref={tshirtSizeRef} type="text" name="tshirtSize" value={formData.tshirtSize} onChange={handleChange} placeholder="e.g. M, L, XL" required />
                          </div>
                        )}
                        {jerseyFields.shortSize !== false && (
                          <div className="form-group">
                            <label>Short Size *</label>
                            <input ref={shortSizeRef} type="text" name="shortSize" value={formData.shortSize} onChange={handleChange} placeholder="e.g. M, L, XL" required />
                          </div>
                        )}
                      </div>
                    )}

                    {jerseyFields.sleeveType !== false && (
                      <div className="form-row">
                        <div className="form-group">
                          <label>Sleeve Type *</label>
                          <select ref={sleeveTypeRef} name="sleeveType" value={formData.sleeveType} onChange={handleChange} required>
                            <option value="">Select Sleeve Type</option>
                            <option value="Half Sleeve">Half Sleeve</option>
                            <option value="Full Sleeve">Full Sleeve</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {renderPaymentSection()}

                <button type="submit" className="submit-button" disabled={submitting} style={{
                  opacity: submitting ? 0.6 : 1,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  pointerEvents: submitting ? 'none' : 'auto'
                }}>
                  {submitting ? '⏳ Processing... Please wait' : '✓ Register for Tournament'}
                </button>
              </form>
            </div>
          )}
          </div>
        </div>
        )}
      </div>

      {/* Success Modal - Rendered DIRECTLY to document.body */}
      {success && ReactDOM.createPortal(
        <div className="message-lightbox-overlay modal-overlay-v2" onClick={() => setSuccess(false)}>
          <div className="message-lightbox success-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-icon success-icon-circle">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
                <path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z" clipRule="evenodd" />
              </svg>
            </div>
            <h3 className="lightbox-title">Successfully Registered! 🎉</h3>
            <p className="lightbox-message">{successMessage}</p>
            <p className="lightbox-submessage">Want to register another player? Click continue below.</p>
            <button className="lightbox-button success-button" onClick={() => {
              setSuccess(false);
              setSuccessMessage('');
            }}>
              Register Another Player
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Error Modal - Rendered DIRECTLY to document.body */}
      {error && ReactDOM.createPortal(
        <div className="message-lightbox-overlay modal-overlay-v2" onClick={() => setError(false)}>
          <div className="message-lightbox error-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-icon error-icon-circle">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
                <path fillRule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.385 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zm-1.72 6.97a.75.75 0 10-1.06 1.06L10.94 12l-1.72 1.72a.75.75 0 101.06 1.06L12 13.06l1.72 1.72a.75.75 0 101.06-1.06L13.06 12l1.72-1.72a.75.75 0 10-1.06-1.06L12 10.94l-1.72-1.72z" clipRule="evenodd" />
              </svg>
            </div>
            <h3 className="lightbox-title">Registration Failed ⚠️</h3>
            <p className="lightbox-message">{errorMessage}</p>
            <button className="lightbox-button error-button" onClick={() => setError(false)}>
              Try Again
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Already Registered Modal - Rendered DIRECTLY to document.body */}
      {alreadyRegistered && alreadyRegisteredPlayer && ReactDOM.createPortal(
        <div className="message-lightbox-overlay modal-overlay-v2" onClick={() => setAlreadyRegistered(false)}>
          <div className="message-lightbox warning-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-icon warning-icon-circle">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
                <path fillRule="evenodd" d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003zM12 8.25a.75.75 0 01.75.75v3.75a.75.75 0 01-1.5 0V9a.75.75 0 01.75-.75zm0 8.25a.75.75 0 100-1.5.75.75 0 000 1.5z" clipRule="evenodd" />
              </svg>
            </div>
            <h3 className="lightbox-title">Already Registered!</h3>

            {/* Player Photo & Details */}
            <div className="lightbox-player-profile">
              {alreadyRegisteredPlayer.photo ? (
                <div className="lightbox-photo-container">
                  <img
                    src={alreadyRegisteredPlayer.photo}
                    alt={alreadyRegisteredPlayer.name}
                    className="lightbox-player-photo"
                    onError={(e) => {
                      console.log('Photo failed to load:', alreadyRegisteredPlayer.photo);
                      e.target.style.display = 'none';
                    }}
                  />
                </div>
              ) : (
                <div className="lightbox-photo-container lightbox-photo-placeholder">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={{width: '60%', height: '60%', color: '#9ca3af'}}>
                    <path fillRule="evenodd" d="M18.685 19.097A9.723 9.723 0 0021.75 12c0-5.385-4.365-9.75-9.75-9.75S2.25 6.615 2.25 12a9.723 9.723 0 003.065 7.097A9.716 9.716 0 0012 21.75a9.716 9.716 0 006.685-2.653zm-12.54-1.285A7.486 7.486 0 0112 15a7.486 7.486 0 015.855 2.812A8.224 8.224 0 0112 20.25a8.224 8.224 0 01-5.855-2.438zM15.75 9a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" clipRule="evenodd" />
                  </svg>
                </div>
              )}
              <p className="lightbox-player-name">{alreadyRegisteredPlayer.name}</p>
              <p className="lightbox-player-mobile">{alreadyRegisteredPlayer.mobile}</p>
            </div>

            <p className="lightbox-message">
              You have already registered for <strong>{alreadyRegisteredPlayer.tournamentName}</strong>!
            </p>
            <p className="lightbox-submessage">
              We look forward to seeing you at the tournament. Good luck! 🏆
            </p>
            <button className="lightbox-button warning-button" onClick={() => {
              setAlreadyRegistered(false);
              setSearchMobile('');
              setAlreadyRegisteredPlayer(null);
            }}>
              Got it!
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Banned Player Modal - Rendered DIRECTLY to document.body */}
      {banned && bannedInfo && ReactDOM.createPortal(
        <div className="message-lightbox-overlay modal-overlay-v2" onClick={() => setBanned(false)}>
          <div className="message-lightbox banned-lightbox" onClick={(e) => e.stopPropagation()}>
            {bannedInfo.photo ? (
              <div className="banned-player-photo-wrap">
                <img src={bannedInfo.photo} alt={bannedInfo.playerName || 'Banned player'} className="banned-player-photo" />
                <div className="lightbox-icon banned-icon-circle banned-icon-badge">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
                    <path fillRule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zM4.5 12c0-1.82.637-3.49 1.7-4.8l10.6 10.6A7.46 7.46 0 0112 19.5 7.5 7.5 0 014.5 12zm13.3 4.8L7.2 6.2A7.46 7.46 0 0112 4.5a7.5 7.5 0 017.5 7.5c0 1.82-.637 3.49-1.7 4.8z" clipRule="evenodd" />
                  </svg>
                </div>
              </div>
            ) : (
              <div className="lightbox-icon banned-icon-circle">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
                  <path fillRule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zM4.5 12c0-1.82.637-3.49 1.7-4.8l10.6 10.6A7.46 7.46 0 0112 19.5 7.5 7.5 0 014.5 12zm13.3 4.8L7.2 6.2A7.46 7.46 0 0112 4.5a7.5 7.5 0 017.5 7.5c0 1.82-.637 3.49-1.7 4.8z" clipRule="evenodd" />
                </svg>
              </div>
            )}
            <h3 className="lightbox-title">🚫 You Are Banned</h3>
            <p className="lightbox-message">
              This player is currently banned from registering for tournaments.
            </p>
            <div className="banned-reason-box">
              <strong>Ban period:</strong> {bannedInfo.startDate} &rarr; {bannedInfo.endDate}
              {formatBanDuration(bannedInfo.startDate, bannedInfo.endDate) && (
                <span className="banned-duration-pill">
                  {formatBanDuration(bannedInfo.startDate, bannedInfo.endDate)}
                </span>
              )}
              {bannedInfo.reason && (
                <>
                  <br />
                  <strong>Reason:</strong> {bannedInfo.reason}
                </>
              )}
            </div>
            <button className="lightbox-button banned-button" onClick={() => {
              setBanned(false);
              setBannedInfo(null);
            }}>
              Close
            </button>
          </div>
        </div>,
        document.body
      )}
      {rawPhotoForCrop && ReactDOM.createPortal(
        <PhotoCropModal
          imageSrc={rawPhotoForCrop}
          onSave={handleCropSave}
          onCancel={handleCropCancel}
        />,
        document.body
      )}
    </div>
  );
};

export default TournamentRegister;
