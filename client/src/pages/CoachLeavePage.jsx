import { useEffect, useState } from 'react';
import { CalendarDays, Check, Clock3, X, XCircle } from 'lucide-react';
import api from '../services/api.js';
import { formatIstDate, formatIstDateTime } from '../utils/ist.js';

const STATUS_BADGE = {
  PENDING: { label: 'Pending', cls: 'live' },
  APPROVED: { label: 'Approved', cls: 'done' },
  REJECTED: { label: 'Rejected', cls: 'rose' },
  CANCELLED: { label: 'Cancelled', cls: 'next' },
};

const LEAVE_TYPE_LABEL = {
  SICK: 'Sick Leave',
  PERSONAL: 'Personal Leave',
  WORK: 'Work Leave',
};

export default function CoachLeavePage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [leaveType, setLeaveType] = useState('PERSONAL');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [reason, setReason] = useState('');
  const [lastAffected, setLastAffected] = useState([]);

  async function loadRequests() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/leave/my');
      setRequests(data.requests ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load leave requests.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRequests();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/leave', { type: leaveType, startsAt, endsAt, reason });
      setStartsAt('');
      setEndsAt('');
      setReason('');
      setLastAffected(data.affectedSessions ?? []);
      setNotice('Leave request submitted. Academy admin has been notified.');
      await loadRequests();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to submit leave request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id) {
    setError('');
    setNotice('');
    try {
      await api.patch(`/leave/${id}/cancel`);
      setNotice('Pending leave request cancelled.');
      await loadRequests();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not cancel leave request.');
    }
  }

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><Clock3 size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>Leave requests</h1>
          <p>Submit leave applications and track approval status from the academy admin.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}
      {lastAffected.length > 0 && (
        <div className="admin-panel" style={{ padding: 14, marginBottom: 16, borderLeft: '4px solid #194a34' }}>
          <strong>Affected scheduled sessions ({lastAffected.length}):</strong>{' '}
          {lastAffected.map((s) => `${s.batch?.name} (${formatIstDateTime(s.scheduledStart)})`).join(', ')}
        </div>
      )}

      <div className="coach-grid">
        <section className="coach-panel" style={{ padding: 24 }}>
          <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
            <div>
              <h2>Request leave</h2>
              <p>Select your leave dates and provide a reason</p>
            </div>
          </div>
          <form onSubmit={handleSubmit} className="login-form" style={{ marginTop: 0 }}>
            <div>
              <label htmlFor="leave-type" style={{ display: 'block', marginBottom: 6 }}>Leave type</label>
              <select
                id="leave-type"
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                style={{ width: '100%', height: 44, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
              >
                <option value="PERSONAL">Personal Leave</option>
                <option value="WORK">Work / Official Duty Leave</option>
                <option value="SICK">Sick Leave (no advance notice required)</option>
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label htmlFor="leave-start" style={{ display: 'block', marginBottom: 6 }}>Start date</label>
                <input
                  id="leave-start"
                  type="date"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  required
                  style={{ width: '100%', height: 44, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
                />
              </div>
              <div>
                <label htmlFor="leave-end" style={{ display: 'block', marginBottom: 6 }}>End date</label>
                <input
                  id="leave-end"
                  type="date"
                  value={endsAt}
                  min={startsAt || undefined}
                  onChange={(e) => setEndsAt(e.target.value)}
                  required
                  style={{ width: '100%', height: 44, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
                />
              </div>
            </div>
            <div>
              <label htmlFor="leave-reason" style={{ display: 'block', marginBottom: 6 }}>Reason</label>
              <textarea
                id="leave-reason"
                rows={3}
                placeholder="Briefly explain the reason for leave..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                style={{ width: '100%', padding: 12, border: '1px solid #d4ded6', borderRadius: 8, resize: 'vertical' }}
              />
            </div>
            <button type="submit" className="admin-action" disabled={submitting || !startsAt || !endsAt || !reason.trim()}>
              {submitting ? 'Submitting…' : 'Submit leave request'}
            </button>
          </form>
        </section>

        <section className="coach-panel" style={{ padding: 24 }}>
          <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
            <div>
              <h2>Leave history</h2>
              <p>Your submitted requests and admin decisions</p>
            </div>
          </div>

          {loading ? (
            <p style={{ color: '#6b8273' }}>Loading leave history…</p>
          ) : requests.length === 0 ? (
            <div style={{ padding: '24px 0', color: '#6b8273' }}>No leave requests submitted yet.</div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {requests.map((reqItem) => {
                const badge = STATUS_BADGE[reqItem.status] ?? { label: reqItem.status, cls: 'next' };
                return (
                  <article
                    key={reqItem.id}
                    style={{
                      border: '1px solid #e5ede7',
                      borderRadius: 10,
                      padding: 16,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                        <CalendarDays size={16} />
                        <strong>
                          {formatIstDate(reqItem.startsAt)} – {formatIstDate(reqItem.endsAt)}
                        </strong>
                        <span className={`session-tag ${badge.cls}`}>{badge.label}</span>
                        <span className="session-tag next">{LEAVE_TYPE_LABEL[reqItem.type] || reqItem.type || 'Personal Leave'}</span>
                      </div>
                      <p style={{ margin: '4px 0 0', color: '#4a6353', fontSize: '0.9375rem' }}>{reqItem.reason}</p>
                      {reqItem.affectedSessions?.length > 0 && (
                        <div style={{ marginTop: 8, fontSize: '0.8125rem', color: '#5d7465' }}>
                          <strong>Affected sessions ({reqItem.affectedSessions.length}):</strong>{' '}
                          {reqItem.affectedSessions
                            .map((s) => `${s.batch?.name} (${formatIstDateTime(s.scheduledStart)})${s.substituteCoach && s.coachId !== reqItem.coachId ? ` — Sub: ${s.substituteCoach.firstName} ${s.substituteCoach.lastName}` : ''}`)
                            .join(', ')}
                        </div>
                      )}
                      {reqItem.reviewNote && (
                        <p style={{ margin: '6px 0 0', color: '#6b8273', fontSize: '0.875rem' }}>
                          Admin remark: {reqItem.reviewNote}
                        </p>
                      )}
                    </div>
                    {reqItem.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => handleCancel(reqItem.id)}
                        style={{
                          border: '1px solid #e5c9c5',
                          background: '#fff6f5',
                          color: '#a82e22',
                          borderRadius: 6,
                          padding: '6px 12px',
                          fontSize: '0.8125rem',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <XCircle size={14} /> Cancel
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
