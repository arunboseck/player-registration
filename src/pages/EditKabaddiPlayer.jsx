import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getKabaddiPlayer, updateKabaddiPlayer } from '../utils/firebaseStorage';
import { useAuth } from '../contexts/AuthContext';
import { PLAYING_POSITIONS, calculateAge } from './RegisterKabaddiPlayer';
import PositionMultiSelect from '../components/PositionMultiSelect';
import './RegisterPlayer.css';

const EditKabaddiPlayer = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [formData, setFormData] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadPlayer = async () => {
      const player = await getKabaddiPlayer(id);
      if (player) {
        setFormData({
          name: player.name || '', fatherName: player.fatherName || '', email: player.email || '',
          mobile: player.mobile || '', dateOfBirth: player.dateOfBirth || '', age: player.age || '',
          gender: player.gender || '0', address: player.address || '', qualification: player.qualification || '',
          occupation: player.occupation || '', height: player.height || '', weight: player.weight || '',
          photo: player.photo || '', position: player.position || [], achievements: player.achievements || '',
          experience: player.experience || '',
        });
        setPhotoPreview(player.photo || null);
      } else {
        navigate('/kabaddi-players');
      }
      setLoading(false);
    };
    loadPlayer();
  }, [id, navigate]);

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
      reader.onloadend = () => {
        setPhotoPreview(reader.result);
        setFormData((prev) => ({ ...prev, photo: reader.result }));
      };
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
    setSuccess(false);
    if (!validateForm()) return;
    try {
      await updateKabaddiPlayer(id, formData);
      setSuccess(true);
      setTimeout(() => navigate('/kabaddi-players'), 1500);
    } catch (error) {
      setErrors({ submit: 'Failed to update kabaddi player. Please try again.' });
    }
  };

  if (loading || !formData) return <div>Loading...</div>;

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
        <h2>Edit Kabaddi Player</h2>
        {success && <div className="success-message">Player updated successfully! Redirecting...</div>}
        {errors.submit && <div className="error-message">{errors.submit}</div>}

        <form onSubmit={handleSubmit} className="player-form">
          <div className="form-row">
            <div className="form-group">
              <label>Name <span className="required">*</span></label>
              <input type="text" name="name" value={formData.name} onChange={handleChange} />
              {errors.name && <span className="error-text">{errors.name}</span>}
            </div>
            <div className="form-group">
              <label>Father Name</label>
              <input type="text" name="fatherName" value={formData.fatherName} onChange={handleChange} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Email</label>
              <input type="email" name="email" value={formData.email} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>Mobile <span className="required">*</span></label>
              <input type="tel" name="mobile" value={formData.mobile} onChange={handleChange} />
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
              <input type="text" name="age" value={formData.age} onChange={handleChange} />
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
              <textarea name="address" value={formData.address} onChange={handleChange}></textarea>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Education Qualification</label>
              <input type="text" name="qualification" value={formData.qualification} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>Occupation</label>
              <input type="text" name="occupation" value={formData.occupation} onChange={handleChange} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Height</label>
              <input type="text" name="height" value={formData.height} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>Weight</label>
              <input type="text" name="weight" value={formData.weight} onChange={handleChange} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Player Photo <span className="required">*</span></label>
              <input type="file" accept="image/*" onChange={handlePhotoChange} />
              {errors.photo && <span className="error-text">{errors.photo}</span>}
              {photoPreview && <div className="photo-preview"><img src={photoPreview} alt="Preview" /></div>}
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
              <input type="text" name="achievements" value={formData.achievements} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>Previous Experience</label>
              <textarea name="experience" value={formData.experience} onChange={handleChange}></textarea>
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-submit">Update Player</button>
            <button type="button" onClick={() => navigate('/kabaddi-players')} className="btn-cancel">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EditKabaddiPlayer;
