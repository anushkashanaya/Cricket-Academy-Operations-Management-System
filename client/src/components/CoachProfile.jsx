import { useEffect, useState } from 'react';
import {
  Check, Dumbbell, Mail, Phone, ShieldCheck, UserRound, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getCoachById, updateCoachProfile } from '../services/coachService.js';

export default function CoachProfile() {
  const { user } = useAuth();
  const coachId = user?.coachId || 'coach-1';

  const [coach, setCoach] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');

  const [formData, setFormData] = useState({
    phone: '',
    specialization: '',
    experience: '',
    bio: '',
  });

  const loadProfile = async () => {
    try {
      const data = await getCoachById(coachId);
      if (data) {
        setCoach(data);
        setFormData({
          phone: data.phone || '',
          specialization: data.specialization || data.role || '',
          experience: data.experience || '',
          bio: data.bio || '',
        });
      }
    } catch (err) {
      console.error('Failed to load profile', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [coachId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateCoachProfile(coachId, formData);
      setNoticeType('success');
      setNotice('Your profile information was updated successfully.');
      await loadProfile();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not save profile updates.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="section-content coach-section-content">
        <div className="section-loading-state">
          <span className="loading-ring" />
          <p>Loading your profile…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon">
          <UserRound size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My Profile</h1>
          <p>Your official coach credentials, contact details, and coaching bio.</p>
        </div>
      </div>

      <div className="coach-profile-layout">
        {/* Profile Card */}
        <div className="admin-panel coach-profile-card">
          <div className="profile-identity-card">
            <span className={`renewal-initial coach-profile-avatar ${coach?.color || 'sand'}`}>
              {(coach?.name?.slice(0, 2) || 'C').toUpperCase()}
            </span>
            <div className="profile-identity-info">
              <h3>{coach?.name || user?.displayName}</h3>
              <span className="profile-specialization">{coach?.role || 'Academy Coach'}</span>
              <div className="profile-contact-row">
                <span><Mail size={13} /> {coach?.email || user?.email}</span>
                {coach?.phone && <span><Phone size={13} /> {coach.phone}</span>}
              </div>
            </div>
          </div>

          <div className="profile-stat-grid" style={{ marginTop: '20px' }}>
            <div className="profile-stat-card">
              <span className="stat-label">Total Conducted</span>
              <strong>{coach?.totalSessions || 18}</strong>
              <small>Practice sessions</small>
            </div>
            <div className="profile-stat-card">
              <span className="stat-label">Coaching Hours</span>
              <strong>{coach?.coachingHours || 27} hrs</strong>
              <small>Logged on ground</small>
            </div>
            <div className="profile-stat-card">
              <span className="stat-label">Assigned Batches</span>
              <strong>{(coach?.batches || []).length || 2}</strong>
              <small>Academy squads</small>
            </div>
          </div>
        </div>

        {/* Edit Form */}
        <section className="admin-panel edit-profile-panel">
          <div className="panel-title-row">
            <div>
              <h2>Edit Permitted Details</h2>
              <p>Keep your coaching credentials and contact numbers current</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="modal-form" style={{ padding: '24px' }}>
            <div className="form-group">
              <label>Work Email (System Managed)</label>
              <input
                type="email"
                value={coach?.email || user?.email || ''}
                disabled
                className="input-disabled"
              />
              <small className="field-hint">Email address cannot be modified directly for account security.</small>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="coach-phone-input">Contact Phone</label>
                <input
                  id="coach-phone-input"
                  type="tel"
                  placeholder="+91 98450 00000"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label htmlFor="coach-spec-input">Specialization</label>
                <input
                  id="coach-spec-input"
                  type="text"
                  placeholder="e.g. Batting Specialist"
                  value={formData.specialization}
                  onChange={(e) => setFormData({ ...formData, specialization: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="coach-exp-input">Experience &amp; Certifications</label>
              <input
                id="coach-exp-input"
                type="text"
                placeholder="e.g. 12 years · BCCI Level 2 Certified"
                value={formData.experience}
                onChange={(e) => setFormData({ ...formData, experience: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label htmlFor="coach-bio-input">Coaching Bio &amp; Philosophy</label>
              <textarea
                id="coach-bio-input"
                rows={3}
                className="modal-textarea"
                placeholder="Share your coaching background, philosophy, and special training drills..."
                value={formData.bio}
                onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
              />
            </div>

            <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
              <button
                type="submit"
                className="admin-action"
                disabled={saving}
              >
                {saving ? 'Saving changes…' : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {notice && (
        <div className={`portal-toast ${noticeType === 'error' ? 'toast-error' : ''}`} role="status">
          {notice}
          <button type="button" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </main>
  );
}
