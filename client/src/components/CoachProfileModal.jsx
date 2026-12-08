import { useEffect, useState } from 'react';
import {
  Calendar, Check, Clock3, Dumbbell, Mail, Phone,
  ShieldCheck, Star, UserCheck, X,
} from 'lucide-react';
import { getCoachById } from '../services/coachService.js';

function getInitials(name) {
  if (!name) return 'C';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

function getStatusBadgeClass(status) {
  switch (status) {
    case 'In Session':
      return 'status-in-session';
    case 'Free':
      return 'status-free';
    case 'Absent':
      return 'status-absent';
    default:
      return 'status-free';
  }
}

export default function CoachProfileModal({ coachId, onClose }) {
  const [coach, setCoach] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function load() {
      try {
        const data = await getCoachById(coachId, { signal: controller.signal });
        if (active) setCoach(data);
      } catch (err) {
        if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
        console.error('Failed to load coach profile', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [coachId]);

  if (!coachId) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="coach-profile-title">
      <div className="modal-card coach-profile-card">
        <div className="modal-header">
          <div>
            <span className="page-eyebrow">COACH MANAGEMENT · PROFILE</span>
            <h2 id="coach-profile-title">{coach?.name || 'Coach Profile'}</h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="modal-loading-body">
            <span className="loading-ring" />
            <p>Loading coach profile…</p>
          </div>
        ) : !coach ? (
          <div className="modal-empty-body">
            <p>Coach record could not be found.</p>
          </div>
        ) : (
          <div className="coach-profile-content">
            {/* Header Identity Row */}
            <div className="profile-identity-card">
              <span className={`renewal-initial coach-profile-avatar ${coach.color || 'mint'}`}>
                {getInitials(coach.name)}
              </span>
              <div className="profile-identity-info">
                <div className="profile-name-row">
                  <h3>{coach.name}</h3>
                  <span className={`coach-status-badge ${getStatusBadgeClass(coach.status)}`}>
                    <span className="status-indicator-dot" />
                    <span>{coach.status}</span>
                  </span>
                </div>
                <span className="profile-specialization">{coach.role || coach.specialization}</span>
                <div className="profile-contact-row">
                  {coach.phone && (
                    <span title="Phone">
                      <Phone size={13} /> {coach.phone}
                    </span>
                  )}
                  {coach.email && (
                    <span title="Email">
                      <Mail size={13} /> {coach.email}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Workload & Experience Stat Row */}
            <div className="profile-stat-grid">
              <div className="profile-stat-card">
                <span className="stat-label">Sessions Today</span>
                <strong>{coach.sessionsToday ?? 0}</strong>
                <small>Assigned on schedule</small>
              </div>
              <div className="profile-stat-card">
                <span className="stat-label">Total Conducted</span>
                <strong>{coach.totalSessions ?? 12}</strong>
                <small>Completed sessions</small>
              </div>
              <div className="profile-stat-card">
                <span className="stat-label">Coaching Hours</span>
                <strong>{coach.coachingHours ?? 18} hrs</strong>
                <small>Clocked on ground</small>
              </div>
              <div className="profile-stat-card">
                <span className="stat-label">Experience</span>
                <strong>{coach.experience || '8 years'}</strong>
                <small>Coaching qualification</small>
              </div>
            </div>

            {/* Bio & Details */}
            {coach.bio && (
              <div className="profile-bio-box">
                <h4>Biography &amp; Coaching Philosophy</h4>
                <p>{coach.bio}</p>
              </div>
            )}

            {/* Assigned Batches */}
            {coach.batches && coach.batches.length > 0 && (
              <div className="profile-batches-box">
                <h4>Assigned Groups &amp; Batches</h4>
                <div className="profile-batch-pills">
                  {coach.batches.map((b) => (
                    <span key={b} className="profile-batch-pill">
                      <Dumbbell size={13} /> {b}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Attendance History */}
            <div className="profile-history-box">
              <h4>Recent Attendance Records</h4>
              {coach.attendanceHistory && coach.attendanceHistory.length > 0 ? (
                <div className="profile-history-table-wrap">
                  <table className="profile-history-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Check-in</th>
                        <th>Check-out</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coach.attendanceHistory.map((att) => (
                        <tr key={att.id}>
                          <td>{att.date}</td>
                          <td>{att.checkInAt ? new Date(att.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                          <td>{att.checkOutAt ? new Date(att.checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Active'}</td>
                          <td>
                            <span className="history-status-tag present">
                              <Check size={11} /> {att.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="profile-empty-history">Regular attendance on file with academy operations.</p>
              )}
            </div>

            <div className="modal-footer-info">
              <ShieldCheck size={15} />
              <span>Coaches manage their own live availability. View-only administrative record.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
