import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowRight, Bell, CalendarDays,
  Check, ChevronDown, ChevronUp, CircleDollarSign, Clock3, Dumbbell, LayoutDashboard,
  LogOut, Menu, ShieldCheck, UserRound, Users, Wallet, X,
} from 'lucide-react';
import { useAuth } from './context/AuthContext.jsx';
import { resolveAssetUrl } from './services/api.js';
import CoachLeavePage from './pages/CoachLeavePage.jsx';
import AdminAttendanceLeavePage from './pages/AdminAttendanceLeavePage.jsx';
import AdminPayrollPage from './pages/AdminPayrollPage.jsx';
import CoachEarningsPage from './pages/CoachEarningsPage.jsx';
import AdminPlayersPage from './pages/AdminPlayersPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import AdminPackagesPage from './pages/AdminPackagesPage.jsx';
import CoachBatchesPage from './pages/CoachBatchesPage.jsx';
import CoachProfilePage from './pages/CoachProfilePage.jsx';
import AdminSessionsPage from './pages/AdminSessionsPage.jsx';
import AdminReportsPage from './pages/AdminReportsPage.jsx';
import CoachOverviewPage from './pages/CoachOverviewPage.jsx';
import CoachSchedulePage from './pages/CoachSchedulePage.jsx';
import CoachAttendancePage from './pages/CoachAttendancePage.jsx';
import NotificationsCenter from './components/NotificationsCenter.jsx';
import CoachesDashboard from './components/CoachesDashboard.jsx';
import AdminOverview from './components/AdminOverview.jsx';
import AdminSessions from './components/AdminSessions.jsx';
import AdminAttendance from './components/AdminAttendance.jsx';
import AdminFees from './components/AdminFees.jsx';
import AdminActivityLog from './components/AdminActivityLog.jsx';
import ProfilePage from './components/ProfilePage.jsx';

import CoachOverview from './components/CoachOverview.jsx';
import CoachSchedule from './components/CoachSchedule.jsx';
import CoachAttendance from './components/CoachAttendance.jsx';
import CoachProfile from './components/CoachProfile.jsx';
import CoachNotifications from './components/CoachNotifications.jsx';

const adminLinks = [
  ['Overview', '/admin', LayoutDashboard],
  ['Packages & renewals', '/admin/packages', CalendarDays],
  ['Fee management', '/admin/fees', CircleDollarSign],
  ['Coaches', '/admin/coaches', Dumbbell],
  ['Batches & sessions', '/admin/sessions', Clock3],
  ['Attendance & leave', '/admin/attendance', Check],
  ['Payroll', '/admin/payroll', Wallet],
  ['Reports', '/admin/reports', Activity],
  ['Players', '/admin/players', Users],
];

const coachLinks = [
  ['My overview', '/coach', LayoutDashboard],
  ['My schedule', '/coach/schedule', CalendarDays],
  ['My attendance', '/coach/attendance', Check],
  ['Leave requests', '/coach/leave', Clock3],
  ['My batches & players', '/coach/batches', Users],
  ['My earnings', '/coach/earnings', Wallet],
  ['Notifications', '/coach/notifications', Bell],
  ['My profile', '/coach/profile', UserRound],
];

function Brand({ compact = false }) {
  return (
    <div className={`rx-brand ${compact ? 'compact' : ''}`}>
      <span className="rx-brand-mark"><Dumbbell size={19} /></span>
      <span><strong>RX Cricket Academy</strong><small>ACADEMY MANAGEMENT</small></span>
    </div>
  );
}

function App() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="auth-loading">
        <Brand />
        <span className="loading-ring" />
        <p>Checking your secure session…</p>
      </div>
    );
  }

  const home = user?.role === 'ADMIN' ? '/admin' : user?.role === 'COACH' ? '/coach' : '/login';

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={home} replace /> : <LoginPage />} />
      <Route path="/" element={<Navigate to={home} replace />} />

      {/* Admin Protected Routes */}
      <Route path="/admin" element={<ProtectedRoute role="ADMIN"><AdminLayout /></ProtectedRoute>}>
        <Route index element={<AdminOverview />} />
        <Route path="packages" element={<AdminPackagesPage />} />
        <Route path="fees" element={<AdminFees />} />
        <Route path="coaches" element={<CoachesDashboard />} />
        <Route path="sessions" element={<AdminSessionsPage />} />
        <Route path="attendance" element={<AdminAttendanceLeavePage />} />
        <Route path="payroll" element={<AdminPayrollPage />} />
        <Route path="reports" element={<AdminReportsPage />} />
        {/* Players navigation item preserved at absolute bottom of admin bar */}
        <Route path="players" element={<AdminPlayersPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="settings" element={<Navigate to="/admin" replace />} />
      </Route>

      {/* Coach Protected Routes */}
      <Route path="/coach" element={<ProtectedRoute role="COACH"><CoachLayout /></ProtectedRoute>}>
        <Route index element={<CoachOverviewPage />} />
        <Route path="schedule" element={<CoachSchedulePage />} />
        <Route path="attendance" element={<CoachAttendancePage />} />
        <Route path="leave" element={<CoachLeavePage />} />
        <Route path="batches" element={<CoachBatchesPage />} />
        <Route path="earnings" element={<CoachEarningsPage />} />
        <Route path="notifications" element={<CoachNotifications />} />
        <Route path="profile" element={<CoachProfilePage />} />
      </Route>

      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  );
}

function ProtectedRoute({ role, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/coach'} replace />;
  return children;
}

function LoginPage() {
  const { login, authMode } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const signedInUser = await login(email.trim(), password);
      navigate(signedInUser.role === 'ADMIN' ? '/admin' : '/coach', { replace: true });
    } catch (requestError) {
      const status = requestError.response?.status;
      setError(
        status === 401
          ? 'The email or password you entered is incorrect.'
          : status === 429
          ? 'Too many attempts. Please wait 15 minutes and try again.'
          : 'We could not reach the sign-in service. Check that the academy server is running.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-art">
        <Brand />
        <div className="login-art-content">
          <span className="login-kicker"><span /> RX CRICKET ACADEMY</span>
          <h1>Better training.<br /><em>Stronger teams.</em></h1>
          <p>One place for the people who make every practice count.</p>
          <div className="pitch-lines"><span /><span /><span /><i /><b /></div>
          <div className="login-art-foot">
            <span><ShieldCheck size={15} /> Secure staff access</span>
            <span>ADMIN &amp; COACH PORTAL</span>
          </div>
        </div>
      </section>
      <section className="login-side">
        <div className="login-mobile-brand"><Brand /></div>
        <div className="login-form-wrap">
          <div className="login-heading">
            <span className="login-overline">WELCOME BACK</span>
            <h2>Sign in to your workspace</h2>
            <p>Use the staff account provided by your academy administrator.</p>
          </div>
          <form onSubmit={handleSubmit} className="login-form" noValidate>
            <label htmlFor="email">Work email</label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="you@rxcricketacademy.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <div className="password-label">
              <label htmlFor="password">Password</label>
              <button type="button" onClick={() => setError('If you need a password reset, contact your academy administrator.')}>
                Need help?
              </button>
            </div>
            <div className="password-field">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {error && <div className="login-error" role="alert">{error}</div>}
            <button className="login-submit" disabled={submitting || !email || !password}>
              {submitting ? <><span className="button-spinner" /> Signing in…</> : <>Sign in securely <ArrowRight size={16} /></>}
            </button>
          </form>
          <div className="login-help">
            <ShieldCheck size={16} />
            <span>
              {authMode === 'local'
                ? 'Local demo mode is active. Use your assigned staff email and password.'
                : 'Your account role determines the workspace you can access. Contact your academy administrator if you need access.'}
            </span>
          </div>
        </div>
        <div className="login-copyright">© 2026 RX Cricket Academy <span>·</span> Staff access only</div>
      </section>
    </main>
  );
}

function getInitials(name) {
  if (!name) return 'U';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

function Sidebar({ role }) {
  const links = role === 'ADMIN' ? adminLinks : coachLinks;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const accountTriggerRef = useRef(null);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const display = user?.displayName ?? user?.email?.split('@')[0]?.replace(/[._-]/g, ' ') ?? (role === 'ADMIN' ? 'Administrator' : 'Coach');
  const profilePath = role === 'ADMIN' ? '/admin/profile' : '/coach/profile';
  const isProfileRoute = location.pathname === profilePath;

  useEffect(() => {
    setAccountMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return undefined;

    function handleClickOutside(event) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target)) {
        setAccountMenuOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
        accountTriggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  function handleOpenProfile() {
    setAccountMenuOpen(false);
    setMobileOpen(false);
    navigate(profilePath);
  }

  async function handleLogout() {
    setAccountMenuOpen(false);
    setMobileOpen(false);
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <>
      {mobileOpen && <button type="button" className="portal-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
      <aside className={`portal-sidebar ${role === 'COACH' ? 'coach-sidebar' : 'admin-sidebar'} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="portal-brand-row">
          <Brand compact />
          <button type="button" className="mobile-close" aria-label="Close menu" onClick={() => setMobileOpen(false)}>
            <X size={19} />
          </button>
        </div>
        <div className="portal-academy">
          <span className="academy-emblem">RX</span>
          <div>
            <strong>RX Cricket Academy</strong>
            <small>{role === 'ADMIN' ? 'Administration' : 'Coach workspace'}</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <div className="portal-nav-scroll">
          <div className="portal-nav-label">{role === 'ADMIN' ? 'ACADEMY' : 'MY WORKSPACE'}</div>
          <nav className="portal-nav">
            {links.map(([label, path, Icon]) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/admin' || path === '/coach'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `portal-nav-link ${isActive ? 'selected' : ''}`}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{label}</span>
                {label === 'Packages & renewals' && role === 'ADMIN' && <i>8</i>}
              </NavLink>
            ))}
          </nav>
          {role === 'COACH' && (
            <div className="coach-sidebar-note">
              <div className="availability-led" />
              <span>
                <strong>Ready for practice?</strong>
                <small>Status: {user?.status || 'Free'}</small>
              </span>
            </div>
          )}
        </div>
        <div className="sidebar-account-wrap" ref={accountMenuRef}>
          {accountMenuOpen && (
            <div
              className="sidebar-profile-dropdown"
              role="menu"
              aria-label="Account options"
            >
              <button
                type="button"
                role="menuitem"
                className={`sidebar-dropdown-item ${isProfileRoute ? 'active' : ''}`}
                onClick={handleOpenProfile}
              >
                <UserRound size={16} />
                <span>Profile</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="sidebar-dropdown-item danger"
                onClick={handleLogout}
              >
                <LogOut size={16} />
                <span>Log out</span>
              </button>
            </div>
          )}
          <button
            ref={accountTriggerRef}
            type="button"
            className={`sidebar-account-trigger ${accountMenuOpen ? 'open' : ''}`}
            onClick={() => setAccountMenuOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={accountMenuOpen}
            aria-label="Account menu"
          >
            <div className="account-avatar" style={{ overflow: 'hidden' }}>
              {user?.avatarUrl ? (
                <img
                  src={resolveAssetUrl(user.avatarUrl)}
                  alt={display}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                getInitials(display)
              )}
            </div>
            <div className="account-name">
              <strong>{display}</strong>
              <small>{role === 'ADMIN' ? 'Admin' : 'Coach'}</small>
            </div>
            <ChevronUp size={16} className="account-chevron" aria-hidden="true" />
          </button>
        </div>
      </aside>
      <button
        type="button"
        className={`portal-mobile-menu ${role.toLowerCase()}`}
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation"
      >
        <Menu size={20} />
      </button>
    </>
  );
}

function PortalHeader({ role, title }) {
  const { user } = useAuth();
  const display = user?.displayName ?? user?.email?.split('@')[0]?.replace(/[._-]/g, ' ') ?? (role === 'ADMIN' ? 'Admin' : 'Coach');

  return (
    <header className={`portal-header ${role.toLowerCase()}-header`}>
      <div className="portal-breadcrumb">
        <span>{role === 'ADMIN' ? 'Academy' : 'My workspace'}</span>
        <span>/</span>
        <strong>{title || (role === 'ADMIN' ? 'Overview' : 'My overview')}</strong>
      </div>
      <div className="header-tools">
        <span className="header-role">
          <span />
          {role === 'ADMIN' ? 'Administrator' : 'Coach'}
        </span>
        <NotificationsCenter />
        <span className="header-divider" />
        <span className="header-user">{display}</span>
      </div>
    </header>
  );
}

function AdminLayout() {
  const location = useLocation();
  const title = adminLinks.find(([, path]) => path === location.pathname)?.[0]
    ?? (location.pathname.endsWith('/profile') ? 'Profile' : 'Overview');
  return (
    <div className="portal-frame admin-frame">
      <Sidebar role="ADMIN" />
      <section className="portal-main">
        <PortalHeader role="ADMIN" title={title} />
        <Outlet />
      </section>
    </div>
  );
}

function CoachLayout() {
  const location = useLocation();
  const title = coachLinks.find(([, path]) => path === location.pathname)?.[0] ?? 'My overview';
  return (
    <div className="portal-frame coach-frame">
      <Sidebar role="COACH" />
      <section className="portal-main">
        <PortalHeader role="COACH" title={title} />
        <Outlet />
      </section>
    </div>
  );
}

function AdminSection({ name, description, icon: Icon }) {
  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><Icon size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>{name}</h1>
          <p>{description}</p>
        </div>
      </div>
      <div className="coming-card">
        <span className="coming-badge">ACADEMY RECORDS</span>
        <h2>{name} workspace</h2>
        <p>This module provides academy management controls for {name.toLowerCase()}. All administrative data is secured with role-based permissions.</p>
        <div className="coming-foot">
          <ShieldCheck size={16} />
          <span>Only authorized Admin accounts can access this area.</span>
        </div>
      </div>
    </main>
  );
}

function CoachSection({ name, description, icon: Icon }) {
  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><Icon size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>{name}</h1>
          <p>{description}</p>
        </div>
      </div>
      <div className="coming-card">
        <span className="coming-badge coach-badge">YOUR PRIVATE WORKSPACE</span>
        <h2>{name}</h2>
        <p>This view is scoped to your signed-in coaching staff account. Review your assignments and records.</p>
        <div className="coming-foot">
          <ShieldCheck size={16} />
          <span>Your role cannot access Admin-only academy data.</span>
        </div>
      </div>
    </main>
  );
}

export default App;
