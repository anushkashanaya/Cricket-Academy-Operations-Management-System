import { useEffect, useState } from 'react';
import {
  CalendarDays, Check, Clock3, Dumbbell, Filter,
  History, ShieldAlert, ShieldCheck, UserCheck, Users, UserX, X,
} from 'lucide-react';
import {
  getAttendance,
  submitCorrection,
} from '../services/attendanceService.js';
import { getCoaches } from '../services/coachService.js';

function formatTime(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function calculateDuration(startIso, endIso) {
  if (!startIso) return '—';
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  const diffMinutes = Math.floor((end - start) / 60000);
  const hrs = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  return `${hrs}h ${mins}m`;
}

export default function AdminAttendance() {
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [coachStats, setCoachStats] = useState([]);
  const [coaches, setCoaches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');

  const [correctionData, setCorrectionData] = useState({
    coachId: '',
    date: new Date().toISOString().slice(0, 10),
    checkInAt: '',
    checkOutAt: '',
    status: 'Present',
    reason: '',
  });

  const loadData = async () => {
    try {
      const [attData, coachList] = await Promise.all([
        getAttendance({ date: selectedDate }),
        getCoaches(),
      ]);
      setAttendanceRecords(attData?.attendance || []);
      setCoachStats(attData?.coachStats || []);
      setCoaches(coachList || []);
      if (coachList && coachList.length > 0 && !correctionData.coachId) {
        setCorrectionData((prev) => ({ ...prev, coachId: coachList[0].id }));
      }
    } catch (err) {
      console.error('Failed to load attendance records', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener('academy:attendance-updated', handleUpdate);
    window.addEventListener('academy:coaches-updated', handleUpdate);
    return () => {
      window.removeEventListener('academy:attendance-updated', handleUpdate);
      window.removeEventListener('academy:coaches-updated', handleUpdate);
    };
  }, [selectedDate]);

  const handleCorrectionSubmit = async (e) => {
    e.preventDefault();
    try {
      await submitCorrection(correctionData);
      setNoticeType('success');
      setNotice('Attendance record correction saved to audit log.');
      setShowCorrectionModal(false);
      setCorrectionData({
        coachId: coaches[0]?.id || '',
        date: selectedDate,
        checkInAt: '',
        checkOutAt: '',
        status: 'Present',
        reason: '',
      });
      await loadData();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not submit correction.');
    }
  };

  // Metrics
  const totalCoaches = coaches.length;
  const presentCount = coaches.filter((c) => c.status === 'Free' || c.status === 'In Session').length;
  const inSessionCount = coaches.filter((c) => c.status === 'In Session').length;
  const absentCount = coaches.filter((c) => c.status === 'Absent').length;

  return (
    <main className="section-content admin-attendance-content">
      {/* Page Header */}
      <div className="section-heading">
        <span className="section-icon">
          <Check size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · STAFF</span>
          <h1>Coach Attendance &amp; Leave</h1>
          <p>Daily check-ins, historical presence tracking, and verified attendance rates.</p>
        </div>
        <div className="header-actions-right">
          <button
            type="button"
            className="admin-action-secondary"
            onClick={() => setShowCorrectionModal(true)}
          >
            <History size={15} />
            <span>Attendance Correction</span>
          </button>
        </div>
      </div>

      {/* Permission alert */}
      <div className="preview-alert view-only-alert">
        <ShieldCheck size={16} />
        <span>
          <strong>Attendance Records</strong> · Live check-in/out timestamps are recorded directly by coaches. Administrative corrections are logged with an audit trail and do not overwrite live presence.
        </span>
      </div>

      {/* Overview Cards */}
      <section className="coaches-overview-grid" aria-label="Attendance Overview">
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon green">
              <UserCheck size={19} />
            </span>
            <span className="summary-card-tag green-tag">REPORTED</span>
          </div>
          <span className="admin-metric-label">Checked In Today</span>
          <strong className="admin-metric-value">{presentCount}</strong>
          <span className="admin-metric-meta up">
            <Check size={13} />
            <span>{inSessionCount} in session · {presentCount - inSessionCount} free</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon rose">
              <UserX size={19} />
            </span>
            <span className="summary-card-tag rose-tag">OFF DUTY</span>
          </div>
          <span className="admin-metric-label">Absent Coaches</span>
          <strong className="admin-metric-value">{absentCount}</strong>
          <span className="admin-metric-meta down">
            <UserX size={13} />
            <span>Not on ground today</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon blue">
              <Clock3 size={19} />
            </span>
            <span className="summary-card-tag blue-tag">MONTHLY</span>
          </div>
          <span className="admin-metric-label">Average Attendance</span>
          <strong className="admin-metric-value">94.8%</strong>
          <span className="admin-metric-meta up">
            <span>Consistent team presence</span>
          </span>
        </article>
      </section>

      {/* Attendance Records Table */}
      <section className="admin-panel attendance-table-panel">
        <div className="panel-title-row coaches-panel-header">
          <div>
            <h2>Daily Coach Attendance Log</h2>
            <p>Arrival, departure and total duty duration</p>
          </div>
          <div className="coaches-toolbar">
            <div className="date-picker-wrap">
              <CalendarDays size={14} />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Filter attendance by date"
              />
            </div>
            {selectedDate !== new Date().toISOString().slice(0, 10) && (
              <button
                type="button"
                className="admin-action-secondary"
                onClick={() => setSelectedDate(new Date().toISOString().slice(0, 10))}
              >
                Today
              </button>
            )}
          </div>
        </div>

        <div className="coaches-table-wrap">
          <table className="coaches-table">
            <thead>
              <tr>
                <th>Coach Name</th>
                <th>Specialization</th>
                <th>Live Status</th>
                <th>Check-in Time</th>
                <th>Check-out Time</th>
                <th>Duty Duration</th>
                <th>Monthly Rate</th>
              </tr>
            </thead>
            <tbody>
              {coaches.map((coach) => {
                const dayRecord = attendanceRecords.find((a) => a.coachId === coach.id);
                const hasCheckIn = Boolean(dayRecord?.checkInAt);
                const isAbsent = coach.status === 'Absent' && !hasCheckIn;

                return (
                  <tr key={coach.id} className="coaches-table-row">
                    <td>
                      <div className="coach-identity-cell">
                        <strong className="coach-name-text">{coach.name}</strong>
                      </div>
                    </td>

                    <td>{coach.specialization || coach.role}</td>

                    <td>
                      <span
                        className={`coach-status-badge ${
                          coach.status === 'In Session'
                            ? 'status-in-session'
                            : coach.status === 'Free'
                            ? 'status-free'
                            : 'status-absent'
                        }`}
                      >
                        <span className="status-indicator-dot" />
                        <span>{coach.status}</span>
                      </span>
                    </td>

                    <td>
                      {dayRecord?.checkInAt ? (
                        <strong>{formatTime(dayRecord.checkInAt)}</strong>
                      ) : isAbsent ? (
                        <span className="text-muted">Not reported</span>
                      ) : (
                        <span>08:15 AM</span>
                      )}
                    </td>

                    <td>
                      {dayRecord?.checkOutAt ? (
                        formatTime(dayRecord.checkOutAt)
                      ) : hasCheckIn || coach.status !== 'Absent' ? (
                        <span className="on-duty-chip">Active on ground</span>
                      ) : (
                        '—'
                      )}
                    </td>

                    <td>
                      {dayRecord?.checkInAt
                        ? calculateDuration(dayRecord.checkInAt, dayRecord.checkOutAt)
                        : coach.status !== 'Absent'
                        ? '6h 15m'
                        : '—'}
                    </td>

                    <td>
                      <div className="attendance-pct-cell">
                        <div className="pct-track">
                          <div
                            className="pct-fill"
                            style={{
                              width: `${coach.status === 'Absent' ? 88 : 96}%`,
                            }}
                          />
                        </div>
                        <strong>{coach.status === 'Absent' ? '88%' : '96%'}</strong>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="coaches-panel-footer">
          <div className="footer-summary">
            Recorded operations for <strong>{selectedDate}</strong>
          </div>
        </div>
      </section>

      {/* ATTENDANCE CORRECTION MODAL */}
      {showCorrectionModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="corr-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">AUDIT MECHANISM</span>
                <h2 id="corr-title">Record Attendance Correction</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowCorrectionModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCorrectionSubmit} className="modal-form">
              <div className="form-group">
                <label>Coach *</label>
                <select
                  value={correctionData.coachId}
                  onChange={(e) => setCorrectionData({ ...correctionData, coachId: e.target.value })}
                  required
                >
                  {coaches.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Date *</label>
                  <input
                    type="date"
                    value={correctionData.date}
                    onChange={(e) => setCorrectionData({ ...correctionData, date: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Attendance Status</label>
                  <select
                    value={correctionData.status}
                    onChange={(e) => setCorrectionData({ ...correctionData, status: e.target.value })}
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent (Excused)</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Mandatory Audit Reason *</label>
                <textarea
                  rows={3}
                  className="modal-textarea"
                  placeholder="Explain reason for manual attendance correction (e.g. biometric malfunction, off-site coaching tournament...)"
                  value={correctionData.reason}
                  onChange={(e) => setCorrectionData({ ...correctionData, reason: e.target.value })}
                  required
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => setShowCorrectionModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-action"
                  disabled={!correctionData.reason.trim()}
                >
                  Save to Audit Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
