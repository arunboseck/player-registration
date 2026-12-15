import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import { getKabaddiPlayers, deleteKabaddiPlayer } from '../utils/firebaseStorage';
import { useAuth } from '../contexts/AuthContext';
import { PLAYING_POSITIONS } from './RegisterKabaddiPlayer';
import LoadingSpinner from '../components/LoadingSpinner';
import udayHeaderImg from '../assets/uday-header.jpg';
import './Players.css';

// Fetches a same-origin bundled asset (e.g. the institute header banner) and
// converts it to a base64 data URL so jsPDF's addImage() can embed it.
const loadImageAsDataUrl = async (url) => {
  const response = await fetch(url);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

// Loads a (possibly cross-origin, e.g. Cloudinary) photo URL into a square,
// center-cropped JPEG data URL so it can be embedded in the jsPDF document.
const loadPhotoForPdf = (imageUrl) => {
  return new Promise((resolve) => {
    if (!imageUrl) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = setTimeout(() => resolve(null), 10000);
    img.onload = () => {
      clearTimeout(timeout);
      try {
        const canvas = document.createElement('canvas');
        const size = 300;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        const cropSize = Math.min(img.width, img.height);
        const sx = (img.width - cropSize) / 2;
        const sy = (img.height - cropSize) / 2;
        ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch (e) {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    img.src = imageUrl;
  });
};

const POSITION_LABELS = PLAYING_POSITIONS.reduce((acc, p) => {
  acc[p.value] = p.label;
  return acc;
}, {});

const KabaddiPlayers = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [players, setPlayers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterPosition, setFilterPosition] = useState('');
  const [loading, setLoading] = useState(true);
  const [openDropdownId, setOpenDropdownId] = useState(null);
  const [viewPlayer, setViewPlayer] = useState(null);

  useEffect(() => {
    loadPlayers();
  }, []);

  // Close the 3-dot dropdown when clicking outside of it
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (openDropdownId && !event.target.closest('.player-card-menu')) {
        setOpenDropdownId(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [openDropdownId]);

  const loadPlayers = async () => {
    setLoading(true);
    try {
      const data = await getKabaddiPlayers();
      setPlayers(data);
    } catch (error) {
      console.error('Error loading kabaddi players:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this player?')) {
      await deleteKabaddiPlayer(id);
      loadPlayers();
    }
  };

  const handleEdit = (id) => navigate(`/edit-kabaddi-player/${id}`);
  const handleLogout = () => { logout(); navigate('/'); };
  const toggleDropdown = (playerId) => setOpenDropdownId(openDropdownId === playerId ? null : playerId);

  const getPositionLabel = (player) =>
    Array.isArray(player.position)
      ? player.position.map((p) => POSITION_LABELS[p] || p).join(', ')
      : POSITION_LABELS[player.position] || player.position || '-';

  const handleDownloadPDF = async (player) => {
    try {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const pageWidth = 210;
      const marginX = 14;

      // ---- Header banner (exact institute header image) ----
      const headerAspect = 2480 / 640; // source image width / height
      const headerHeight = pageWidth / headerAspect;
      const headerDataUrl = await loadImageAsDataUrl(udayHeaderImg);
      doc.addImage(headerDataUrl, 'JPEG', 0, 0, pageWidth, headerHeight);

      // ---- Player photo box (top-right of the body) ----
      const photoX = pageWidth - 48;
      const photoY = headerHeight + 8;
      const photoSize = 34;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.4);
      doc.rect(photoX, photoY, photoSize, photoSize);
      const photoData = await loadPhotoForPdf(player.photo);
      if (photoData) {
        doc.addImage(photoData, 'JPEG', photoX + 1, photoY + 1, photoSize - 2, photoSize - 2);
      }

      // ---- Numbered field list ----
      doc.setTextColor(0, 0, 0);
      const labelX = marginX;
      const colonX = marginX + 62;
      let y = headerHeight + 16;
      const lineGap = 8.2;

      const addField = (num, label, value, opts = {}) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(`${num}. ${label}`, labelX, y);
        doc.setFont('helvetica', 'normal');
        const text = value && String(value).trim() ? String(value) : '';
        if (opts.multiline) {
          const wrapped = doc.splitTextToSize(text, 80);
          doc.text(`: ${wrapped[0] || ''}`, colonX, y);
          for (let i = 1; i < wrapped.length; i++) {
            y += 5;
            doc.text(wrapped[i], colonX + 2.5, y);
          }
        } else {
          doc.text(`: ${text}`, colonX, y);
        }
        y += lineGap;
      };

      const dobFormatted = player.dateOfBirth
        ? new Date(player.dateOfBirth).toLocaleDateString('en-US')
        : '';

      addField(1, 'Name', player.name);
      addField(2, 'Father Name', player.fatherName);
      addField(3, 'Date of Birth', dobFormatted);
      addField(4, 'Permanent Address', player.address, { multiline: true });
      addField(5, 'Contact No', player.mobile);
      addField(6, 'Height', player.height ? `${player.height}cm` : '');
      addField(7, 'Weight', player.weight ? `${player.weight} KG` : '');
      addField(8, 'Educational Qualification', player.qualification);
      addField(9, 'Occupation (if any):', player.occupation);
      addField(10, 'Any achievement in Kabaddi', player.achievements);
      addField(11, 'Position of play', getPositionLabel(player));
      addField(12, 'Previous experience (if any)', player.experience);

      // ---- Signature lines ----
      y += 4;
      const sigLabelX = pageWidth - 90;
      const sigBoxX = pageWidth - 60;
      const sigBoxW = 46;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text('Parent Signature', sigLabelX, y + 4, { align: 'right' });
      doc.rect(sigBoxX, y, sigBoxW, 7);

      y += 10;
      doc.text('Signature', sigLabelX, y + 4, { align: 'right' });
      doc.rect(sigBoxX, y, sigBoxW, 7);

      // ---- Office use only box ----
      y += 14;
      const officeBoxHeight = 28;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.4);
      doc.rect(marginX, y, pageWidth - marginX * 2, officeBoxHeight);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('OFFICE USE ONLY', pageWidth / 2, y + 7, { align: 'center' });
      doc.setLineWidth(0.2);
      doc.line(pageWidth / 2 - 22, y + 7.8, pageWidth / 2 + 22, y + 7.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text('Season', marginX + 4, y + 14);
      doc.setLineDashPattern([0.6, 0.8], 0);
      doc.line(marginX + 20, y + 14, pageWidth - marginX - 4, y + 14);

      doc.text('if any remarks', marginX + 4, y + 20);
      doc.line(marginX + 28, y + 20, pageWidth - marginX - 4, y + 20);

      doc.setLineDashPattern([], 0);
      doc.text('Office Incharge', marginX + 4, y + 26);
      doc.setLineDashPattern([0.6, 0.8], 0);
      doc.line(marginX + 28, y + 26, pageWidth / 2 + 15, y + 26);
      doc.setLineDashPattern([], 0);
      doc.text('Reg. No', pageWidth / 2 + 20, y + 26);
      doc.setLineDashPattern([0.6, 0.8], 0);
      doc.line(pageWidth / 2 + 35, y + 26, pageWidth - marginX - 4, y + 26);
      doc.setLineDashPattern([], 0);

      // ---- Footer: date + seal ----
      y += officeBoxHeight + 14;
      doc.setFontSize(9.5);
      doc.text(new Date().toLocaleDateString('en-GB').split('/').join('/'), marginX, y);
      doc.setFont('helvetica', 'bold');
      doc.text('Seal of Authority/Signature', pageWidth - marginX, y, { align: 'right' });

      const filename = `${(player.name || 'Player').replace(/\s+/g, '_')}_Kabaddi_Registration.pdf`;
      doc.save(filename);
    } catch (error) {
      console.error('PDF generation error:', error);
      alert('Failed to generate PDF. Please try again.');
    }
  };

  const filteredPlayers = players.filter((player) => {
    const matchesSearch = searchTerm.trim()
      ? (player.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (player.mobile || '').includes(searchTerm)
      : true;
    const matchesPosition = filterPosition
      ? Array.isArray(player.position)
        ? player.position.includes(filterPosition)
        : player.position === filterPosition
      : true;
    return matchesSearch && matchesPosition;
  });

  return (
    <div className="players-container">
      <nav className="navbar">
        <div className="navbar-brand"><h1>🤼 Kabaddi Player Management</h1></div>
        <div className="navbar-actions">
          <button onClick={() => navigate('/dashboard')} className="btn-nav">Dashboard</button>
          <button onClick={() => navigate('/add-kabaddi-player')} className="btn-nav">Register Player</button>
          <button onClick={handleLogout} className="btn-logout">Logout</button>
        </div>
      </nav>

      <div className="players-content">
        <div className="players-header">
          <h2>All Kabaddi Players ({players.length})</h2>
          <div className="header-actions">
            <button onClick={() => navigate('/add-kabaddi-player')} className="btn-add">
              + Add New Player
            </button>
          </div>
        </div>

        <div className="filters">
          <div className="search-box">
            <input
              type="text"
              placeholder="Type to search by name or mobile number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="filter-box">
            <select value={filterPosition} onChange={(e) => setFilterPosition(e.target.value)}>
              <option value="">All Positions</option>
              {PLAYING_POSITIONS.map((pos) => (
                <option key={pos.value} value={pos.value}>{pos.label}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="no-players">
            <LoadingSpinner />
            <p>Loading players...</p>
          </div>
        ) : filteredPlayers.length === 0 ? (
          <div className="no-players">
            <p>No players found. {searchTerm || filterPosition ? 'Try adjusting your filters.' : 'Register your first kabaddi player!'}</p>
          </div>
        ) : (
          <div className="players-grid">
            {filteredPlayers.map((player) => (
              <div key={player.id} className="player-card">
                {/* 3-Dot Menu */}
                <div className="player-card-menu">
                  <button
                    className="player-menu-btn"
                    onClick={() => toggleDropdown(player.id)}
                    title="More options"
                  >
                    ⋮
                  </button>
                  {openDropdownId === player.id && (
                    <div className="player-menu-dropdown">
                      <button
                        className="player-menu-item"
                        onClick={() => {
                          setViewPlayer(player);
                          setOpenDropdownId(null);
                        }}
                      >
                        <span className="player-menu-icon">👁️</span>
                        View Player
                      </button>
                      <button
                        className="player-menu-item"
                        onClick={() => {
                          handleEdit(player.id);
                          setOpenDropdownId(null);
                        }}
                      >
                        <span className="player-menu-icon">✏️</span>
                        Edit Player
                      </button>
                      <button
                        className="player-menu-item"
                        onClick={() => {
                          handleDownloadPDF(player);
                          setOpenDropdownId(null);
                        }}
                      >
                        <span className="player-menu-icon">📄</span>
                        Download as PDF
                      </button>
                      <button
                        className="player-menu-item player-menu-item-danger"
                        onClick={() => {
                          handleDelete(player.id);
                          setOpenDropdownId(null);
                        }}
                      >
                        <span className="player-menu-icon">🗑️</span>
                        Delete Player
                      </button>
                    </div>
                  )}
                </div>

                <div className="player-photo">
                  {player.photo ? (
                    <img src={player.photo} alt={player.name} />
                  ) : (
                    <div className="photo-placeholder">📷</div>
                  )}
                </div>
                <div className="player-info">
                  <h3>{player.name}</h3>
                  <p className="player-position">
                    {Array.isArray(player.position)
                      ? player.position.map((p) => POSITION_LABELS[p] || p).join(', ')
                      : POSITION_LABELS[player.position] || player.position || '-'}
                  </p>
                  <div className="player-details">
                    <p><strong>Mobile:</strong> {player.mobile}</p>
                    <p><strong>DOB:</strong> {player.dateOfBirth ? new Date(player.dateOfBirth).toLocaleDateString() : '-'}</p>
                    <p><strong>Age:</strong> {player.age || '-'}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* View Player Modal — mirrors the Download-as-PDF card layout */}
      {viewPlayer && (
        <div className="modal-overlay" onClick={() => setViewPlayer(null)}>
          <div className="modal-content pdf-preview-modal" onClick={(e) => e.stopPropagation()}>
            <button className="btn-close-modal pdf-preview-close" onClick={() => setViewPlayer(null)}>×</button>
            <img src={udayHeaderImg} alt="Uday Institute of Kabaddi" className="pdf-preview-header" />
            <div className="pdf-preview-body">
              <div className="pdf-preview-photo">
                {viewPlayer.photo ? (
                  <img src={viewPlayer.photo} alt={viewPlayer.name} />
                ) : (
                  <div className="photo-placeholder">📷</div>
                )}
              </div>
              <ol className="pdf-preview-fields">
                <li><span className="pdf-field-label">Name</span><span className="pdf-field-value">{viewPlayer.name || '-'}</span></li>
                <li><span className="pdf-field-label">Father Name</span><span className="pdf-field-value">{viewPlayer.fatherName || '-'}</span></li>
                <li><span className="pdf-field-label">Date of Birth</span><span className="pdf-field-value">{viewPlayer.dateOfBirth ? new Date(viewPlayer.dateOfBirth).toLocaleDateString('en-US') : '-'}</span></li>
                <li><span className="pdf-field-label">Permanent Address</span><span className="pdf-field-value">{viewPlayer.address || '-'}</span></li>
                <li><span className="pdf-field-label">Contact No</span><span className="pdf-field-value">{viewPlayer.mobile || '-'}</span></li>
                <li><span className="pdf-field-label">Height</span><span className="pdf-field-value">{viewPlayer.height ? `${viewPlayer.height}cm` : '-'}</span></li>
                <li><span className="pdf-field-label">Weight</span><span className="pdf-field-value">{viewPlayer.weight ? `${viewPlayer.weight} KG` : '-'}</span></li>
                <li><span className="pdf-field-label">Educational Qualification</span><span className="pdf-field-value">{viewPlayer.qualification || '-'}</span></li>
                <li><span className="pdf-field-label">Occupation (if any)</span><span className="pdf-field-value">{viewPlayer.occupation || '-'}</span></li>
                <li><span className="pdf-field-label">Any achievement in Kabaddi</span><span className="pdf-field-value">{viewPlayer.achievements || '-'}</span></li>
                <li><span className="pdf-field-label">Position of play</span><span className="pdf-field-value">{getPositionLabel(viewPlayer)}</span></li>
                <li><span className="pdf-field-label">Previous experience (if any)</span><span className="pdf-field-value">{viewPlayer.experience || '-'}</span></li>
              </ol>
            </div>
            <div className="pdf-preview-actions">
              <button className="btn-primary" onClick={() => handleDownloadPDF(viewPlayer)}>📄 Download as PDF</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default KabaddiPlayers;
