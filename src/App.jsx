import { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Navigation from './components/Navigation';
// Public pages load eagerly — they must stay small and fast on mobile.
import Home from './pages/Home';
import AboutUs from './pages/AboutUs';
import CalendarPage from './pages/CalendarPage';
const LiveAuction = lazy(() => import('./pages/LiveAuction'));
// Everything else (admin/auth-gated pages, the camera-heavy tournament register
// flow) is code-split so visiting "/" never has to parse/compile/execute their
// JS — that main-thread work was the cause of scroll stutter on mobile.
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const RegisterPlayer = lazy(() => import('./pages/RegisterPlayer'));
const EditPlayer = lazy(() => import('./pages/EditPlayer'));
const Players = lazy(() => import('./pages/Players'));
const PublicRegister = lazy(() => import('./pages/PublicRegister'));
const PublicKabaddiRegister = lazy(() => import('./pages/PublicKabaddiRegister'));
const AddTournament = lazy(() => import('./pages/AddTournament'));
const EditTournament = lazy(() => import('./pages/EditTournament'));
const Tournaments = lazy(() => import('./pages/Tournaments'));
const TournamentRegister = lazy(() => import('./pages/TournamentRegister'));
const TournamentDetails = lazy(() => import('./pages/TournamentDetails'));
const TournamentRegistrations = lazy(() => import('./pages/TournamentRegistrations'));
const CleanupDuplicates = lazy(() => import('./pages/CleanupDuplicates'));
const MigratePhotos = lazy(() => import('./pages/MigratePhotos'));
const Settings = lazy(() => import('./pages/Settings'));
const UserManagement = lazy(() => import('./pages/UserManagement'));
const BannedPlayers = lazy(() => import('./pages/BannedPlayers'));
const KabaddiPlayers = lazy(() => import('./pages/KabaddiPlayers'));
const RegisterKabaddiPlayer = lazy(() => import('./pages/RegisterKabaddiPlayer'));
const EditKabaddiPlayer = lazy(() => import('./pages/EditKabaddiPlayer'));
import { ROLES } from './utils/userManagement';
import './App.css';

// Layout component that conditionally shows navigation
function Layout({ children }) {
  const location = useLocation();

  // Don't show navigation on the public home page, login page, and tournament registration page
  const isHomePage = location.pathname === '/';
  const isAboutPage = location.pathname === '/about';
  const isCalendarPage = location.pathname === '/calendar';
  const isLiveAuctionPage = location.pathname === '/live-auction';
  const isLoginPage = location.pathname === '/admin-login';
  const isPublicRegisterPage = location.pathname === '/register' || location.pathname === '/public-kabaddi-register';
  const isTournamentRegisterPage = location.pathname.startsWith('/tournament-register/');
  const isTournamentDetailsPage = location.pathname.startsWith('/tournament/');
  const showNavigation =
    !isHomePage && !isAboutPage && !isCalendarPage && !isLiveAuctionPage && !isLoginPage && !isPublicRegisterPage && !isTournamentRegisterPage && !isTournamentDetailsPage;

  return (
    <>
      {showNavigation && <Navigation />}
      {children}
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <Layout>
          <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<AboutUs />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/live-auction" element={<LiveAuction />} />
            <Route path="/admin-login" element={<Login />} />
            <Route path="/register" element={<PublicRegister />} />
            <Route path="/public-kabaddi-register" element={<PublicKabaddiRegister />} />
            <Route path="/tournament/:id" element={<TournamentDetails />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/register-player"
              element={
                <ProtectedRoute>
                  <RegisterPlayer />
                </ProtectedRoute>
              }
            />
            <Route
              path="/players"
              element={
                <ProtectedRoute>
                  <Players />
                </ProtectedRoute>
              }
            />
            <Route
              path="/edit-player/:id"
              element={
                <ProtectedRoute>
                  <EditPlayer />
                </ProtectedRoute>
              }
            />
            <Route
              path="/kabaddi-players"
              element={
                <ProtectedRoute>
                  <KabaddiPlayers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/add-kabaddi-player"
              element={
                <ProtectedRoute>
                  <RegisterKabaddiPlayer />
                </ProtectedRoute>
              }
            />
            <Route
              path="/edit-kabaddi-player/:id"
              element={
                <ProtectedRoute>
                  <EditKabaddiPlayer />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tournaments"
              element={
                <ProtectedRoute>
                  <Tournaments />
                </ProtectedRoute>
              }
            />
            <Route
              path="/add-tournament"
              element={
                <ProtectedRoute>
                  <AddTournament />
                </ProtectedRoute>
              }
            />
            <Route
              path="/edit-tournament/:id"
              element={
                <ProtectedRoute>
                  <EditTournament />
                </ProtectedRoute>
              }
            />
            <Route path="/tournament-register/:id" element={<TournamentRegister />} />
            <Route
              path="/tournament-registrations/:id"
              element={
                <ProtectedRoute>
                  <TournamentRegistrations />
                </ProtectedRoute>
              }
            />
            <Route
              path="/cleanup-duplicates"
              element={
                <ProtectedRoute>
                  <CleanupDuplicates />
                </ProtectedRoute>
              }
            />
            <Route
              path="/migrate-photos"
              element={
                <ProtectedRoute>
                  <MigratePhotos />
                </ProtectedRoute>
              }
            />
            <Route
              path="/banned-players"
              element={
                <ProtectedRoute>
                  <BannedPlayers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/users"
              element={
                <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                  <UserManagement />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </Layout>
      </Router>
    </AuthProvider>
  );
}

export default App;
