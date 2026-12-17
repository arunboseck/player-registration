import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import { getTournamentById, updateTournament, uploadPhotoToStorage } from '../utils/firebaseStorage';
import { useAuth } from '../contexts/AuthContext';
import TournamentDaysPicker from '../components/TournamentDaysPicker';
import './RegisterPlayer.css';

const QUILL_MODULES = {
  toolbar: [
    [{ header: [1, 2, 3, false] }],
    ['bold', 'italic', 'underline', 'strike'],
    [{ list: 'ordered' }, { list: 'bullet' }],
    ['link'],
    ['clean'],
  ],
};

const TOURNAMENT_STATUSES = ['Upcoming', 'Ongoing', 'Completed', 'Cancelled'];

const EditTournament = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const { logout } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    location: '',
    startDate: '',
    endDate: '',
    auctionDate: '',
    status: 'Upcoming',
    description: '',
    tournamentPoster: '',
    tournamentDays: [],
    paymentEnabled: false,
    upiId: '',
    upiPayeeName: '',
    upiPhoneNumber: '',
    entryFee: '',
    allowExistingPlayerSearch: true,
    showJerseyDetails: true,
    jerseyFields: {
      jerseyName: true,
      jerseyNumber: true,
      tshirtSize: true,
      shortSize: true,
      sleeveType: true,
    },
    registrationFields: {
      dateOfBirth: true,
      bloodGroup: true,
      place: true,
      position: true,
      photo: true,
    },
  });
  const [organizers, setOrganizers] = useState([
    { name: '', mobile: '', photo: '', photoPreview: null }
  ]);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [posterPreview, setPosterPreview] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const loadTournament = async () => {
      const tournament = await getTournamentById(id);
      if (tournament) {
        const { organizers: tournamentOrganizers, organizerName, organizerMobile, organizerPhoto, ...tournamentData } = tournament;
        setFormData({
          tournamentDays: [],
          paymentEnabled: false,
          upiId: '',
          upiPayeeName: '',
          upiPhoneNumber: '',
          entryFee: '',
          allowExistingPlayerSearch: true,
          showJerseyDetails: true,
          ...tournamentData,
          jerseyFields: {
            jerseyName: true,
            jerseyNumber: true,
            tshirtSize: true,
            shortSize: true,
            sleeveType: true,
            ...(tournamentData.jerseyFields || {}),
          },
          registrationFields: {
            dateOfBirth: true,
            bloodGroup: true,
            place: true,
            position: true,
            photo: true,
            ...(tournamentData.registrationFields || {}),
          },
        });

        // Load existing organizers or convert from old format
        if (tournamentOrganizers && Array.isArray(tournamentOrganizers) && tournamentOrganizers.length > 0) {
          setOrganizers(tournamentOrganizers.map(org => ({
            ...org,
            photoPreview: org.photo || null
          })));
        } else if (organizerName || organizerMobile || organizerPhoto) {
          // Backward compatibility
          setOrganizers([{
            name: organizerName || '',
            mobile: organizerMobile || '',
            photo: organizerPhoto || '',
            photoPreview: organizerPhoto || null
          }]);
        }

        // Set poster preview if exists
        if (tournament.tournamentPoster) {
          setPosterPreview(tournament.tournamentPoster);
        }

        setLoading(false);
      } else {
        alert('Tournament not found!');
        navigate('/tournaments');
      }
    };
    loadTournament();
  }, [id, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const toggleJerseyField = (field) => {
    setFormData((prev) => ({
      ...prev,
      jerseyFields: { ...prev.jerseyFields, [field]: !prev.jerseyFields[field] },
    }));
  };

  const toggleRegistrationField = (field) => {
    setFormData((prev) => ({
      ...prev,
      registrationFields: { ...prev.registrationFields, [field]: !prev.registrationFields[field] },
    }));
  };

  const handleOrganizerChange = (index, field, value) => {
    const updatedOrganizers = [...organizers];
    updatedOrganizers[index][field] = value;
    setOrganizers(updatedOrganizers);

    // Clear error for this field
    const errorKey = `organizer_${index}_${field}`;
    if (errors[errorKey]) {
      setErrors((prev) => ({ ...prev, [errorKey]: '' }));
    }
  };

  const handleOrganizerPhotoChange = (index, e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5000000) { // 5MB limit
        setErrors((prev) => ({ ...prev, [`organizer_${index}_photo`]: 'Photo size should be less than 5MB' }));
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const updatedOrganizers = [...organizers];
        updatedOrganizers[index].photo = reader.result;
        updatedOrganizers[index].photoPreview = reader.result;
        setOrganizers(updatedOrganizers);

        if (errors[`organizer_${index}_photo`]) {
          setErrors((prev) => ({ ...prev, [`organizer_${index}_photo`]: '' }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const addOrganizer = () => {
    setOrganizers([...organizers, { name: '', mobile: '', photo: '', photoPreview: null }]);
  };

  const removeOrganizer = (index) => {
    if (organizers.length > 1) {
      const updatedOrganizers = organizers.filter((_, i) => i !== index);
      setOrganizers(updatedOrganizers);

      // Remove errors for this organizer
      const newErrors = { ...errors };
      delete newErrors[`organizer_${index}_name`];
      delete newErrors[`organizer_${index}_mobile`];
      delete newErrors[`organizer_${index}_photo`];
      setErrors(newErrors);
    }
  };

  const handlePosterChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5000000) { // 5MB limit
        setErrors((prev) => ({ ...prev, tournamentPoster: 'Poster size should be less than 5MB' }));
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData((prev) => ({ ...prev, tournamentPoster: reader.result }));
        setPosterPreview(reader.result);
        if (errors.tournamentPoster) {
          setErrors((prev) => ({ ...prev, tournamentPoster: '' }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const validateForm = () => {
    const newErrors = {};
    if (!formData.name.trim()) newErrors.name = 'Tournament name is required';
    if (!formData.location.trim()) newErrors.location = 'Location is required';
    if (!formData.startDate) newErrors.startDate = 'Start date is required';
    if (!formData.endDate) newErrors.endDate = 'End date is required';
    if (formData.startDate && formData.endDate && new Date(formData.endDate) < new Date(formData.startDate)) {
      newErrors.endDate = 'End date must be after start date';
    }
    if (formData.startDate && formData.endDate && (!formData.tournamentDays || formData.tournamentDays.length === 0)) {
      newErrors.tournamentDays = 'Select at least one tournament day';
    }
    if (!formData.auctionDate) newErrors.auctionDate = 'Auction date is required';
    if (formData.auctionDate && formData.startDate && new Date(formData.auctionDate) > new Date(formData.startDate)) {
      newErrors.auctionDate = 'Auction date must be before or on the start date';
    }
    const descriptionText = formData.description.replace(/<(.|\n)*?>/g, '').trim();
    if (!descriptionText) newErrors.description = 'Description is required';

    // UPI payment validation (only when payment collection is enabled)
    if (formData.paymentEnabled) {
      if (!formData.upiId.trim()) {
        newErrors.upiId = 'UPI ID is required when payment is enabled';
      } else if (!/^[\w.+-]{2,256}@[a-zA-Z][a-zA-Z]{2,64}$/.test(formData.upiId.trim())) {
        newErrors.upiId = 'Enter a valid UPI ID (e.g. name@okhdfcbank)';
      }
      if (!formData.upiPayeeName.trim()) {
        newErrors.upiPayeeName = 'Payee name is required when payment is enabled';
      }
      if (formData.upiPhoneNumber.trim() && !/^[6-9]\d{9}$/.test(formData.upiPhoneNumber.trim())) {
        newErrors.upiPhoneNumber = 'Enter a valid 10-digit mobile number';
      }
      if (!formData.entryFee || Number(formData.entryFee) <= 0) {
        newErrors.entryFee = 'Enter a valid entry fee amount';
      }
    }

    // Organizer details validation (at least one organizer required)
    organizers.forEach((organizer, index) => {
      if (!organizer.name.trim()) {
        newErrors[`organizer_${index}_name`] = 'Organizer name is required';
      }
      if (!organizer.mobile.trim()) {
        newErrors[`organizer_${index}_mobile`] = 'Organizer mobile number is required';
      } else if (!/^[0-9]{10}$/.test(organizer.mobile.trim())) {
        newErrors[`organizer_${index}_mobile`] = 'Please enter a valid 10-digit mobile number';
      }
      if (!organizer.photo) {
        newErrors[`organizer_${index}_photo`] = 'Organizer photo is required';
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (validateForm()) {
      setUploading(true);
      try {
        // Upload all organizer photos to Cloudinary
        console.log('📤 Uploading organizer photos to Cloudinary...');
        const uploadedOrganizers = await Promise.all(
          organizers.map(async (organizer, index) => {
            let photoURL = organizer.photo;
            if (organizer.photo && organizer.photo.startsWith('data:image/')) {
              const tempId = `organizer_${Date.now()}_${index}_${Math.random().toString(36).substr(2, 9)}`;
              photoURL = await uploadPhotoToStorage(organizer.photo, tempId);
              console.log(`✅ Organizer ${index + 1} photo uploaded successfully`);
            }
            return {
              name: organizer.name,
              mobile: organizer.mobile,
              photo: photoURL
            };
          })
        );

        // Upload tournament poster to Cloudinary
        let tournamentPosterURL = formData.tournamentPoster || '';
        if (formData.tournamentPoster && formData.tournamentPoster.startsWith('data:image/')) {
          console.log('📤 Uploading tournament poster to Cloudinary...');
          const tempId = `poster_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          tournamentPosterURL = await uploadPhotoToStorage(formData.tournamentPoster, tempId);
          console.log('✅ Tournament poster uploaded successfully');
        }

        // Create tournament with organizers array and poster URL
        const tournamentData = {
          ...formData,
          organizers: uploadedOrganizers,
          tournamentPoster: tournamentPosterURL
        };

        await updateTournament(id, tournamentData);
        alert('Tournament updated successfully!');
        navigate('/tournaments');
      } catch (error) {
        console.error('Error creating tournament:', error);
        alert('Error creating tournament. Please try again.');
      } finally {
        setUploading(false);
      }
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  if (loading) {
    return (
      <div className="register-container">
        <div className="register-content">
          <div style={{ textAlign: 'center', padding: '3rem' }}>
            <h2>Loading tournament...</h2>
            <p>Please wait while we fetch the tournament details.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="register-container">
      <nav className="navbar">
        <div className="navbar-brand">
          <h1>Cricket Player Management</h1>
        </div>
        <div className="navbar-actions">
          <button onClick={() => navigate('/dashboard')} className="btn-nav">Dashboard</button>
          <button onClick={() => navigate('/tournaments')} className="btn-nav">Tournaments</button>
          <button onClick={handleLogout} className="btn-logout">Logout</button>
        </div>
      </nav>

      <div className="register-content">
        <div className="register-form-container">
          <h2>Edit Tournament</h2>
          <form onSubmit={handleSubmit} className="register-form">
            <div className="form-row">
              <div className="form-group">
                <label>Tournament Name *</label>
                <input type="text" name="name" value={formData.name} onChange={handleChange} placeholder="Enter tournament name" />
                {errors.name && <span className="error-message">{errors.name}</span>}
              </div>
              <div className="form-group">
                <label>Location *</label>
                <input type="text" name="location" value={formData.location} onChange={handleChange} placeholder="Enter location" />
                {errors.location && <span className="error-message">{errors.location}</span>}
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Start Date *</label>
                <input type="date" name="startDate" value={formData.startDate} onChange={handleChange} />
                {errors.startDate && <span className="error-message">{errors.startDate}</span>}
              </div>
              <div className="form-group">
                <label>End Date *</label>
                <input type="date" name="endDate" value={formData.endDate} onChange={handleChange} />
                {errors.endDate && <span className="error-message">{errors.endDate}</span>}
              </div>
            </div>

            <div className="form-group">
              <label>Tournament Days *</label>
              <small style={{display: 'block', marginBottom: '0.5rem', color: '#6b7280', fontSize: '0.85rem'}}>
                By default every day in the range is selected. Uncheck days that have no matches
                (e.g. keep only Sundays for a tournament spread across several weeks).
              </small>
              <TournamentDaysPicker
                startDate={formData.startDate}
                endDate={formData.endDate}
                value={formData.tournamentDays || []}
                onChange={(days) => {
                  setFormData((prev) => ({ ...prev, tournamentDays: days }));
                  if (errors.tournamentDays) {
                    setErrors((prev) => ({ ...prev, tournamentDays: '' }));
                  }
                }}
              />
              {errors.tournamentDays && <span className="error-message">{errors.tournamentDays}</span>}
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Auction Date *</label>
                <input type="date" name="auctionDate" value={formData.auctionDate} onChange={handleChange} />
                {errors.auctionDate && <span className="error-message">{errors.auctionDate}</span>}
                <small style={{display: 'block', marginTop: '0.5rem', color: '#6b7280', fontSize: '0.85rem'}}>
                  Registration will be disabled once auction date is reached
                </small>
              </div>
              <div className="form-group">
                <label>Status *</label>
                <select name="status" value={formData.status} onChange={handleChange}>
                  {TOURNAMENT_STATUSES.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>Description *</label>
              <ReactQuill
                theme="snow"
                value={formData.description}
                onChange={(value) => {
                  setFormData((prev) => ({ ...prev, description: value }));
                  if (errors.description) {
                    setErrors((prev) => ({ ...prev, description: '' }));
                  }
                }}
                modules={QUILL_MODULES}
                placeholder="Enter tournament description"
              />
              {errors.description && <span className="error-message">{errors.description}</span>}
            </div>

            <div className="form-group">
              <label>Tournament Poster (Optional)</label>
              <input
                type="file"
                accept="image/*"
                onChange={handlePosterChange}
                style={{ padding: '0.5rem' }}
              />
              {errors.tournamentPoster && <span className="error-message">{errors.tournamentPoster}</span>}
              {posterPreview && (
                <div style={{ marginTop: '1rem' }}>
                  <img
                    src={posterPreview}
                    alt="Tournament Poster Preview"
                    style={{
                      maxWidth: '300px',
                      maxHeight: '400px',
                      borderRadius: '8px',
                      border: '2px solid #e5e7eb',
                      objectFit: 'contain'
                    }}
                  />
                  <p style={{ marginTop: '0.5rem', fontSize: '0.9rem', color: '#10b981' }}>
                    ✓ Poster uploaded successfully
                  </p>
                </div>
              )}
            </div>

            <div className="form-section-divider">
              <h3>UPI Payment Collection</h3>
            </div>

            <div
              className="form-group"
              style={{
                background: formData.paymentEnabled
                  ? 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)'
                  : '#f9fafb',
                border: `2px solid ${formData.paymentEnabled ? '#10b981' : '#e5e7eb'}`,
                borderRadius: '12px',
                padding: '1.25rem',
                transition: 'all 0.3s ease',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  marginBottom: formData.paymentEnabled ? '1.25rem' : 0,
                }}
                onClick={() =>
                  setFormData((prev) => ({ ...prev, paymentEnabled: !prev.paymentEnabled }))
                }
              >
                <span>
                  Enable UPI Payment for this Tournament
                  <small style={{ display: 'block', color: '#6b7280', fontWeight: 400, fontSize: '0.85rem', marginTop: '0.25rem' }}>
                    When enabled, players must pay the entry fee via UPI and upload a payment screenshot during registration.
                  </small>
                </span>
                <span
                  style={{
                    position: 'relative',
                    width: '48px',
                    height: '26px',
                    borderRadius: '13px',
                    background: formData.paymentEnabled ? '#10b981' : '#cbd5e1',
                    transition: 'background 0.3s ease',
                    flexShrink: 0,
                    marginLeft: '1rem',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: '3px',
                      left: formData.paymentEnabled ? '25px' : '3px',
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                      transition: 'left 0.3s ease',
                    }}
                  />
                </span>
              </label>

              {formData.paymentEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div className="form-row">
                    <div className="form-group">
                      <label>UPI ID (VPA) *</label>
                      <input
                        type="text"
                        name="upiId"
                        value={formData.upiId}
                        onChange={handleChange}
                        placeholder="e.g. yourname@okhdfcbank"
                      />
                      {errors.upiId && <span className="error-message">{errors.upiId}</span>}
                    </div>
                    <div className="form-group">
                      <label>Payee Name *</label>
                      <input
                        type="text"
                        name="upiPayeeName"
                        value={formData.upiPayeeName}
                        onChange={handleChange}
                        placeholder="Name shown to the payer"
                      />
                      {errors.upiPayeeName && <span className="error-message">{errors.upiPayeeName}</span>}
                    </div>
                  </div>
                  <div className="form-group">
                    <label>UPI-Linked Mobile Number (optional)</label>
                    <input
                      type="text"
                      name="upiPhoneNumber"
                      value={formData.upiPhoneNumber}
                      onChange={handleChange}
                      placeholder="e.g. 9876543210"
                      style={{ maxWidth: '200px' }}
                    />
                    <small style={{ display: 'block', color: '#6b7280', fontSize: '0.8rem', marginTop: '0.25rem' }}>
                      Shown to payers who prefer paying via this phone number instead of the UPI ID.
                    </small>
                    {errors.upiPhoneNumber && <span className="error-message">{errors.upiPhoneNumber}</span>}
                  </div>
                  <div className="form-group">
                    <label>Entry Fee (₹) *</label>
                    <input
                      type="number"
                      name="entryFee"
                      value={formData.entryFee}
                      onChange={handleChange}
                      placeholder="e.g. 500"
                      min="1"
                      style={{ maxWidth: '200px' }}
                    />
                    {errors.entryFee && <span className="error-message">{errors.entryFee}</span>}
                  </div>
                </div>
              )}
            </div>

            <div className="form-section-divider">
              <h3>Registration Form Fields</h3>
            </div>

            <div
              className="form-group"
              style={{
                background: '#f9fafb',
                border: '2px solid #e5e7eb',
                borderRadius: '12px',
                padding: '1.25rem',
              }}
            >
              <p style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#374151', fontWeight: 500 }}>
                Choose which fields appear as required on the player registration form. Name and Mobile Number are always required and cannot be removed.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem 1.5rem' }}>
                {[
                  { key: 'dateOfBirth', label: 'Date of Birth' },
                  { key: 'bloodGroup', label: 'Blood Group' },
                  { key: 'place', label: 'Place' },
                  { key: 'position', label: 'Position' },
                  { key: 'photo', label: 'Player Photo' },
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.9rem',
                      color: '#1f2937',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={formData.registrationFields?.[key] !== false}
                      onChange={() => toggleRegistrationField(key)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <div className="form-section-divider">
              <h3>Registration Options</h3>
            </div>

            <div
              className="form-group"
              style={{
                background: formData.allowExistingPlayerSearch
                  ? 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)'
                  : '#f9fafb',
                border: `2px solid ${formData.allowExistingPlayerSearch ? '#3b82f6' : '#e5e7eb'}`,
                borderRadius: '12px',
                padding: '1.25rem',
                transition: 'all 0.3s ease',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                }}
                onClick={() =>
                  setFormData((prev) => ({ ...prev, allowExistingPlayerSearch: !prev.allowExistingPlayerSearch }))
                }
              >
                <span>
                  Allow "Join with Existing Player" Option
                  <small style={{ display: 'block', color: '#6b7280', fontWeight: 400, fontSize: '0.85rem', marginTop: '0.25rem' }}>
                    When disabled, players on the registration page will only see "Register as New Player" — the mobile number search for existing players will be hidden.
                  </small>
                </span>
                <span
                  style={{
                    position: 'relative',
                    width: '48px',
                    height: '26px',
                    borderRadius: '13px',
                    background: formData.allowExistingPlayerSearch ? '#3b82f6' : '#cbd5e1',
                    transition: 'background 0.3s ease',
                    flexShrink: 0,
                    marginLeft: '1rem',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: '3px',
                      left: formData.allowExistingPlayerSearch ? '25px' : '3px',
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                      transition: 'left 0.3s ease',
                    }}
                  />
                </span>
              </label>
            </div>

            <div
              className="form-group"
              style={{
                background: formData.showJerseyDetails
                  ? 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)'
                  : '#f9fafb',
                border: `2px solid ${formData.showJerseyDetails ? '#3b82f6' : '#e5e7eb'}`,
                borderRadius: '12px',
                padding: '1.25rem',
                marginTop: '1rem',
                transition: 'all 0.3s ease',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                }}
                onClick={() =>
                  setFormData((prev) => ({ ...prev, showJerseyDetails: !prev.showJerseyDetails }))
                }
              >
                <span>
                  Show "Jersey Details" Section
                  <small style={{ display: 'block', color: '#6b7280', fontWeight: 400, fontSize: '0.85rem', marginTop: '0.25rem' }}>
                    When disabled, the Jersey Name, Jersey Number, T-Shirt Size, Short Size and Sleeve Type fields will be hidden from the registration form.
                  </small>
                </span>
                <span
                  style={{
                    position: 'relative',
                    width: '48px',
                    height: '26px',
                    borderRadius: '13px',
                    background: formData.showJerseyDetails ? '#3b82f6' : '#cbd5e1',
                    transition: 'background 0.3s ease',
                    flexShrink: 0,
                    marginLeft: '1rem',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: '3px',
                      left: formData.showJerseyDetails ? '25px' : '3px',
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                      transition: 'left 0.3s ease',
                    }}
                  />
                </span>
              </label>

              {formData.showJerseyDetails && (
                <div style={{ marginTop: '1.25rem', paddingTop: '1.25rem', borderTop: '1px solid #dbeafe' }}>
                  <p style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#374151', fontWeight: 500 }}>
                    Choose which jersey fields to show on the registration form:
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem 1.5rem' }}>
                    {[
                      { key: 'jerseyName', label: 'Jersey Name' },
                      { key: 'jerseyNumber', label: 'Jersey Number' },
                      { key: 'tshirtSize', label: 'T-Shirt Size' },
                      { key: 'shortSize', label: 'Short Size' },
                      { key: 'sleeveType', label: 'Sleeve Type' },
                    ].map(({ key, label }) => (
                      <label
                        key={key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          fontSize: '0.9rem',
                          color: '#1f2937',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={formData.jerseyFields?.[key] !== false}
                          onChange={() => toggleJerseyField(key)}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="form-section-divider">
              <h3>Organizer Details</h3>
            </div>

            {organizers.map((organizer, index) => (
              <div key={index} style={{
                background: '#f9fafb',
                padding: '1.5rem',
                borderRadius: '12px',
                marginBottom: '1.5rem',
                border: '2px solid #e5e7eb',
                position: 'relative'
              }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '1rem'
                }}>
                  <h4 style={{ margin: 0, color: '#4b5563', fontSize: '1.1rem' }}>
                    Organizer {index + 1}
                  </h4>
                  {organizers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeOrganizer(index)}
                      style={{
                        background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                        color: 'white',
                        border: 'none',
                        padding: '0.5rem 1rem',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontSize: '0.9rem',
                        fontWeight: '600',
                        transition: 'all 0.3s ease',
                        boxShadow: '0 2px 8px rgba(239, 68, 68, 0.3)'
                      }}
                      onMouseEnter={(e) => e.target.style.transform = 'translateY(-2px)'}
                      onMouseLeave={(e) => e.target.style.transform = 'translateY(0)'}
                    >
                      ✕ Remove
                    </button>
                  )}
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Organizer Name *</label>
                    <input
                      type="text"
                      value={organizer.name}
                      onChange={(e) => handleOrganizerChange(index, 'name', e.target.value)}
                      placeholder="Enter organizer name"
                    />
                    {errors[`organizer_${index}_name`] && (
                      <span className="error-message">{errors[`organizer_${index}_name`]}</span>
                    )}
                  </div>
                  <div className="form-group">
                    <label>Organizer Mobile *</label>
                    <input
                      type="tel"
                      value={organizer.mobile}
                      onChange={(e) => handleOrganizerChange(index, 'mobile', e.target.value)}
                      placeholder="Enter 10-digit mobile number"
                      maxLength="10"
                    />
                    {errors[`organizer_${index}_mobile`] && (
                      <span className="error-message">{errors[`organizer_${index}_mobile`]}</span>
                    )}
                  </div>
                </div>

                <div className="form-group">
                  <label>Organizer Photo *</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleOrganizerPhotoChange(index, e)}
                    style={{ padding: '0.5rem' }}
                  />
                  {errors[`organizer_${index}_photo`] && (
                    <span className="error-message">{errors[`organizer_${index}_photo`]}</span>
                  )}
                  {organizer.photoPreview && (
                    <div style={{ marginTop: '1rem' }}>
                      <img
                        src={organizer.photoPreview}
                        alt={`Organizer ${index + 1} Preview`}
                        style={{
                          maxWidth: '150px',
                          maxHeight: '150px',
                          borderRadius: '50%',
                          border: '3px solid #f59e0b',
                          objectFit: 'cover'
                        }}
                      />
                      <p style={{ marginTop: '0.5rem', fontSize: '0.9rem', color: '#10b981' }}>
                        ✓ Photo uploaded successfully
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))}

            <div style={{ marginBottom: '2rem' }}>
              <button
                type="button"
                onClick={addOrganizer}
                style={{
                  background: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
                  color: 'white',
                  border: 'none',
                  padding: '0.75rem 1.5rem',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  fontSize: '1rem',
                  fontWeight: '600',
                  transition: 'all 0.3s ease',
                  boxShadow: '0 4px 12px rgba(139, 92, 246, 0.3)',
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem'
                }}
                onMouseEnter={(e) => {
                  e.target.style.transform = 'translateY(-2px)';
                  e.target.style.boxShadow = '0 6px 16px rgba(139, 92, 246, 0.4)';
                }}
                onMouseLeave={(e) => {
                  e.target.style.transform = 'translateY(0)';
                  e.target.style.boxShadow = '0 4px 12px rgba(139, 92, 246, 0.3)';
                }}
              >
                <span style={{ fontSize: '1.2rem' }}>+</span>
                Add Another Organizer
              </button>
            </div>

            <div className="form-actions">
              <button type="button" onClick={() => navigate('/tournaments')} className="btn-secondary" disabled={uploading}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={uploading}>
                {uploading ? 'Updating Tournament...' : 'Update Tournament'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default EditTournament;
