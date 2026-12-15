import { useState } from 'react';
import { addKabaddiPlayer } from '../utils/firebaseStorage';
import { PLAYING_POSITIONS, calculateAge } from './RegisterKabaddiPlayer';
import './RegisterPlayer.css';

const initialFormData = {
  name: '', fatherName: '', email: '', mobile: '', dateOfBirth: '', age: '',
  gender: '0', address: '', qualification: '', occupation: '', height: '',
  weight: '', photo: '', position: '', achievements: '', experience: '',
};

const PublicKabaddiRegister = () => {
  const [formData, setFormData] = useState(initialFormData);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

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
    if (!formData.position) newErrors.position = 'Playing position is required';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    setLoading(true);
    try {
      await addKabaddiPlayer(formData);
      setSubmitted(true);
      setFormData(initialFormData);
    } catch (err) {
      setErrors({ submit: 'Failed to register. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="register-container">
        <div className="register-content">
          <div className="player-form success-screen">
            <div className="success-icon-circle">✓</div>
            <h2>Registration Successful!</h2>
            <p>Thank you for registering as a Kabaddi player with Uday Institute of Kabaddi.</p>
            <button className="btn-submit" onClick={() => setSubmitted(false)}>Register Another Player</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="register-container">
      <div className="register-content">
        <div className="register-header">
          <span className="institute-eyebrow">🥇 Uday Institute of Kabaddi</span>
          <h2>🤼 Player Registration</h2>
          <p>Register yourself as a Kabaddi player and join our academy</p>
        </div>
        {errors.submit && <div className="error-message">{errors.submit}</div>}

        <form onSubmit={handleSubmit} className="player-form">
          <div className="form-section-divider">
            <span className="section-icon">🧍</span>
            <h3>Personal Details</h3>
          </div>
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

          <div className="form-section-divider">
            <span className="section-icon">📞</span>
            <h3>Contact Details</h3>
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
              <input type="text" name="age" value={formData.age} readOnly placeholder="Auto-calculated from DOB" />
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

          <div className="form-section-divider">
            <span className="section-icon">🎓</span>
            <h3>Background</h3>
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

          <div className="form-section-divider">
            <span className="section-icon">📏</span>
            <h3>Physical Details</h3>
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

          <div className="form-section-divider">
            <span className="section-icon">🤼</span>
            <h3>Playing Details</h3>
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
              <select name="position" value={formData.position} onChange={handleChange}>
                <option value="">Select Playing Position</option>
                {PLAYING_POSITIONS.map((pos) => (
                  <option key={pos.value} value={pos.value}>{pos.label}</option>
                ))}
              </select>
              {errors.position && <span className="error-text">{errors.position}</span>}
            </div>
          </div>

          <div className="form-section-divider">
            <span className="section-icon">🏆</span>
            <h3>Achievements &amp; Experience</h3>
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
            <button type="submit" className="btn-submit" disabled={loading}>{loading ? 'Registering...' : 'Submit'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PublicKabaddiRegister;
