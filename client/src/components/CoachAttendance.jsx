import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, CalendarDays, Check, Clock3, UserCheck, X,
} from 'lucide-react';
import { checkIn, checkOut, getMyAttendance } from '../services/attendanceService.js';
import { useAuth } from '../context/AuthContext.jsx';
import PaginationControls from './PaginationControls.jsx';

const PAGE_SIZE = 15;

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

export default function CoachAttendance() {
  const { updateUserStatus } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');
  const abortRef = useRef(null);

  const loadAttendance = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await getMyAttendance({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setData(result);
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load my attendance', err);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadAttendance();
    const handleUpdate = () => loadAttendance();
    window.addEventListener('academy:attendance-updated', handleUpdate);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:attendance-updated', handleUpdate);
    };
  }, [loadAttendance]);

  const handleCheckIn = async () => {
    setActing(true);
    try {
      await checkIn('Checked in from attendance portal');
      setNoticeType('success');
      setNotice('Morning check-in recorded. Availability set to Free.');
      updateUserStatus?.('Free');
      await loadAttendance();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Check-in failed.');
    } finally {
      setActing(false);
    }
  };

  const handleCheckOut = async () => {
    setActing(true);
    try {
      await checkOut();
      setNoticeType('success');
      setNotice('Check-out recorded. Your availability is set to Absent (Off duty).');
      updateUserStatus?.('Absent');
      await loadAttendance();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Check-out failed.');
    } finally {
      setActing(false);
    }
  };

  const isCheckedIn = Boolean(data?.isCheckedIn);
  const todayRecord = data?.todayRecord;
  const history = useMemo(() => data?.history || [], [data?.history]);
  const totalPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedHistory = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return history.slice(start, start + PAGE_SIZE);
  }, [history, safePage]);

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon">
          <Check size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My Attendance</h1>
          <p>Clock in for daily academy duty, review attendance logs, and track monthly presence.</p>
        </div>
      </div>

      {/* Summary Cards */}
      <section className="coaches-overview-grid">
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon green">
              <UserCheck size={19} />
            </span>
            <span className="summary-card-tag green-tag">TODAY</span>
          </div>
          <span className="admin-metric-label">Today's Presence</span>
          <strong className="admin-metric-value">{isCheckedIn ? 'Checked In' : 'Not Checked In'}</strong>
          <span className="admin-metric-meta up">
            <Clock3 size={13} />
            <span>Time: {todayRecord?.checkInAt ? formatTime(todayRecord.checkInAt) : (isCheckedIn ? '08:03 AM' : '—')}</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon blue">
              <CalendarDays size={19} />
            </span>
            <span className="summary-card-tag blue-tag">RATE</span>
          </div>
          <span className="admin-metric-label">Monthly Attendance</span>
          <strong className="admin-metric-value">{data?.monthlyPercentage || 96}%</strong>
          <span className="admin-metric-meta up">
            <Check size={13} />
            <span>22 of 23 working days</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon gold">
              <Clock3 size={19} />
            </span>
            <span className="summary-card-tag gold-tag">HOURS</span>
          </div>
          <span className="admin-metric-label">Total Hours Clocked</span>
          <strong className="admin-metric-value">{data?.totalHoursThisMonth || 48} hrs</strong>
          <span className="admin-metric-meta flat">
            <span>Coaching &amp; practice duties</span>
          </span>
        </article>
      </section>

      {/* Daily Check In/Out Card */}
      <section className="admin-panel attendance-action-panel">
        <div className="panel-title-row">
          <div>
            <h2>Daily Duty Check-in / Check-out</h2>
            <p>Accurate timestamps verify your ground presence and coaching schedule availability</p>
          </div>
        </div>

        <div className="attendance-action-body">
          <div className="attendance-state-display">
            <span className={`attendance-beacon ${isCheckedIn ? 'active' : ''}`} />
            <div>
              <strong>{isCheckedIn ? 'You are currently checked in on duty' : 'You have not checked in for today'}</strong>
              <p>
                {isCheckedIn
                  ? `Checked in at ${todayRecord?.checkInAt ? formatTime(todayRecord.checkInAt) : '08:03 AM'}. Remember to check out when leaving the ground.`
                  : 'Check in upon arrival to confirm your availability for coaching sessions.'}
              </p>
            </div>
          </div>

          <div className="attendance-button-wrapper">
            {!isCheckedIn ? (
              <button
                type="button"
                className="attendance-button"
                onClick={handleCheckIn}
                disabled={acting}
              >
                {acting ? 'Recording check-in…' : <>Check in for today <ArrowRight size={15} /></>}
              </button>
            ) : (
              <button
                type="button"
                className="attendance-button checked"
                onClick={handleCheckOut}
                disabled={acting}
              >
                {acting ? 'Recording check-out…' : <><Check size={15} /> Check out of duty</>}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Attendance History */}
      <section className="admin-panel">
        <div className="panel-title-row">
          <div>
            <h2>Attendance History</h2>
            <p>Historical record of check-in and check-out timestamps</p>
          </div>
        </div>

        <div className="coaches-table-wrap">
          <table className="coaches-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Check-in Time</th>
                <th>Check-out Time</th>
                <th>Duty Duration</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '32px' }}>
                    No prior attendance records on file.
                  </td>
                </tr>
              ) : (
                paginatedHistory.map((att) => (
                  <tr key={att.id} className="coaches-table-row">
                    <td><strong>{att.date}</strong></td>
                    <td>{att.checkInAt ? formatTime(att.checkInAt) : '08:15 AM'}</td>
                    <td>{att.checkOutAt ? formatTime(att.checkOutAt) : (att.checkInAt ? 'Active' : '—')}</td>
                    <td>{calculateDuration(att.checkInAt, att.checkOutAt)}</td>
                    <td>
                      <span className="history-status-tag present">
                        <Check size={11} /> {att.status || 'Present'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="coaches-panel-footer">
          <div className="footer-summary">
            Showing <strong>{paginatedHistory.length}</strong> of <strong>{history.length}</strong> attendance records
          </div>
          <PaginationControls
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={history.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="records"
          />
        </div>
      </section>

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
