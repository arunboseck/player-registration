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

  useEffect(() => {
    loadPlayers();
  }, []);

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
                  <div className="player-actions" style={{ marginTop: '10px', display: 'flex', gap: '8px' }}>
                    <button className="btn-nav" onClick={() => handleEdit(player.id)}>Edit</button>
                    <button className="btn-logout" onClick={() => handleDelete(player.id)}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default KabaddiPlayers;
