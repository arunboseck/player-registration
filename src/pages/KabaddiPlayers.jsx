import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getKabaddiPlayers, deleteKabaddiPlayer } from '../utils/firebaseStorage';
import { useAuth } from '../contexts/AuthContext';
import { PLAYING_POSITIONS } from './RegisterKabaddiPlayer';
import LoadingSpinner from '../components/LoadingSpinner';
import './Players.css';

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

      {/* View Player Modal */}
      {viewPlayer && (
        <div className="modal-overlay" onClick={() => setViewPlayer(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{viewPlayer.name}</h3>
              <button className="btn-close-modal" onClick={() => setViewPlayer(null)}>×</button>
            </div>
            <div className="modal-body">
              <div className="player-photo" style={{ margin: '0 auto 1.5rem' }}>
                {viewPlayer.photo ? (
                  <img src={viewPlayer.photo} alt={viewPlayer.name} />
                ) : (
                  <div className="photo-placeholder">📷</div>
                )}
              </div>
              <p className="player-position" style={{ textAlign: 'center' }}>
                {Array.isArray(viewPlayer.position)
                  ? viewPlayer.position.map((p) => POSITION_LABELS[p] || p).join(', ')
                  : POSITION_LABELS[viewPlayer.position] || viewPlayer.position || '-'}
              </p>
              <div className="player-details">
                <p><strong>Father Name:</strong> {viewPlayer.fatherName || '-'}</p>
                <p><strong>Email:</strong> {viewPlayer.email || '-'}</p>
                <p><strong>Mobile:</strong> {viewPlayer.mobile || '-'}</p>
                <p><strong>DOB:</strong> {viewPlayer.dateOfBirth ? new Date(viewPlayer.dateOfBirth).toLocaleDateString() : '-'}</p>
                <p><strong>Age:</strong> {viewPlayer.age || '-'}</p>
                <p><strong>Gender:</strong> {viewPlayer.gender === '1' ? 'Female' : 'Male'}</p>
                <p><strong>Address:</strong> {viewPlayer.address || '-'}</p>
                <p><strong>Qualification:</strong> {viewPlayer.qualification || '-'}</p>
                <p><strong>Occupation:</strong> {viewPlayer.occupation || '-'}</p>
                <p><strong>Height:</strong> {viewPlayer.height || '-'}</p>
                <p><strong>Weight:</strong> {viewPlayer.weight || '-'}</p>
                <p><strong>Achievements:</strong> {viewPlayer.achievements || '-'}</p>
                <p><strong>Previous Experience:</strong> {viewPlayer.experience || '-'}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default KabaddiPlayers;
