import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, CalendarDays,
  Check, ChevronDown, CircleDollarSign, Clock3, Dumbbell, LayoutDashboard,
  LogOut, Menu, Settings, ShieldCheck, UserRound, Users, Wallet, X,
} from 'lucide-react';
import { useAuth } from './context/AuthContext.jsx';

const adminLinks = [
  ['Overview', '/admin', LayoutDashboard], ['Players', '/admin/players', Users],
  ['Packages & renewals', '/admin/packages', CalendarDays], ['Fee management', '/admin/fees', CircleDollarSign],
  ['Coaches', '/admin/coaches', Dumbbell], ['Batches & sessions', '/admin/sessions', Clock3],
  ['Attendance & leave', '/admin/attendance', Check], ['Payroll', '/admin/payroll', Wallet], ['Reports', '/admin/reports', Activity],
];
const coachLinks = [
  ['My overview', '/coach', LayoutDashboard], ['My schedule', '/coach/schedule', CalendarDays],
  ['My attendance', '/coach/attendance', Check], ['Leave requests', '/coach/leave', Clock3],
  ['My batches & players', '/coach/batches', Users], ['My earnings', '/coach/earnings', Wallet],
  ['Notifications', '/coach/notifications', Bell], ['My profile', '/coach/profile', UserRound],
];

function Brand({ compact = false }) {
  return <div className={`rx-brand ${compact ? 'compact' : ''}`}><span className="rx-brand-mark"><Dumbbell size={19} /></span><span><strong>RX Cricket Academy</strong><small>ACADEMY MANAGEMENT</small></span></div>;
}

function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="auth-loading"><Brand /><span className="loading-ring" /><p>Checking your secure session…</p></div>;
  const home = user?.role === 'ADMIN' ? '/admin' : user?.role === 'COACH' ? '/coach' : '/login';
  return <Routes>
    <Route path="/login" element={user ? <Navigate to={home} replace /> : <LoginPage />} />
    <Route path="/" element={<Navigate to={home} replace />} />
    <Route path="/admin" element={<ProtectedRoute role="ADMIN"><AdminLayout /></ProtectedRoute>}>
      <Route index element={<AdminDashboard />} />
      <Route path="players" element={<AdminSection name="Players" description="Player records and academy assignments." icon={Users} />} />
      <Route path="packages" element={<AdminSection name="Packages & renewals" description="Enrollment terms, expiry dates and follow-up queue." icon={CalendarDays} />} />
      <Route path="fees" element={<AdminSection name="Fee management" description="Collections, outstanding balances and payment history." icon={CircleDollarSign} />} />
      <Route path="coaches" element={<AdminSection name="Coaches" description="Coach profiles, assignments and compensation setup." icon={Dumbbell} />} />
      <Route path="sessions" element={<AdminSection name="Batches & sessions" description="Training groups, schedules and session records." icon={Clock3} />} />
      <Route path="attendance" element={<AdminSection name="Attendance & leave" description="Review coach attendance and leave requests." icon={Check} />} />
      <Route path="payroll" element={<AdminSection name="Payroll" description="Review salary and session-based payroll periods." icon={Wallet} />} />
      <Route path="reports" element={<AdminSection name="Reports" description="Operational and financial reporting for the academy." icon={Activity} />} />
      <Route path="settings" element={<AdminSection name="Settings" description="Configure academy policies and account settings." icon={Settings} />} />
    </Route>
    <Route path="/coach" element={<ProtectedRoute role="COACH"><CoachLayout /></ProtectedRoute>}>
      <Route index element={<CoachDashboard />} />
      <Route path="schedule" element={<CoachSection name="My schedule" description="Review your upcoming sessions and assigned training times." icon={CalendarDays} />} />
      <Route path="attendance" element={<CoachSection name="My attendance" description="Your check-in history and attendance records." icon={Check} />} />
      <Route path="leave" element={<CoachSection name="Leave requests" description="Request leave and follow decisions from the academy admin." icon={Clock3} />} />
      <Route path="batches" element={<CoachSection name="My batches & players" description="Players and groups assigned to your coaching schedule." icon={Users} />} />
      <Route path="earnings" element={<CoachSection name="My earnings" description="Your approved payroll statements and payment history." icon={Wallet} />} />
      <Route path="notifications" element={<CoachSection name="Notifications" description="Schedule changes, leave decisions, and payroll updates for your account." icon={Bell} />} />
      <Route path="profile" element={<CoachSection name="My profile" description="Update permitted profile details and change your password." icon={UserRound} />} />
    </Route>
    <Route path="*" element={<Navigate to={home} replace />} />
  </Routes>;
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
      setError(status === 401 ? 'The email or password you entered is incorrect.' : status === 429 ? 'Too many attempts. Please wait 15 minutes and try again.' : 'We could not reach the sign-in service. Check that the academy server is running.');
    } finally {
      setSubmitting(false);
    }
  }

  return <main className="login-screen"><section className="login-art"><Brand /><div className="login-art-content"><span className="login-kicker"><span /> RX CRICKET ACADEMY</span><h1>Better training.<br /><em>Stronger teams.</em></h1><p>One place for the people who make every practice count.</p><div className="pitch-lines"><span /><span /><span /><i /><b /></div><div className="login-art-foot"><span><ShieldCheck size={15} /> Secure staff access</span><span>ADMIN &amp; COACH PORTAL</span></div></div></section><section className="login-side"><div className="login-mobile-brand"><Brand /></div><div className="login-form-wrap"><div className="login-heading"><span className="login-overline">WELCOME BACK</span><h2>Sign in to your workspace</h2><p>Use the staff account provided by your academy administrator.</p></div><form onSubmit={handleSubmit} className="login-form" noValidate><label htmlFor="email">Work email</label><input id="email" type="email" autoComplete="username" placeholder="you@rxcricketacademy.com" value={email} onChange={(event) => setEmail(event.target.value)} required /><div className="password-label"><label htmlFor="password">Password</label><button type="button" onClick={() => setError('If you need a password reset, contact your academy administrator.')}>Need help?</button></div><div className="password-field"><input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} required /><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div>{error && <div className="login-error" role="alert">{error}</div>}<button className="login-submit" disabled={submitting || !email || !password}>{submitting ? <><span className="button-spinner" /> Signing in…</> : <>Sign in securely <ArrowRight size={16} /></>}</button></form>{authMode === 'local' ? <div className="login-help local-auth-help"><ShieldCheck size={16} /><span><strong>Local demo mode</strong> (no database yet)<br />Admin: admin@rxcricket.local / AdminDemo123!<br />Coach: coach@rxcricket.local / CoachDemo123!</span></div> : <div className="login-help"><ShieldCheck size={16} /><span>Your account role determines the workspace you can access.<br />Contact an administrator if you need an account.</span></div>}</div><div className="login-copyright">© 2026 RX Cricket Academy <span>·</span> Staff access only</div></section></main>;
}

function Sidebar({ role }) {
  const links = role === 'ADMIN' ? adminLinks : coachLinks;
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const display = user?.displayName ?? user?.email?.split('@')[0]?.replace(/[._-]/g, ' ') ?? (role === 'ADMIN' ? 'Administrator' : 'Coach');
  async function handleLogout() { await logout(); navigate('/login', { replace: true }); }
  return <>
    {mobileOpen && <button type="button" className="portal-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
    <aside className={`portal-sidebar ${role === 'COACH' ? 'coach-sidebar' : 'admin-sidebar'} ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="portal-brand-row"><Brand compact /><button type="button" className="mobile-close" aria-label="Close menu" onClick={() => setMobileOpen(false)}><X size={19} /></button></div>
      <div className="portal-academy"><span className="academy-emblem">RX</span><div><strong>RX Cricket Academy</strong><small>{role === 'ADMIN' ? 'Administration' : 'Coach workspace'}</small></div><ChevronDown size={15} /></div>
      <div className="portal-nav-label">{role === 'ADMIN' ? 'ACADEMY' : 'MY WORKSPACE'}</div>
      <nav className="portal-nav">{links.map(([label, path, Icon]) => <NavLink key={path} to={path} end={path === '/admin' || path === '/coach'} onClick={() => setMobileOpen(false)} className={({ isActive }) => `portal-nav-link ${isActive ? 'selected' : ''}`}><Icon size={17} strokeWidth={1.8} /><span>{label}</span>{label === 'Packages & renewals' && role === 'ADMIN' && <i>8</i>}</NavLink>)}</nav>
      {role === 'ADMIN' && <><div className="portal-nav-label settings-label">PREFERENCES</div><NavLink to="/admin/settings" onClick={() => setMobileOpen(false)} className={({ isActive }) => `portal-nav-link ${isActive ? 'selected' : ''}`}><Settings size={17} strokeWidth={1.8} /><span>Settings</span></NavLink></>}
      {role === 'COACH' && <div className="coach-sidebar-note"><div className="availability-led" /><span><strong>Ready for practice?</strong><small>Your next session is at 4:30 PM</small></span></div>}
      <div className="sidebar-account"><div className="account-avatar">{display.slice(0, 1).toUpperCase()}</div><div className="account-name"><strong>{display}</strong><small>{role === 'ADMIN' ? 'Academy admin' : 'Coach'}</small></div><button type="button" onClick={handleLogout} title="Sign out" aria-label="Sign out"><LogOut size={16} /></button></div>
    </aside>
    <button type="button" className={`portal-mobile-menu ${role.toLowerCase()}`} onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
  </>;
}

function PortalHeader({ role, title }) {
  const { user } = useAuth();
  const location = useLocation();
  const display = user?.displayName ?? user?.email?.split('@')[0]?.replace(/[._-]/g, ' ') ?? (role === 'ADMIN' ? 'Admin' : 'Coach');
  return <header className={`portal-header ${role.toLowerCase()}-header`}><div className="portal-breadcrumb"><span>{role === 'ADMIN' ? 'Academy' : 'My workspace'}</span><span>/</span><strong>{title || (role === 'ADMIN' ? 'Overview' : 'My overview')}</strong></div><div className="header-tools"><span className="header-role"><span />{role === 'ADMIN' ? 'Administrator' : 'Coach'}</span><button type="button" className="header-bell" aria-label="Notifications"><Bell size={18} /><i /></button><span className="header-divider" /><span className="header-user">{display}</span></div></header>;
}

function AdminLayout() {
  const location = useLocation();
  const title = adminLinks.find(([, path]) => path === location.pathname)?.[0] ?? (location.pathname.endsWith('settings') ? 'Settings' : 'Overview');
  return <div className="portal-frame admin-frame"><Sidebar role="ADMIN" /><section className="portal-main"><PortalHeader role="ADMIN" title={title} /><Outlet /></section></div>;
}

function CoachLayout() {
  const location = useLocation();
  const title = coachLinks.find(([, path]) => path === location.pathname)?.[0] ?? 'My overview';
  return <div className="portal-frame coach-frame"><Sidebar role="COACH" /><section className="portal-main"><PortalHeader role="COACH" title={title} /><Outlet /></section></div>;
}

const adminMetrics = [
  { label: 'Active players', value: '128', meta: '+12 this month', icon: Users, tone: 'green', trend: 'up' },
  { label: 'Renewals due', value: '08', meta: 'Next 7 days', icon: CalendarDays, tone: 'gold', trend: 'flat' },
  { label: 'Fees outstanding', value: '₹42,500', meta: '14 players', icon: CircleDollarSign, tone: 'rose', trend: 'down' },
  { label: 'Collected this month', value: '₹1,84,000', meta: '+8.2% from last month', icon: Wallet, tone: 'blue', trend: 'up' },
];
const schedule = [
  { time: '06:30', meridiem: 'AM', title: 'U-14 Cricket · Batting basics', field: 'Ground 1', coach: 'Arjun Mehta', state: 'Completed', style: 'done' },
  { time: '08:00', meridiem: 'AM', title: 'U-16 Cricket · Fielding drills', field: 'Ground 2', coach: 'Karan Singh', state: 'In progress', style: 'live' },
  { time: '04:30', meridiem: 'PM', title: 'Advanced · Match practice', field: 'Ground 1', coach: 'Arjun Mehta', state: 'Upcoming', style: 'next' },
];

function AdminDashboard() {
  const [period, setPeriod] = useState('This month');
  const [notice, setNotice] = useState('');
  const today = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).toUpperCase();
  return <main className="admin-content"><div className="portal-welcome"><div><span className="page-eyebrow">{today}</span><h1>Good morning, Admin <span>✳</span></h1><p>Here’s what’s happening at RX Cricket Academy today.</p></div><div className="welcome-actions"><select value={period} onChange={(e) => setPeriod(e.target.value)}><option>This month</option><option>This week</option><option>This year</option></select><button className="admin-action" onClick={() => setNotice('Player records will be available once the database is connected.')}>＋ Add player</button></div></div><div className="preview-alert"><span className="preview-light" /><span><strong>Preview data</strong> · Summary values are examples until the database is connected.</span></div><section className="admin-metrics">{adminMetrics.map(({ label, value, meta, icon: Icon, tone, trend }) => <article className="admin-metric" key={label}><div className="admin-metric-head"><span className={`admin-metric-icon ${tone}`}><Icon size={17} /></span><button aria-label={`Options for ${label}`}><span>···</span></button></div><span className="admin-metric-label">{label}</span><strong className="admin-metric-value">{value}</strong><span className={`admin-metric-meta ${trend}`}>{trend === 'down' ? <ArrowDownRight size={13} /> : trend === 'up' ? <ArrowUpRight size={13} /> : <Clock3 size={12} />}{meta}</span></article>)}</section><div className="admin-dashboard-grid"><section className="admin-panel schedule-panel"><div className="panel-title-row"><div><h2>Today’s training schedule</h2><p>Sessions across all grounds</p></div><Link to="/admin/sessions">Full schedule <ArrowRight size={14} /></Link></div><div className="admin-schedule-list">{schedule.map((item) => <article className="admin-schedule-item" key={item.time}><div className="schedule-clock"><strong>{item.time}</strong><small>{item.meridiem}</small></div><span className={`schedule-line ${item.style}`} /><div className="schedule-copy"><strong>{item.title}</strong><span>{item.field} <i>·</i> Coach: {item.coach}</span></div><span className={`session-tag ${item.style}`}>{item.state}</span></article>)}</div><Link className="schedule-mobile-link" to="/admin/sessions">View all sessions <ArrowRight size={14} /></Link></section><section className="admin-panel renewal-panel"><div className="panel-title-row"><div><h2>Renewal follow-ups</h2><p>Players expiring soon</p></div><Link to="/admin/packages" aria-label="View renewals"><ArrowRight size={15} /></Link></div><div className="renewal-admin-list">{[
      ['AS', 'Aarav Sharma', 'U-14 · Expires today', '₹4,500', 'sand'], ['MP', 'Mira Patel', 'U-16 · Expires tomorrow', '₹6,000', 'lilac'], ['DV', 'Dev Malhotra', 'Advanced · Oct 23', '₹8,000', 'mint'],
    ].map(([initials, name, detail, amount, color]) => <div className="renewal-admin-row" key={name}><span className={`renewal-initial ${color}`}>{initials}</span><span className="renewal-admin-copy"><strong>{name}</strong><small>{detail}</small></span><span className="renewal-amount">{amount}</span><button onClick={() => setNotice(`Follow-up for ${name} will be recorded when renewals are connected.`)} aria-label={`Follow up with ${name}`}>Follow up</button></div>)}</div><div className="renewal-panel-foot"><span><b>8</b> expiring in the next 7 days</span><Link to="/admin/packages">Open renewals <ArrowRight size={13} /></Link></div></section></div><section className="admin-panel activity-admin"><div className="panel-title-row"><div><h2>Academy activity</h2><p>Latest operations updates</p></div><Link to="/admin/reports">Activity log <ArrowRight size={14} /></Link></div><div className="activity-admin-grid"><div><span className="activity-dot fee-dot" /><span><strong>Fee payment recorded</strong><small>₹4,500 from Aarav Sharma · 9:42 AM</small></span></div><div><span className="activity-dot new-dot" /><span><strong>New player enrolled</strong><small>Ishaan Verma joined U-14 · Yesterday</small></span></div><div><span className="activity-dot session-dot" /><span><strong>Session rescheduled</strong><small>U-16 fielding drills · Yesterday</small></span></div></div></section>{notice && <div className="portal-toast" role="status">{notice}<button onClick={() => setNotice('')}><X size={15} /></button></div>}</main>;
}

function CoachDashboard() {
  const [checkedIn, setCheckedIn] = useState(false);
  const [notice, setNotice] = useState('');
  const now = new Date();
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now);
  const shortDate = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(now);
  const today = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(now).toUpperCase();
  return <main className="coach-content"><div className="coach-greeting"><div><span className="page-eyebrow">{today}</span><h1>Ready for the day, Coach.</h1><p>Your coaching plan and player groups, all in one place.</p></div><div className="coach-day-badge"><CalendarDays size={16} /><span>{weekday} <strong>{shortDate}</strong></span></div></div><div className="preview-alert"><span className="preview-light" /><span><strong>Preview data</strong> · Coach schedule and summary figures are examples, not live records.</span></div><div className="coach-hero"><div className="hero-copy"><span className="hero-kicker"><span /> NEXT SESSION · 04:30 PM</span><h2>Advanced match practice</h2><p>Ground 1 <span>·</span> 16 players <span>·</span> 90 minutes</p><button onClick={() => setNotice('Session details will be available when the academy schedule is connected.')}>View session details <ArrowRight size={15} /></button></div><div className="hero-stumps"><span /><span /><span /><i /></div></div><section className="coach-stat-grid"><article><span className="coach-stat-icon players"><Users size={18} /></span><span><small>My players</small><strong>42</strong><em>Across 3 batches</em></span></article><article><span className="coach-stat-icon sessions"><CalendarDays size={18} /></span><span><small>Sessions this week</small><strong>18</strong><em>4 on today’s schedule</em></span></article><article><span className="coach-stat-icon presence"><Check size={18} /></span><span><small>Attendance this month</small><strong>96%</strong><em>Personal attendance</em></span></article></section><div className="coach-grid"><section className="coach-panel week-schedule"><div className="coach-panel-head"><div><h2>Today’s schedule</h2><p>Your assigned coaching sessions</p></div><Link to="/coach/schedule">Full schedule <ArrowRight size={14} /></Link></div>{[
      ['06:30 AM', 'U-14 · Batting basics', 'Ground 1', 'Completed', 'done'], ['08:00 AM', 'U-16 · Fielding drills', 'Ground 2', 'Completed', 'done'], ['04:30 PM', 'Advanced · Match practice', 'Ground 1', 'Upcoming', 'next'],
    ].map(([time, title, field, status, style]) => <div className="coach-session-row" key={time}><span className="coach-session-time">{time}</span><span className={`coach-session-rail ${style}`} /><div><strong>{title}</strong><small>{field}</small></div><span className={`coach-session-status ${style}`}>{status}</span></div>)}</section><section className="coach-panel attendance-panel"><div className="coach-panel-head"><div><h2>Attendance</h2><p>Your academy check-in</p></div><span className="attendance-state"><i />{checkedIn ? 'Checked in' : 'Not checked in'}</span></div><div className="attendance-clock">{checkedIn ? '08:03' : '— — : — —'}<small>{checkedIn ? 'AM · Today' : 'Check in when you arrive'}</small></div><button className={`attendance-button ${checkedIn ? 'checked' : ''}`} onClick={() => { setCheckedIn(!checkedIn); setNotice(checkedIn ? 'Demo check-in cleared.' : 'Demo check-in recorded for preview.'); }}>{checkedIn ? <><Check size={15} /> Checked in · Undo preview</> : <>Check in for today <ArrowRight size={15} /></>}</button><small className="attendance-note">Preview action only. Attendance records are not saved yet.</small></section></div><div className="coach-bottom-row"><section className="coach-batch-card"><div className="batch-emblem">U14</div><div><span className="batch-label">YOUR BATCH</span><strong>Under 14 · Cricket</strong><small>18 players <i>·</i> Mon, Wed, Fri</small></div><Link to="/coach/batches" aria-label="Open Under 14 batch"><ArrowRight size={16} /></Link></section><section className="coach-batch-card"><div className="batch-emblem advanced">ADV</div><div><span className="batch-label">YOUR BATCH</span><strong>Advanced · Cricket</strong><small>16 players <i>·</i> Mon, Tue, Thu</small></div><Link to="/coach/batches" aria-label="Open Advanced batch"><ArrowRight size={16} /></Link></section></div>{notice && <div className="portal-toast" role="status">{notice}<button onClick={() => setNotice('')}><X size={15} /></button></div>}</main>;
}

function AdminSection({ name, description, icon: Icon }) {
  return <main className="section-content"><div className="section-heading"><span className="section-icon"><Icon size={22} /></span><div><span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span><h1>{name}</h1><p>{description}</p></div></div><div className="coming-card"><span className="coming-badge">SETUP IN PROGRESS</span><h2>{name} workspace</h2><p>Authentication and role-specific navigation are connected. This module will display live academy records after database setup and the next implementation stage.</p><div className="coming-foot"><ShieldCheck size={16} /><span>Only authorized Admin accounts can access this area.</span></div></div></main>;
}

function CoachSection({ name, description, icon: Icon }) {
  return <main className="section-content coach-section-content"><div className="section-heading"><span className="section-icon"><Icon size={22} /></span><div><span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span><h1>{name}</h1><p>{description}</p></div></div><div className="coming-card"><span className="coming-badge coach-badge">YOUR PRIVATE WORKSPACE</span><h2>{name}</h2><p>This view is scoped to the signed-in Coach. The live schedule and records will load after database setup and module implementation.</p><div className="coming-foot"><ShieldCheck size={16} /><span>Your role cannot access Admin-only academy data.</span></div></div></main>;
}

export default App;
