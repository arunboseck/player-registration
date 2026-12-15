import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addKabaddiPlayer } from '../utils/firebaseStorage';
import { useAuth } from '../contexts/AuthContext';
import PositionMultiSelect from '../components/PositionMultiSelect';
import './RegisterPlayer.css';

export const PLAYING_POSITIONS = [
  { value: 'left_corner', label: 'Left Corner' },
  { value: 'right_corner', label: 'Right Corner' },
  { value: 'left_cover', label: 'Left Cover' },
  { value: 'right_cover', label: 'Right Cover' },
  { value: 'left_in', label: 'Left In' },
  { value: 'right_in', label: 'Right In' },
  { value: 'center_man', label: 'Center Man' },
  { value: 'rider', label: 'Rider' },
];

/**
 * Age in completed years as of today, from a "YYYY-MM-DD" date-of-birth
 * string. Returns '' for an invalid/empty input so it can be dropped
 * straight into a form field's value.
 */
export const calculateAge = (dateOfBirth) => {
  if (!dateOfBirth) return '';
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return '';

  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age >= 0 ? String(age) : '';
};

const initialFormData = {
  name: '', fatherName: '', email: '', mobile: '', dateOfBirth: '', age: '',
  gender: '0', address: '', qualification: '', occupation: '', height: '',
  weight: '', photo: '', position: [], achievements: '', experience: '',
};

const RegisterKabaddiPlayer = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [formData, setFormData] = useState(initialFormData);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'dateOfBirth') {
      setFormData((prev) => ({ ...prev, dateOfBirth: value, age: calculateAge(value) }));
      if (errors.dateOfBirth || errors.age) {
        setErrors((prev) => ({ ...prev, dateOfBirth: '', age: '' }));
      }
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const handlePositionChange = (selected) => {
    setFormData((prev) => ({ ...prev, position: selected }));
    if (errors.position) setErrors((prev) => ({ ...prev, position: '' }));
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setFormData((prev) => ({ ...prev, photo: reader.result }));
      reader.readAsDataURL(file);
    }
  };

  const validateForm = () => {
    const newErrors = {};
    if (!formData.name.trim()) newErrors.name = 'Name is required';
    if (!formData.mobile.trim()) newErrors.mobile = 'Mobile number is required';
    else if (!/^\d{10}$/.test(formData.mobile)) newErrors.mobile = 'Please enter a valid 10-digit mobile number';
    if (!formData.dateOfBirth) newErrors.dateOfBirth = 'Date of birth is required';
    if (!formData.age) newErrors.age = 'Age is required';
    if (!formData.photo) newErrors.photo = 'Player photo is required';
    if (!formData.position || formData.position.length === 0) newErrors.position = 'Playing position is required';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    setLoading(true);
    try {
      await addKabaddiPlayer(formData);
      navigate('/kabaddi-players');
    } catch (err) {
      setErrors({ submit: 'Failed to register kabaddi player. Please try again.' });
      setLoading(false);
    }
  };

  return (
    <div className="register-container">
      <nav className="navbar">
        <div className="navbar-brand"><h1>🤼 Kabaddi Player Management</h1></div>
        <div className="navbar-actions">
          <button onClick={() => navigate('/dashboard')} className="btn-nav">Dashboard</button>
          <button onClick={() => navigate('/kabaddi-players')} className="btn-nav">All Players</button>
          <button onClick={() => { logout(); navigate('/'); }} className="btn-logout">Logout</button>
        </div>
      </nav>

      <div className="register-content">
        <h2>Add Kabaddi Player</h2>
        {errors.submit && <div className="error-message">{errors.submit}</div>}

        <form onSubmit={handleSubmit} className="player-form">
          <div className="form-row">
            <div className="form-group">
              <label>Name <span className="required">*</span></label>
              <input type="text" name="name" value={formData.name} onChange={handleChange} placeholder="Player Name" />
              {errors.name && <span className="error-text">{errors.name}</span>}
            </div>
            <div className="form-group">
              <label>Father Name</label>
              <input type="text" name="fatherName" value={formData.fatherName} onChange={handleChange} placeholder="Player Father Name" />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Email</label>
              <input type="email" name="email" value={formData.email} onChange={handleChange} placeholder="Player Email" />
            </div>
            <div className="form-group">
              <label>Mobile <span className="required">*</span></label>
              <input type="tel" name="mobile" value={formData.mobile} onChange={handleChange} placeholder="Enter 10-digit mobile number" />
              {errors.mobile && <span className="error-text">{errors.mobile}</span>}
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Date of Birth <span className="required">*</span></label>
              <input type="date" name="dateOfBirth" value={formData.dateOfBirth} onChange={handleChange} />
              {errors.dateOfBirth && <span className="error-text">{errors.dateOfBirth}</span>}
            </div>
            <div className="form-group">
              <label>Age <span className="required">*</span></label>
              <input type="text" name="age" value={formData.age} onChange={handleChange} placeholder="Player Age" />
              {errors.age && <span className="error-text">{errors.age}</span>}
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Gender <span className="required">*</span></label>
              <div className="radio-inline">
                <label><input type="radio" name="gender" value="0" checked={formData.gender === '0'} onChange={handleChange} /> Male</label>
                <label><input type="radio" name="gender" value="1" checked={formData.gender === '1'} onChange={handleChange} /> Female</label>
              </div>
            </div>
            <div className="form-group">
              <label>Address</label>
              <textarea name="address" value={formData.address} onChange={handleChange} placeholder="Player Address"></textarea>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Education Qualification</label>
              <input type="text" name="qualification" value={formData.qualification} onChange={handleChange} placeholder="Player Qualification" />
            </div>
            <div className="form-group">
              <label>Occupation</label>
              <input type="text" name="occupation" value={formData.occupation} onChange={handleChange} placeholder="Player Occupation" />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Height</label>
              <input type="text" name="height" value={formData.height} onChange={handleChange} placeholder="Player Height" />
            </div>
            <div className="form-group">
              <label>Weight</label>
              <input type="text" name="weight" value={formData.weight} onChange={handleChange} placeholder="Player Weight" />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Player Photo <span className="required">*</span></label>
              <input type="file" accept="image/*" onChange={handlePhotoChange} className="file-input" />
              {errors.photo && <span className="error-text">{errors.photo}</span>}
              {formData.photo && <div className="photo-preview"><img src={formData.photo} alt="Preview" /></div>}
            </div>
            <div className="form-group">
              <label>Playing Position <span className="required">*</span></label>
              <PositionMultiSelect options={PLAYING_POSITIONS} value={formData.position} onChange={handlePositionChange} />
              {errors.position && <span className="error-text">{errors.position}</span>}
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Achievements</label>
              <input type="text" name="achievements" value={formData.achievements} onChange={handleChange} placeholder="Player Achievements" />
            </div>
            <div className="form-group">
              <label>Previous Experience</label>
              <textarea name="experience" value={formData.experience} onChange={handleChange} placeholder="Previous Experience"></textarea>
            </div>
          </div>

          <div className="form-actions">
            <button type="button" onClick={() => navigate('/kabaddi-players')} className="btn-cancel" disabled={loading}>Cancel</button>
            <button type="submit" className="btn-submit" disabled={loading}>{loading ? 'Registering...' : 'Submit'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RegisterKabaddiPlayer;
