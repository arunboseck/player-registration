import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  getPlayers,
  getTournaments,
  getTournamentRegistrations,
  getLiveAuctionSettings,
  updateLiveAuctionSettings
} from '../utils/firebaseStorage';
import {
  exportDatabase,
  downloadBackup,
  validateBackup,
  getBackupStats,
  importDatabase
} from '../utils/firebaseBackup';
import {
  saveBackupToServer,
  listBackupsFromServer,
  downloadBackupFromServer,
  loadBackupFromServer,
  deleteBackupFromServer,
  checkServerHealth
} from '../utils/backupApi';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import { useModal } from '../hooks/useModal';
import './Settings.css';
import './Players.css';

const Settings = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [dbStats, setDbStats] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [backupPreview, setBackupPreview] = useState(null);
  const [uploadedBackup, setUploadedBackup] = useState(null);
  const [backupList, setBackupList] = useState([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [deletingBackup, setDeletingBackup] = useState(null);
  const [serverOnline, setServerOnline] = useState(true);
  const [checkingServer, setCheckingServer] = useState(false);
  const [showStartInstructions, setShowStartInstructions] = useState(false);
  const [commandCopied, setCommandCopied] = useState(false);
  const [liveAuctionUrl, setLiveAuctionUrl] = useState('');
  const [liveAuctionEnabled, setLiveAuctionEnabled] = useState(false);
  const [savingLiveAuction, setSavingLiveAuction] = useState(false);
  const { modalState, hideModal, showSuccess, showError, showConfirm } = useModal();

  const handleLogout = async () => {
    if (window.confirm('Are you sure you want to logout?')) {
      await logout();
      navigate('/');
    }
  };

  useEffect(() => {
    loadDatabaseStats();
    checkServer();
    loadBackupList();
    loadLiveAuctionSettings();
  }, []);

  const loadLiveAuctionSettings = async () => {
    const settings = await getLiveAuctionSettings();
    setLiveAuctionUrl(settings.url);
    setLiveAuctionEnabled(settings.enabled);
  };

  const handleSaveLiveAuction = async (e) => {
    e.preventDefault();
    try {
      setSavingLiveAuction(true);
      await updateLiveAuctionSettings({ url: liveAuctionUrl.trim(), enabled: liveAuctionEnabled });
      showSuccess('Live Auction Settings Saved', 'The public Live Auction page has been updated.');
    } catch (error) {
      console.error('Error saving live auction settings:', error);
      showError('Save Failed', error.message || 'Could not save live auction settings.');
    } finally {
      setSavingLiveAuction(false);
    }
  };

  const checkServer = async () => {
    const isOnline = await checkServerHealth();
    setServerOnline(isOnline);
    if (!isOnline) {
      console.warn('⚠️ Backup server is offline. Please start the backend server.');
    }
  };

  const handleCheckServerAgain = async () => {
    setCheckingServer(true);
    try {
      await checkServer();
    } finally {
      setCheckingServer(false);
    }
  };

  const START_SERVER_COMMAND = 'cd backend && npm start';

  const handleCopyStartCommand = async () => {
    try {
      await navigator.clipboard.writeText(START_SERVER_COMMAND);
      setCommandCopied(true);
      setTimeout(() => setCommandCopied(false), 2000);
    } catch (error) {
      console.error('Could not copy command:', error);
    }
  };

  const loadDatabaseStats = async () => {
    try {
      setLoading(true);
      const players = await getPlayers();
      const tournaments = await getTournaments();

      let totalRegistrations = 0;
      for (const tournament of tournaments) {
        const regs = await getTournamentRegistrations(tournament.id);
        totalRegistrations += regs.length;
      }

      setDbStats({
        totalPlayers: players.length,
        totalTournaments: tournaments.length,
        totalRegistrations: totalRegistrations
      });
    } catch (error) {
      console.error('Error loading stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadBackupList = async () => {
    try {
      setLoadingBackups(true);
      const backups = await listBackupsFromServer();
      setBackupList(backups);
    } catch (error) {
      console.error('Error loading backup list:', error);
      // Don't show error modal, just log it
      setBackupList([]);
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleExportDatabase = async () => {
    try {
      setExporting(true);
      const backup = await exportDatabase();

      // Save to backend server
      await saveBackupToServer(backup);

      // Also download to user's device
      downloadBackup(backup);

      // Refresh backup list
      await loadBackupList();

      showSuccess('Database Exported Successfully!', `Backup saved to server and downloaded to your device. ${backup.metadata.totalPlayers} players, ${backup.metadata.totalTournaments} tournaments, ${backup.metadata.totalRegistrations} registrations.`);
    } catch (error) {
      console.error('Export error:', error);
      showError('Export Failed', error.message);
    } finally {
      setExporting(false);
    }
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const backup = JSON.parse(e.target.result);
        const validation = validateBackup(backup);

        if (!validation.valid) {
          showError('Invalid Backup File', validation.errors.join('\n'));
          return;
        }

        setUploadedBackup(backup);
        const stats = getBackupStats(backup);
        setBackupPreview(stats);

        showSuccess('Backup File Loaded', `Valid backup file from ${stats.exported_at}`);
      } catch (error) {
        showError('Invalid File', 'Could not parse JSON file. Please upload a valid backup file.');
      }
    };
    reader.readAsText(file);
  };

  const handleRestoreDatabase = () => {
    if (!uploadedBackup) {
      showError('No Backup Selected', 'Please upload a backup file first.');
      return;
    }

    showConfirm(
      'Restore Database?',
      `This will restore the database from backup (${backupPreview.players} players, ${backupPreview.tournaments} tournaments, ${backupPreview.registrations} registrations). Current data will be merged with the backup. Continue?`,
      () => performRestore()
    );
  };

  const performRestore = async () => {
    try {
      setImporting(true);
      hideModal();

      // Create auto-backup before restore
      const currentBackup = await exportDatabase();
      await saveBackupToServer(currentBackup);
      downloadBackup(currentBackup, `auto_backup_before_restore_${new Date().toISOString().slice(0, 10)}.json`);

      // Perform restore
      const result = await importDatabase(uploadedBackup, { mode: 'merge' });

      showSuccess('Database Restored Successfully!', `Imported ${result.imported.players} players, ${result.imported.tournaments} tournaments, and ${result.imported.registrations} registrations in ${result.duration}.`);

      // Reload stats and backup list
      loadDatabaseStats();
      loadBackupList();
      setUploadedBackup(null);
      setBackupPreview(null);
    } catch (error) {
      console.error('Restore error:', error);
      showError('Restore Failed', error.message);
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadFromServer = async (backup) => {
    try {
      await downloadBackupFromServer(backup.name);
      showSuccess('Backup Downloaded', `Downloaded ${backup.name} to your device.`);
    } catch (error) {
      console.error('Download error:', error);
      showError('Download Failed', error.message);
    }
  };

  const handleDeleteBackup = async (backup) => {
    const confirmed = await showConfirm(
      'Delete Backup?',
      `Are you sure you want to delete "${backup.name}"? This action cannot be undone.`
    );

    if (confirmed) {
      try {
        setDeletingBackup(backup.name);
        await deleteBackupFromServer(backup.name);
        await loadBackupList();
        showSuccess('Backup Deleted', `Successfully deleted ${backup.name}`);
      } catch (error) {
        console.error('Delete error:', error);
        showError('Delete Failed', error.message);
      } finally {
        setDeletingBackup(null);
      }
    }
  };

  const handleRestoreFromServer = async (backup) => {
    const confirmed = await showConfirm(
      'Restore from Backup?',
      `This will restore the database from "${backup.name}" (${backup.totalPlayers} players, ${backup.totalTournaments} tournaments, ${backup.totalRegistrations} registrations). An auto-backup will be created first. Continue?`
    );

    if (confirmed) {
      try {
        setImporting(true);
        hideModal();

        // Load backup from server
        const backupData = await loadBackupFromServer(backup.name);

        // Create auto-backup before restore
        const currentBackup = await exportDatabase();
        await saveBackupToServer(currentBackup);
        downloadBackup(currentBackup, `auto_backup_before_restore_${new Date().toISOString().slice(0, 10)}.json`);

        // Perform restore
        const result = await importDatabase(backupData, { mode: 'merge' });

        showSuccess('Database Restored Successfully!', `Imported ${result.imported.players} players, ${result.imported.tournaments} tournaments, and ${result.imported.registrations} registrations in ${result.duration}.`);

        // Reload stats and backup list
        loadDatabaseStats();
        loadBackupList();
      } catch (error) {
        console.error('Restore error:', error);
        showError('Restore Failed', error.message);
      } finally {
        setImporting(false);
      }
    }
  };

  if (loading) {
    return (
      <div className="players-container">
        <nav className="navbar">
          <div className="navbar-brand">
            <h1>Cricket Player Management</h1>
          </div>
          <div className="navbar-actions">
            <button onClick={() => navigate('/dashboard')} className="btn-nav">
              Dashboard
            </button>
            <button onClick={handleLogout} className="btn-logout">
              Logout
            </button>
          </div>
        </nav>
        <div className="players-content">
          <LoadingSpinner />
          <p>Loading settings...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="players-container">
      <nav className="navbar">
        <div className="navbar-brand">
          <h1>Cricket Player Management</h1>
        </div>
        <div className="navbar-actions">
          <button onClick={() => navigate('/dashboard')} className="btn-nav">
            Dashboard
          </button>
          <button onClick={handleLogout} className="btn-logout">
            Logout
          </button>
        </div>
      </nav>

      <div className="players-content">
        <div className="players-header">
          <h2>⚙️ Settings</h2>
          <p className="header-subtitle">Manage database backups and system settings</p>
          {!serverOnline && (
            <div className="server-status-warning-wrapper">
              <div className="server-status-warning">
                <span>⚠️ Backup server is offline. Please start the backend server to manage backups.</span>
                <div className="server-status-warning-actions">
                  <button
                    type="button"
                    className="btn-start-server"
                    onClick={() => setShowStartInstructions((prev) => !prev)}
                  >
                    {showStartInstructions ? 'Hide Instructions' : 'How to Start Server'}
                  </button>
                  <button
                    type="button"
                    className="btn-check-server"
                    onClick={handleCheckServerAgain}
                    disabled={checkingServer}
                  >
                    {checkingServer ? 'Checking...' : 'Check Again'}
                  </button>
                </div>
              </div>
              {showStartInstructions && (
                <div className="server-start-instructions">
                  <p>
                    The backup server is a local program (<code>backend/server.js</code>) that must be
                    started on your own computer — a website cannot start it for you for security reasons.
                    Open a terminal on this computer, go to the project folder, and run:
                  </p>
                  <div className="server-start-command">
                    <code>{START_SERVER_COMMAND}</code>
                    <button type="button" className="btn-copy-command" onClick={handleCopyStartCommand}>
                      {commandCopied ? '✅ Copied' : '📋 Copy'}
                    </button>
                  </div>
                  <p>
                    Keep that terminal window open while you manage backups, then come back here and click
                    "Check Again".
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Database Statistics */}
        <div className="settings-section">
          <h2 className="section-title">📊 Database Statistics</h2>
          <div className="stats-grid">
            <div className="stat-card stat-card-purple">
              <div className="stat-icon">👥</div>
              <div className="stat-value">{dbStats?.totalPlayers || 0}</div>
              <div className="stat-label">Total Players</div>
            </div>
            <div className="stat-card stat-card-blue">
              <div className="stat-icon">🏆</div>
              <div className="stat-value">{dbStats?.totalTournaments || 0}</div>
              <div className="stat-label">Total Tournaments</div>
            </div>
            <div className="stat-card stat-card-green">
              <div className="stat-icon">📝</div>
              <div className="stat-value">{dbStats?.totalRegistrations || 0}</div>
              <div className="stat-label">Total Registrations</div>
            </div>
          </div>
        </div>

        {/* Live Auction Settings */}
        <div className="settings-section">
          <h2 className="section-title">🔴 Live Auction</h2>
          <div className="backup-card">
            <div className="backup-info">
              <p className="backup-description">
                Set the URL shown in the iframe on the public "Live Auction" page (<code>/live-auction</code>).
                A plain <code>localhost</code> URL only works for visitors on the same computer the
                auction is running on — to show it to other users, expose it with a tunnel (e.g.{' '}
                <code>cloudflared tunnel --url https://localhost:8890</code>) and paste the public
                URL it gives you below.
              </p>
            </div>
            <form onSubmit={handleSaveLiveAuction} style={{ width: '100%' }}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: '#374151' }}>
                  Auction Screen URL
                </label>
                <input
                  type="text"
                  value={liveAuctionUrl}
                  onChange={(e) => setLiveAuctionUrl(e.target.value)}
                  placeholder="https://your-tunnel-url.trycloudflare.com"
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.9rem',
                    border: '1px solid #d1d5db',
                    borderRadius: '8px',
                    fontSize: '0.95rem'
                  }}
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={liveAuctionEnabled}
                  onChange={(e) => setLiveAuctionEnabled(e.target.checked)}
                />
                <span>Show Live Auction page to visitors</span>
              </label>
              <button type="submit" className="btn-export" disabled={savingLiveAuction}>
                {savingLiveAuction ? (
                  <>
                    <span className="spinner"></span>
                    Saving...
                  </>
                ) : (
                  <>
                    <span className="btn-icon">💾</span>
                    Save Live Auction Settings
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Database Backup Section */}
        <div className="settings-section">
          <h2 className="section-title">💾 Database Backup</h2>
          <div className="backup-card">
            <div className="backup-info">
              <p className="backup-description">
                Export the entire database to a JSON file. This creates a complete backup of all players, tournaments, and registrations.
              </p>
            </div>
            <button
              className="btn-export"
              onClick={handleExportDatabase}
              disabled={exporting}
            >
              {exporting ? (
                <>
                  <span className="spinner"></span>
                  Exporting...
                </>
              ) : (
                <>
                  <span className="btn-icon">📥</span>
                  Export Database
                </>
              )}
            </button>
          </div>
        </div>

        {/* Database Restore Section */}
        <div className="settings-section">
          <h2 className="section-title">📤 Database Restore</h2>
          <div className="restore-card">
            <div className="restore-info">
              <p className="restore-description">
                Upload a previously exported backup file to restore your database. An automatic backup will be created before restoring.
              </p>
            </div>

            <div className="file-upload-section">
              <label className="file-upload-label">
                <input
                  type="file"
                  accept=".json"
                  onChange={handleFileUpload}
                  className="file-input"
                  disabled={importing}
                />
                <span className="file-upload-btn">
                  📁 Choose Backup File
                </span>
              </label>

              {backupPreview && (
                <div className="backup-preview">
                  <h3>Backup Preview</h3>
                  <div className="preview-stats">
                    <div className="preview-item">
                      <span className="preview-label">Exported:</span>
                      <span className="preview-value">{backupPreview.exported_at}</span>
                    </div>
                    <div className="preview-item">
                      <span className="preview-label">Players:</span>
                      <span className="preview-value">{backupPreview.players}</span>
                    </div>
                    <div className="preview-item">
                      <span className="preview-label">Tournaments:</span>
                      <span className="preview-value">{backupPreview.tournaments}</span>
                    </div>
                    <div className="preview-item">
                      <span className="preview-label">Registrations:</span>
                      <span className="preview-value">{backupPreview.registrations}</span>
                    </div>
                  </div>

                  <button
                    className="btn-restore"
                    onClick={handleRestoreDatabase}
                    disabled={importing}
                  >
                    {importing ? (
                      <>
                        <span className="spinner"></span>
                        Restoring...
                      </>
                    ) : (
                      <>
                        <span className="btn-icon">♻️</span>
                        Restore Database
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Backup History Section */}
        <div className="settings-section">
          <h2 className="section-title">📋 Backup History</h2>
          {loadingBackups ? (
            <div className="backup-list-loading">
              <LoadingSpinner />
              <p>Loading backups...</p>
            </div>
          ) : backupList.length === 0 ? (
            <div className="no-backups">
              <p>📦 No backups found in Firebase Storage</p>
              <p className="no-backups-hint">Create your first backup using the "Export Database" button above</p>
            </div>
          ) : (
            <div className="backup-list">
              {backupList.map((backup) => (
                <div key={backup.name} className="backup-item">
                  <div className="backup-item-header">
                    <div className="backup-item-icon">💾</div>
                    <div className="backup-item-info">
                      <h3 className="backup-item-name">{backup.name}</h3>
                      <p className="backup-item-date">
                        Created: {new Date(backup.created).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="backup-item-stats">
                    <div className="backup-stat">
                      <span className="backup-stat-icon">👥</span>
                      <span className="backup-stat-value">{backup.totalPlayers}</span>
                      <span className="backup-stat-label">Players</span>
                    </div>
                    <div className="backup-stat">
                      <span className="backup-stat-icon">🏆</span>
                      <span className="backup-stat-value">{backup.totalTournaments}</span>
                      <span className="backup-stat-label">Tournaments</span>
                    </div>
                    <div className="backup-stat">
                      <span className="backup-stat-icon">📝</span>
                      <span className="backup-stat-value">{backup.totalRegistrations}</span>
                      <span className="backup-stat-label">Registrations</span>
                    </div>
                    <div className="backup-stat">
                      <span className="backup-stat-icon">💿</span>
                      <span className="backup-stat-value">{(backup.size / 1024).toFixed(1)}</span>
                      <span className="backup-stat-label">KB</span>
                    </div>
                  </div>
                  <div className="backup-item-actions">
                    <button
                      className="btn-backup-action btn-download-backup"
                      onClick={() => handleDownloadFromServer(backup)}
                      title="Download to your device"
                    >
                      📥 Download
                    </button>
                    <button
                      className="btn-backup-action btn-restore-backup"
                      onClick={() => handleRestoreFromServer(backup)}
                      disabled={importing}
                      title="Restore this backup"
                    >
                      {importing ? '⏳ Restoring...' : '♻️ Restore'}
                    </button>
                    <button
                      className="btn-backup-action btn-delete-backup"
                      onClick={() => handleDeleteBackup(backup)}
                      disabled={deletingBackup === backup.name}
                      title="Delete this backup"
                    >
                      {deletingBackup === backup.name ? '⏳ Deleting...' : '🗑️ Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Warning Notice */}
        <div className="settings-section">
          <div className="warning-notice">
            <div className="warning-icon">⚠️</div>
            <div className="warning-content">
              <h3>Important Notes</h3>
              <ul>
                <li>Backups are automatically saved to the backend server when you export</li>
                <li>All backups are stored in the server's backups folder</li>
                <li>An automatic backup is created before every restore operation</li>
                <li>You can download any backup from the list to your device</li>
                <li>Deleted backups cannot be recovered - use with caution</li>
                <li>Make sure the backend server is running to manage backups</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <Modal
        isOpen={modalState.isOpen}
        onClose={hideModal}
        type={modalState.type}
        title={modalState.title}
        message={modalState.message}
        onConfirm={modalState.onConfirm}
      />
    </div>
  );
};

export default Settings;
