import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Camera, CheckCircle2, Lock, ShieldCheck, UserRound, Wallet } from 'lucide-react';
import api, { resolveAssetUrl } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatIstDate, getIstDateKey } from '../utils/ist.js';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function getInitials(name) {
  const parts = String(name || 'Coach').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return (parts[0] || 'C').slice(0, 2).toUpperCase();
}

export default function CoachProfilePage() {
  const { updateUserProfile } = useAuth();
  const fileInputRef = useRef(null);
  const [profile, setProfile] = useState(null);
  const [personalForm, setPersonalForm] = useState({
    displayName: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    address: '',
  });
  const [specialization, setSpecialization] = useState('');
  const [experience, setExperience] = useState('');
  const [bio, setBio] = useState('');
  const [skills, setSkills] = useState('');
  const [certifications, setCertifications] = useState('');
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(true);
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadProfile() {
    setLoading(true);
    setError('');
    try {
      const [profRes, credRes] = await Promise.all([
        api.get('/profile'),
        api.get('/profile/credentials'),
      ]);
      const prof = profRes.data.profile ?? profRes.data.user ?? null;
      setProfile(prof);
      if (prof) {
        setPersonalForm({
          displayName: prof.displayName || '',
          email: prof.email || '',
          phone: prof.phone || '',
          dateOfBirth: prof.dateOfBirth ? String(prof.dateOfBirth).slice(0, 10) : '',
          address: prof.address || '',
        });
      }
      setSpecialization(credRes.data.specialization || prof?.coachProfile?.specialization || '');
      setExperience(credRes.data.experience || prof?.coachProfile?.experience || '');
      setBio(credRes.data.bio || prof?.coachProfile?.bio || '');
      setSkills((credRes.data.skills ?? []).join(', '));
      setCertifications((credRes.data.certifications ?? []).join(', '));
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');

    if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      setError('Please select a JPG, JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Profile picture must be 2 MB or smaller.');
      return;
    }

    setUploadingAvatar(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected image file.'));
        reader.readAsDataURL(file);
      });

      const { data } = await api.post('/profile/avatar', {
        fileName: file.name,
        mimeType: file.type,
        dataBase64: dataUrl,
      });
      if (data.profile) {
        setProfile(data.profile);
        updateUserProfile(data.profile);
      } else if (data.avatarUrl) {
        setProfile((prev) => (prev ? { ...prev, avatarUrl: data.avatarUrl } : prev));
        updateUserProfile({ avatarUrl: data.avatarUrl });
      }
      setNotice('Profile picture updated successfully.');
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to upload profile picture.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handlePersonalSave(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (personalForm.displayName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!personalForm.email.trim()) {
      setError('Email address is required.');
      return;
    }

    setSavingPersonal(true);
    try {
      const { data } = await api.patch('/profile', {
        displayName: personalForm.displayName.trim(),
        email: personalForm.email.trim().toLowerCase(),
        phone: personalForm.phone.trim(),
        dateOfBirth: personalForm.dateOfBirth || null,
        address: personalForm.address.trim(),
      });
      if (data.profile) {
        setProfile(data.profile);
        setPersonalForm({
          displayName: data.profile.displayName || '',
          email: data.profile.email || '',
          phone: data.profile.phone || '',
          dateOfBirth: data.profile.dateOfBirth ? String(data.profile.dateOfBirth).slice(0, 10) : '',
          address: data.profile.address || '',
        });
        updateUserProfile(data.profile, data.token || null);
      }
      setNotice('Personal information saved successfully.');
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to save personal information.');
    } finally {
      setSavingPersonal(false);
    }
  }

  async function handleCredSave(e) {
    e.preventDefault();
    setSavingCreds(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.patch('/profile/credentials', {
        specialization,
        experience,
        bio,
        skills: skills.split(',').map((s) => s.trim()).filter(Boolean),
        certifications: certifications.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setSpecialization(data.specialization ?? specialization);
      setExperience(data.experience ?? experience);
      setBio(data.bio ?? bio);
      setSkills((data.skills ?? []).join(', '));
      setCertifications((data.certifications ?? []).join(', '));
      setNotice('Professional details, skills, and certifications saved successfully.');
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to save coaching details.');
    } finally {
      setSavingCreds(false);
    }
  }

  async function handlePasswordSave(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (passwordForm.newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const { data } = await api.patch('/profile/password', passwordForm);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setNotice(data.message || 'Password updated successfully. Your current session remains active.');
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  }

  const coachProf = profile?.coachProfile;

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><UserRound size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My profile</h1>
          <p>Manage your profile photo, personal details, coaching credentials, password, and view compensation.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} color="#194a34" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <p style={{ color: '#6b8273' }}>Loading profile…</p>
      ) : (
        <div style={{ display: 'grid', gap: 20 }}>
          {profile && (
            <section className="coach-panel" style={{ padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                <div
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: '50%',
                    background: '#e5efe7',
                    color: '#194a34',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: '1.25rem',
                    fontWeight: 700,
                    overflow: 'hidden',
                    border: '2px solid #cce0d2',
                    flexShrink: 0,
                  }}
                >
                  {profile.avatarUrl ? (
                    <img
                      src={resolveAssetUrl(profile.avatarUrl)}
                      alt={profile.displayName || 'Coach avatar'}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    getInitials(profile.displayName)
                  )}
                </div>
                <div>
                  <h2 style={{ margin: 0 }}>{profile.displayName}</h2>
                  <div style={{ color: '#5d7465', fontSize: '0.875rem', marginTop: 4 }}>
                    {profile.email} {profile.phone ? `· ${profile.phone}` : ''}
                  </div>
                  <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      onChange={handleAvatarChange}
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      className="admin-action-secondary"
                      style={{ height: 34, padding: '0 12px', fontSize: '0.8125rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      disabled={uploadingAvatar}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Camera size={14} /> {uploadingAvatar ? 'Uploading…' : profile.avatarUrl ? 'Change Photo' : 'Upload Photo'}
                    </button>
                    <small style={{ color: '#6b8273' }}>JPG, PNG, or WebP (max 2 MB)</small>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', fontSize: '0.875rem' }}>
                <span className="session-tag done">{profile.accountStatus || 'ACTIVE'}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#5d7465' }}>
                  <CalendarDays size={14} /> Member since {formatIstDate(profile.createdAt, { day: 'numeric', month: 'long', year: 'numeric' })}
                </span>
              </div>
            </section>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
            <section className="coach-panel" style={{ padding: 24 }}>
              <h2 style={{ marginTop: 0 }}>Personal Information</h2>
              <form onSubmit={handlePersonalSave} style={{ display: 'grid', gap: 12 }}>
                <div>
                  <label htmlFor="cp-name" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>Full name *</label>
                  <input
                    id="cp-name"
                    value={personalForm.displayName}
                    onChange={(e) => setPersonalForm((p) => ({ ...p, displayName: e.target.value }))}
                    required
                    style={{ width: '100%', height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <div>
                  <label htmlFor="cp-email" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>Email *</label>
                  <input
                    id="cp-email"
                    type="email"
                    value={personalForm.email}
                    onChange={(e) => setPersonalForm((p) => ({ ...p, email: e.target.value }))}
                    required
                    style={{ width: '100%', height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label htmlFor="cp-phone" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>Phone</label>
                    <input
                      id="cp-phone"
                      value={personalForm.phone}
                      onChange={(e) => setPersonalForm((p) => ({ ...p, phone: e.target.value }))}
                      style={{ width: '100%', height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}
                    />
                  </div>
                  <div>
                    <label htmlFor="cp-dob" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>Date of birth</label>
                    <input
                      id="cp-dob"
                      type="date"
                      max={getIstDateKey()}
                      value={personalForm.dateOfBirth}
                      onChange={(e) => setPersonalForm((p) => ({ ...p, dateOfBirth: e.target.value }))}
                      style={{ width: '100%', height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="cp-addr" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>Address</label>
                  <textarea
                    id="cp-addr"
                    rows={2}
                    value={personalForm.address}
                    onChange={(e) => setPersonalForm((p) => ({ ...p, address: e.target.value }))}
                    style={{ width: '100%', padding: 10, border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <button type="submit" className="admin-action" disabled={savingPersonal} style={{ width: 'fit-content' }}>
                  {savingPersonal ? 'Saving…' : 'Save Personal Info'}
                </button>
              </form>
            </section>

            <section className="coach-panel" style={{ padding: 24 }}>
              <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={17} /> Account Security &amp; Compensation
              </h2>

              {coachProf && (
                <div style={{ background: '#f7faf8', border: '1px solid #e5ede7', borderRadius: 8, padding: 14, marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#194a34', marginBottom: 6 }}>
                    <Wallet size={15} /> Compensation (Read-Only)
                  </div>
                  <div style={{ fontSize: '0.875rem', display: 'grid', gap: 4 }}>
                    <div>
                      <strong>Model:</strong> {coachProf.compensationType === 'MONTHLY_SALARY' ? 'Monthly Salary' : 'Per Session'}
                    </div>
                    <div>
                      <strong>Rate:</strong>{' '}
                      {coachProf.rateConfigured && coachProf.payRate !== null
                        ? `₹${Number(coachProf.payRate).toLocaleString('en-IN')}`
                        : 'Not configured by admin'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#6b8273', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                      <ShieldCheck size={13} /> Compensation and account role are managed by administration.
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handlePasswordSave} style={{ display: 'grid', gap: 10 }}>
                <div>
                  <label htmlFor="cp-cur-pw" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>Current password</label>
                  <input
                    id="cp-cur-pw"
                    type="password"
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))}
                    required
                    style={{ width: '100%', height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <div>
                  <label htmlFor="cp-new-pw" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>New password (min 8 chars)</label>
                  <input
                    id="cp-new-pw"
                    type="password"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
                    required
                    style={{ width: '100%', height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <div>
                  <label htmlFor="cp-conf-pw" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>Confirm new password</label>
                  <input
                    id="cp-conf-pw"
                    type="password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                    required
                    style={{ width: '100%', height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <button type="submit" className="admin-action" disabled={savingPassword} style={{ width: 'fit-content' }}>
                  {savingPassword ? 'Updating…' : 'Update Password'}
                </button>
              </form>
            </section>
          </div>

          <section className="coach-panel" style={{ padding: 24 }}>
            <h2 style={{ marginTop: 0 }}>Professional Profile, Skills &amp; Certifications</h2>
            <form onSubmit={handleCredSave} style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label htmlFor="coach-spec" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Specialization</label>
                  <input
                    id="coach-spec"
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="e.g. Batting & Wicket-Keeping"
                    style={{ width: '100%', height: 40, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <div>
                  <label htmlFor="coach-exp" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Experience</label>
                  <input
                    id="coach-exp"
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    placeholder="e.g. 8 years coaching U-14 & U-16 squads"
                    style={{ width: '100%', height: 40, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="coach-bio" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Coaching bio</label>
                <textarea
                  id="coach-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Coaching background and methodology..."
                  style={{ width: '100%', padding: 10, border: '1px solid #d4ded6', borderRadius: 8 }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label htmlFor="coach-skills" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Skills (comma-separated)</label>
                  <input
                    id="coach-skills"
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="Batting, Fielding, Spin Bowling"
                    style={{ width: '100%', height: 40, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
                <div>
                  <label htmlFor="coach-certs" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Certifications (comma-separated)</label>
                  <input
                    id="coach-certs"
                    value={certifications}
                    onChange={(e) => setCertifications(e.target.value)}
                    placeholder="BCCI Level 1, First Aid"
                    style={{ width: '100%', height: 40, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
                  />
                </div>
              </div>
              <button type="submit" className="admin-action" disabled={savingCreds} style={{ width: 'fit-content' }}>
                {savingCreds ? 'Saving…' : 'Save Coaching Details'}
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
