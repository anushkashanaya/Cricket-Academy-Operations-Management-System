import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, CalendarDays, CheckCircle2, Dumbbell, Eye, EyeOff,
  Lock, Mail, MapPin, Phone, ShieldCheck, UserRound, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { resolveAssetUrl } from '../services/api.js';
import { changePassword, getProfile, updateProfile } from '../services/profileService.js';
import { updateCoachProfile } from '../services/coachService.js';
import { formatIstDate, getIstDateKey } from '../utils/ist.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+\d][\d\s\-().]{6,24}$/;

function getInitials(name) {
  if (!name) return 'U';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

function formatCreatedDate(isoString) {
  return formatIstDate(isoString, { month: 'short', day: 'numeric', year: 'numeric' });
}

function validatePersonalForm(form) {
  const name = form.displayName.trim();
  if (name.length < 2) {
    return 'Full name is required and must be at least 2 characters.';
  }
  if (name.length > 150) {
    return 'Full name must be 150 characters or fewer.';
  }

  const email = form.email.trim();
  if (!email || !EMAIL_REGEX.test(email)) {
    return 'Please enter a valid email address.';
  }

  const phone = form.phone.trim();
  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (!PHONE_REGEX.test(phone) || digits.length < 7 || digits.length > 15) {
      return 'Please enter a valid phone number (7 to 15 digits).';
    }
  }

  if (form.dateOfBirth) {
    const today = new Date().toISOString().slice(0, 10);
    if (form.dateOfBirth < '1900-01-01' || form.dateOfBirth > today) {
      return 'Date of birth must be a valid date in the past.';
    }
  }

  if (form.address.trim().length > 500) {
    return 'Residential address must be 500 characters or fewer.';
  }

  return '';
}

function validatePasswordForm(form) {
  if (!form.currentPassword) {
    return 'Current password is required.';
  }
  if (!form.newPassword || form.newPassword.length < 8) {
    return 'New password must be at least 8 characters long.';
  }
  if (form.newPassword === form.currentPassword) {
    return 'New password must be different from your current password.';
  }
  if (form.newPassword !== form.confirmPassword) {
    return 'New password and confirmation do not match.';
  }
  return '';
}

export default function ProfilePage() {
  const { user, updateUserProfile } = useAuth();
  const isCoach = user?.role === 'COACH';

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Personal Information form state
  const [personalForm, setPersonalForm] = useState({
    displayName: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    address: '',
  });
  const [savedPersonal, setSavedPersonal] = useState(null);
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [personalFeedback, setPersonalFeedback] = useState({ type: '', message: '' });

  // Password form state
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState({ type: '', message: '' });

  // Coach credentials state (Coach accounts only)
  const [coachForm, setCoachForm] = useState({
    specialization: '',
    experience: '',
    bio: '',
  });
  const [savedCoachForm, setSavedCoachForm] = useState(null);
  const [savingCoach, setSavingCoach] = useState(false);
  const [coachFeedback, setCoachFeedback] = useState({ type: '', message: '' });

  const [toast, setToast] = useState('');
  const abortRef = useRef(null);

  const loadProfileData = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadError('');
    try {
      const data = await getProfile({ signal: controller.signal });
      if (controller.signal.aborted) return;

      setProfile(data);
      const initialPersonal = {
        displayName: data.displayName || '',
        email: data.email || '',
        phone: data.phone || '',
        dateOfBirth: data.dateOfBirth ? String(data.dateOfBirth).slice(0, 10) : '',
        address: data.address || '',
      };
      setPersonalForm(initialPersonal);
      setSavedPersonal(initialPersonal);

      if (data.coachProfile) {
        const initialCoach = {
          specialization: data.coachProfile.specialization || '',
          experience: data.coachProfile.experience || '',
          bio: data.coachProfile.bio || '',
        };
        setCoachForm(initialCoach);
        setSavedCoachForm(initialCoach);
      }
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      setLoadError(err.message || 'Unable to load your profile right now.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadProfileData();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [loadProfileData]);

  const personalDirty = useMemo(() => {
    if (!savedPersonal) return false;
    return (
      personalForm.displayName !== savedPersonal.displayName ||
      personalForm.email !== savedPersonal.email ||
      personalForm.phone !== savedPersonal.phone ||
      personalForm.dateOfBirth !== savedPersonal.dateOfBirth ||
      personalForm.address !== savedPersonal.address
    );
  }, [personalForm, savedPersonal]);

  const coachDirty = useMemo(() => {
    if (!savedCoachForm) return false;
    return (
      coachForm.specialization !== savedCoachForm.specialization ||
      coachForm.experience !== savedCoachForm.experience ||
      coachForm.bio !== savedCoachForm.bio
    );
  }, [coachForm, savedCoachForm]);

  const todayIso = useMemo(() => getIstDateKey(), []);

  async function handlePersonalSubmit(event) {
    event.preventDefault();
    setPersonalFeedback({ type: '', message: '' });

    const validationError = validatePersonalForm(personalForm);
    if (validationError) {
      setPersonalFeedback({ type: 'error', message: validationError });
      return;
    }

    setSavingPersonal(true);
    try {
      const payload = {
        displayName: personalForm.displayName.trim(),
        email: personalForm.email.trim().toLowerCase(),
        phone: personalForm.phone.trim(),
        dateOfBirth: personalForm.dateOfBirth || null,
        address: personalForm.address.trim(),
      };
      const result = await updateProfile(payload);
      const updated = result?.profile || result?.user;
      if (updated) {
        setProfile(updated);
        const syncedPersonal = {
          displayName: updated.displayName || '',
          email: updated.email || '',
          phone: updated.phone || '',
          dateOfBirth: updated.dateOfBirth ? String(updated.dateOfBirth).slice(0, 10) : '',
          address: updated.address || '',
        };
        setPersonalForm(syncedPersonal);
        setSavedPersonal(syncedPersonal);
        updateUserProfile(updated, result?.token || null);
      }
      setPersonalFeedback({ type: 'success', message: 'Personal information saved successfully.' });
      setToast('Profile updated.');
    } catch (err) {
      setPersonalFeedback({
        type: 'error',
        message: err.message || 'Could not save personal information.',
      });
    } finally {
      setSavingPersonal(false);
    }
  }

  function handlePersonalCancel() {
    if (savedPersonal) {
      setPersonalForm(savedPersonal);
    }
    setPersonalFeedback({ type: '', message: '' });
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPasswordFeedback({ type: '', message: '' });

    const validationError = validatePasswordForm(passwordForm);
    if (validationError) {
      setPasswordFeedback({ type: 'error', message: validationError });
      return;
    }

    setSavingPassword(true);
    try {
      await changePassword(passwordForm);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordFeedback({ type: 'success', message: 'Your password has been updated securely. Your current session remains active.' });
      setToast('Password updated.');
    } catch (err) {
      setPasswordFeedback({
        type: 'error',
        message: err.message || 'Could not update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleCoachSubmit(event) {
    event.preventDefault();
    if (!profile?.coachId) return;
    setCoachFeedback({ type: '', message: '' });
    setSavingCoach(true);
    try {
      const updatedCoach = await updateCoachProfile(profile.coachId, coachForm);
      const synced = {
        specialization: updatedCoach?.specialization || coachForm.specialization,
        experience: updatedCoach?.experience || coachForm.experience,
        bio: updatedCoach?.bio || coachForm.bio,
      };
      setCoachForm(synced);
      setSavedCoachForm(synced);
      setCoachFeedback({ type: 'success', message: 'Coaching credentials updated.' });
      setToast('Coaching details updated.');
    } catch (err) {
      setCoachFeedback({ type: 'error', message: err.message || 'Could not save coaching details.' });
    } finally {
      setSavingCoach(false);
    }
  }

  if (loading) {
    return (
      <main className={`section-content ${isCoach ? 'coach-section-content' : ''}`}>
        <div className="section-loading-state">
          <span className="loading-ring" />
          <p>Loading your profile…</p>
        </div>
      </main>
    );
  }

  const displayName = profile?.displayName || user?.displayName || (isCoach ? 'Coach' : 'Academy Admin');
  const displayEmail = profile?.email || user?.email || '';
  const displayPhone = profile?.phone || user?.phone || '';
  const accountRoleLabel = (profile?.role || user?.role) === 'ADMIN' ? 'Administrator' : 'Coach';
  const accountStatusLabel = (profile?.accountStatus || 'ACTIVE') === 'ACTIVE' ? 'Active' : profile?.accountStatus;

  return (
    <main className={`section-content profile-page-content ${isCoach ? 'coach-section-content' : ''}`}>
      <div className="section-heading">
        <span className="section-icon">
          <UserRound size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · {isCoach ? 'COACH' : 'ADMIN'}</span>
          <h1>My Profile</h1>
          <p>Manage your personal information, security credentials, and account details.</p>
        </div>
      </div>

      {loadError && (
        <div className="profile-feedback error" role="alert">
          <AlertCircle size={16} />
          <span>{loadError}</span>
        </div>
      )}

      {/* Identity Overview Strip */}
      <section className="admin-panel profile-summary-banner" aria-label="Account Identity">
        <div className="profile-identity-card">
          <span className={`renewal-initial coach-profile-avatar ${isCoach ? 'sand' : 'mint'}`} style={{ overflow: 'hidden' }}>
            {profile?.avatarUrl || user?.avatarUrl ? (
              <img
                src={resolveAssetUrl(profile?.avatarUrl || user?.avatarUrl)}
                alt={displayName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              getInitials(displayName)
            )}
          </span>
          <div className="profile-identity-info">
            <div className="profile-name-row">
              <h2>{displayName}</h2>
              <div className="profile-identity-badges">
                <span className="profile-role-badge">{accountRoleLabel}</span>
                <span className={`status-chip ${accountStatusLabel === 'Active' ? 'paid-chip' : 'overdue-chip'}`}>
                  {accountStatusLabel}
                </span>
              </div>
            </div>
            <div className="profile-contact-row">
              {displayEmail && (
                <span>
                  <Mail size={13} /> {displayEmail}
                </span>
              )}
              {displayPhone && (
                <span>
                  <Phone size={13} /> {displayPhone}
                </span>
              )}
              <span>
                <CalendarDays size={13} /> Member since {formatCreatedDate(profile?.createdAt || user?.createdAt)}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="profile-sections-grid">
        {/* 1. Personal Information */}
        <section className="admin-panel profile-section-panel" aria-labelledby="personal-info-heading">
          <div className="panel-title-row">
            <div>
              <h2 id="personal-info-heading">Personal Information</h2>
              <p>Update your name, contact details, date of birth, and residential address</p>
            </div>
          </div>

          <form onSubmit={handlePersonalSubmit} className="profile-form" noValidate>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="profile-full-name">Full name *</label>
                <input
                  id="profile-full-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  placeholder="Enter your full name"
                  value={personalForm.displayName}
                  onChange={(e) => setPersonalForm((prev) => ({ ...prev, displayName: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label htmlFor="profile-email">Email address *</label>
                <input
                  id="profile-email"
                  type="email"
                  required
                  maxLength={254}
                  placeholder="you@rxcricketacademy.com"
                  value={personalForm.email}
                  onChange={(e) => setPersonalForm((prev) => ({ ...prev, email: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="profile-phone">Phone number</label>
                <input
                  id="profile-phone"
                  type="tel"
                  placeholder="+91 98450 12345"
                  value={personalForm.phone}
                  onChange={(e) => setPersonalForm((prev) => ({ ...prev, phone: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label htmlFor="profile-dob">Date of birth</label>
                <input
                  id="profile-dob"
                  type="date"
                  min="1900-01-01"
                  max={todayIso}
                  value={personalForm.dateOfBirth}
                  onChange={(e) => setPersonalForm((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="profile-address">
                <MapPin size={13} className="inline-label-icon" /> Residential address
              </label>
              <textarea
                id="profile-address"
                rows={3}
                maxLength={500}
                className="modal-textarea"
                placeholder="Street address, city, state, postal code"
                value={personalForm.address}
                onChange={(e) => setPersonalForm((prev) => ({ ...prev, address: e.target.value }))}
              />
            </div>

            {personalFeedback.message && (
              <div
                className={`profile-feedback ${personalFeedback.type}`}
                role={personalFeedback.type === 'error' ? 'alert' : 'status'}
              >
                {personalFeedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                <span>{personalFeedback.message}</span>
              </div>
            )}

            <div className="profile-form-actions">
              <button
                type="button"
                className="admin-action-secondary"
                onClick={handlePersonalCancel}
                disabled={savingPersonal || !personalDirty}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="admin-action"
                disabled={savingPersonal || !personalDirty}
              >
                {savingPersonal ? 'Saving changes…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Account Security + Account Information */}
        <div className="profile-side-stack">
          {/* 2. Account Security */}
          <section className="admin-panel profile-section-panel" aria-labelledby="account-security-heading">
            <div className="panel-title-row">
              <div>
                <h2 id="account-security-heading">Account Security</h2>
                <p>Change your password to keep your staff account secure</p>
              </div>
              <Lock size={17} className="panel-title-icon" aria-hidden="true" />
            </div>

            <form onSubmit={handlePasswordSubmit} className="profile-form" noValidate>
              <div className="form-group">
                <label htmlFor="profile-current-password">Current password *</label>
                <div className="profile-password-wrap">
                  <input
                    id="profile-current-password"
                    type={showPasswords.current ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))}
                    required
                  />
                  <button
                    type="button"
                    className="password-eye-btn"
                    onClick={() => setShowPasswords((prev) => ({ ...prev, current: !prev.current }))}
                    aria-label={showPasswords.current ? 'Hide current password' : 'Show current password'}
                  >
                    {showPasswords.current ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="profile-new-password">New password *</label>
                <div className="profile-password-wrap">
                  <input
                    id="profile-new-password"
                    type={showPasswords.next ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))}
                    required
                  />
                  <button
                    type="button"
                    className="password-eye-btn"
                    onClick={() => setShowPasswords((prev) => ({ ...prev, next: !prev.next }))}
                    aria-label={showPasswords.next ? 'Hide new password' : 'Show new password'}
                  >
                    {showPasswords.next ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="profile-confirm-password">Confirm new password *</label>
                <div className="profile-password-wrap">
                  <input
                    id="profile-confirm-password"
                    type={showPasswords.confirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    required
                  />
                  <button
                    type="button"
                    className="password-eye-btn"
                    onClick={() => setShowPasswords((prev) => ({ ...prev, confirm: !prev.confirm }))}
                    aria-label={showPasswords.confirm ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showPasswords.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {passwordFeedback.message && (
                <div
                  className={`profile-feedback ${passwordFeedback.type}`}
                  role={passwordFeedback.type === 'error' ? 'alert' : 'status'}
                >
                  {passwordFeedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                  <span>{passwordFeedback.message}</span>
                </div>
              )}

              <div className="profile-form-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => {
                    setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                    setPasswordFeedback({ type: '', message: '' });
                  }}
                  disabled={savingPassword || (!passwordForm.currentPassword && !passwordForm.newPassword && !passwordForm.confirmPassword)}
                >
                  Clear
                </button>
                <button
                  type="submit"
                  className="admin-action"
                  disabled={savingPassword || !passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword}
                >
                  {savingPassword ? 'Updating…' : 'Update Password'}
                </button>
              </div>
            </form>
          </section>

          {/* 3. Account Information */}
          <section className="admin-panel profile-section-panel" aria-labelledby="account-info-heading">
            <div className="panel-title-row">
              <div>
                <h2 id="account-info-heading">Account Information</h2>
                <p>System-managed permissions and registration details</p>
              </div>
              <ShieldCheck size={17} className="panel-title-icon" aria-hidden="true" />
            </div>

            <dl className="account-info-list">
              <div className="account-info-row">
                <dt>User role</dt>
                <dd>
                  <span className="profile-role-badge">{accountRoleLabel}</span>
                </dd>
              </div>
              <div className="account-info-row">
                <dt>Account status</dt>
                <dd>
                  <span className={`status-chip ${accountStatusLabel === 'Active' ? 'paid-chip' : 'overdue-chip'}`}>
                    {accountStatusLabel}
                  </span>
                </dd>
              </div>
              <div className="account-info-row">
                <dt>Account created</dt>
                <dd>{formatCreatedDate(profile?.createdAt || user?.createdAt)}</dd>
              </div>
            </dl>

            <div className="account-info-footnote">
              <ShieldCheck size={14} />
              <span>Role and account status are read-only and managed by academy administration.</span>
            </div>
          </section>
        </div>
      </div>

      {/* Coach-only Coaching Credentials (preserves existing CoachProfile capabilities) */}
      {isCoach && profile?.coachProfile && (
        <section className="admin-panel profile-section-panel coach-credentials-panel" aria-labelledby="coach-creds-heading">
          <div className="panel-title-row">
            <div>
              <h2 id="coach-creds-heading">Coaching Credentials &amp; Workload</h2>
              <p>Your specialization, coaching bio, and ground workload summary</p>
            </div>
            <Dumbbell size={17} className="panel-title-icon" aria-hidden="true" />
          </div>

          <div className="profile-credentials-body">
            <div className="profile-stat-grid" style={{ marginTop: 0, marginBottom: '20px' }}>
              <div className="profile-stat-card">
                <span className="stat-label">Total Conducted</span>
                <strong>{profile.coachProfile.totalSessions ?? 0}</strong>
                <small>Practice sessions</small>
              </div>
              <div className="profile-stat-card">
                <span className="stat-label">Coaching Hours</span>
                <strong>{profile.coachProfile.coachingHours ?? 0} hrs</strong>
                <small>Logged on ground</small>
              </div>
              <div className="profile-stat-card">
                <span className="stat-label">Assigned Batches</span>
                <strong>{(profile.coachProfile.batches || []).length}</strong>
                <small>Academy squads</small>
              </div>
              <div className="profile-stat-card">
                <span className="stat-label">Availability</span>
                <strong>{profile.coachProfile.availabilityStatus || 'Free'}</strong>
                <small>Live status</small>
              </div>
            </div>

            <form onSubmit={handleCoachSubmit} className="profile-form" style={{ padding: 0 }} noValidate>
              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="coach-spec-input">Specialization</label>
                  <input
                    id="coach-spec-input"
                    type="text"
                    placeholder="e.g. Batting Specialist"
                    value={coachForm.specialization}
                    onChange={(e) => setCoachForm((prev) => ({ ...prev, specialization: e.target.value }))}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="coach-exp-input">Experience &amp; certifications</label>
                  <input
                    id="coach-exp-input"
                    type="text"
                    placeholder="e.g. 12 years · BCCI Level 2 Certified"
                    value={coachForm.experience}
                    onChange={(e) => setCoachForm((prev) => ({ ...prev, experience: e.target.value }))}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="coach-bio-input">Coaching bio &amp; philosophy</label>
                <textarea
                  id="coach-bio-input"
                  rows={3}
                  className="modal-textarea"
                  placeholder="Share your coaching background, philosophy, and training drills..."
                  value={coachForm.bio}
                  onChange={(e) => setCoachForm((prev) => ({ ...prev, bio: e.target.value }))}
                />
              </div>

              {coachFeedback.message && (
                <div
                  className={`profile-feedback ${coachFeedback.type}`}
                  role={coachFeedback.type === 'error' ? 'alert' : 'status'}
                >
                  {coachFeedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                  <span>{coachFeedback.message}</span>
                </div>
              )}

              <div className="profile-form-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => {
                    if (savedCoachForm) setCoachForm(savedCoachForm);
                    setCoachFeedback({ type: '', message: '' });
                  }}
                  disabled={savingCoach || !coachDirty}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-action"
                  disabled={savingCoach || !coachDirty}
                >
                  {savingCoach ? 'Saving…' : 'Save Coaching Details'}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {toast && (
        <div className="portal-toast" role="status">
          {toast}
          <button type="button" onClick={() => setToast('')} aria-label="Dismiss notification">
            <X size={15} />
          </button>
        </div>
      )}
    </main>
  );
}
