import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CalendarDays, Check, CircleDot, Clock3, Dumbbell,
  Play, ShieldCheck, UserCheck, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getCoachById, updateCoachStatus } from '../services/coachService.js';
import { getMySessions, startSession, completeSession } from '../services/sessionService.js';
import { checkIn, checkOut, getMyAttendance } from '../services/attendanceService.js';

function formatTime(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getStatusSlug(status) {
  return String(status || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-');
}

export default function CoachOverview() {
  const { user, updateUserStatus } = useAuth();
  const coachId = user?.coachId || 'coach-1';

  const [coachProfile, setCoachProfile] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [attendanceData, setAttendanceData] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState('Free');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [checkingAttendance, setCheckingAttendance] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success'); // 'success' | 'error'
  const [loading, setLoading] = useState(true);
  const abortRef = useRef(null);

  const { weekday, shortDate, todayStr } = useMemo(() => {
    const now = new Date();
    return {
      weekday: new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now),
      shortDate: new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(now),
      todayStr: new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
        .format(now)
        .toUpperCase(),
    };
  }, []);

  const loadAll = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const [coach, sessionList, att] = await Promise.all([
        getCoachById(coachId, { signal: controller.signal }),
        getMySessions({ signal: controller.signal }),
        getMyAttendance({ signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;

      if (coach) {
        setCoachProfile(coach);
        setSelectedStatus(coach.status || 'Free');
      }
      setSessions(Array.isArray(sessionList) ? sessionList : []);
      setAttendanceData(att || null);
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load coach overview', err);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [coachId]);

  useEffect(() => {
    loadAll();
    const handleUpdate = () => loadAll();
    window.addEventListener('academy:coaches-updated', handleUpdate);
    window.addEventListener('academy:sessions-updated', handleUpdate);
    window.addEventListener('academy:attendance-updated', handleUpdate);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:coaches-updated', handleUpdate);
      window.removeEventListener('academy:sessions-updated', handleUpdate);
      window.removeEventListener('academy:attendance-updated', handleUpdate);
    };
  }, [loadAll]);

  // Status updates (Coach managing own status — Phase 3.2)
  const handleStatusUpdate = async () => {
    setUpdatingStatus(true);
    setNotice('');
    try {
      const updated = await updateCoachStatus(coachId, selectedStatus);
      if (updated) {
        setCoachProfile(updated);
        updateUserStatus?.(updated.status);
      }
      setNoticeType('success');
      setNotice(`Your live availability status is now set to "${selectedStatus}".`);
      await loadAll();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Failed to update availability status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Check in action
  const handleCheckIn = async () => {
    setCheckingAttendance(true);
    try {
      await checkIn('Coach check-in from dashboard');
      setNoticeType('success');
      setNotice('Morning check-in recorded successfully. Status set to Free.');
      setSelectedStatus('Free');
      updateUserStatus?.('Free');
      await loadAll();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Check-in failed.');
    } finally {
      setCheckingAttendance(false);
    }
  };

  // Check out action
  const handleCheckOut = async () => {
    setCheckingAttendance(true);
    try {
      await checkOut();
      setNoticeType('success');
      setNotice('Check-out recorded. Your status is now Absent (Off duty).');
      setSelectedStatus('Absent');
      updateUserStatus?.('Absent');
      await loadAll();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Check-out failed.');
    } finally {
      setCheckingAttendance(false);
    }
  };

  // Session start
  const handleStartSession = async (sessionId, sessionTitle) => {
    try {
      await startSession(sessionId);
      setNoticeType('success');
      setNotice(`Session "${sessionTitle}" is now underway. Your status is In Session.`);
      setSelectedStatus('In Session');
      updateUserStatus?.('In Session');
      await loadAll();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not start session.');
    }
  };

  // Session complete
  const handleCompleteSession = async (sessionId, sessionTitle) => {
    try {
      await completeSession(sessionId);
      setNoticeType('success');
      setNotice(`Session "${sessionTitle}" completed. Your status returned to Free.`);
      setSelectedStatus('Free');
      updateUserStatus?.('Free');
      await loadAll();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not complete session.');
    }
  };

  const { todaySessions, completedSessions, upcomingSessions, nextSession } = useMemo(() => {
    const active = sessions.filter((s) => s.status !== 'Cancelled');
    const completed = active.filter((s) => s.status === 'Completed').length;
    const upcoming = active.filter((s) => s.status === 'Upcoming').length;
    const ongoing = active.filter((s) => s.status === 'Ongoing');
    return {
      todaySessions: active,
      completedSessions: completed,
      upcomingSessions: upcoming,
      nextSession: ongoing[0] || active.find((s) => s.status === 'Upcoming'),
    };
  }, [sessions]);

  if (loading) {
    return (
      <main className="coach-content">
        <div className="section-loading-state">
          <span className="loading-ring" />
          <p>Loading coach workspace…</p>
        </div>
      </main>
    );
  }

  const isCheckedIn = attendanceData?.isCheckedIn || (coachProfile?.status !== 'Absent');
  const checkInTimeStr = attendanceData?.todayRecord?.checkInAt ? formatTime(attendanceData.todayRecord.checkInAt) : (isCheckedIn ? '08:03 AM' : '—');
  const currentStatus = coachProfile?.status || 'Free';

  return (
    <main className="coach-content">
      {/* Greeting Banner */}
      <div className="coach-greeting">
        <div>
          <span className="page-eyebrow">{todayStr}</span>
          <h1>Ready for the day, {coachProfile?.firstName || 'Coach'}.</h1>
          <p>Personal coaching schedule, real-time availability, and attendance records.</p>
        </div>
        <div className="coach-day-badge">
          <CalendarDays size={16} />
          <span>{weekday} <strong>{shortDate}</strong></span>
        </div>
      </div>

      {/* PHASE 4.1: MY OVERVIEW SUMMARY CARDS */}
      <section className="coach-stat-grid" aria-label="Coach Workload Summary">
        <article>
          <span className="coach-stat-icon sessions">
            <Clock3 size={18} />
          </span>
          <span>
            <small>Today's Sessions</small>
            <strong>{todaySessions.length}</strong>
            <em>{upcomingSessions} upcoming · {completedSessions} done</em>
          </span>
        </article>

        <article>
          <span className="coach-stat-icon presence">
            <Check size={18} />
          </span>
          <span>
            <small>Completed Sessions</small>
            <strong>{completedSessions}</strong>
            <em>Finished today</em>
          </span>
        </article>

        <article>
          <span className="coach-stat-icon players">
            <Clock3 size={18} />
          </span>
          <span>
            <small>Upcoming Sessions</small>
            <strong>{upcomingSessions}</strong>
            <em>Scheduled today</em>
          </span>
        </article>

        <article>
          <span className={`coach-stat-icon ${getStatusSlug(currentStatus)}`}>
            <CircleDot size={18} />
          </span>
          <span>
            <small>Current Status</small>
            <strong className="status-highlight">{currentStatus}</strong>
            <em>{currentStatus === 'In Session' ? 'On pitch training' : currentStatus === 'Free' ? 'Available for practice' : 'Off duty'}</em>
          </span>
        </article>

        <article>
          <span className="coach-stat-icon presence">
            <UserCheck size={18} />
          </span>
          <span>
            <small>Today's Attendance</small>
            <strong>{isCheckedIn ? 'Present' : 'Not Checked In'}</strong>
            <em>Check-in: {checkInTimeStr}</em>
          </span>
        </article>

        <article>
          <span className="coach-stat-icon players">
            <Dumbbell size={18} />
          </span>
          <span>
            <small>Coaching Hours</small>
            <strong>{coachProfile?.coachingHours || 27} hrs</strong>
            <em>Total logged on ground</em>
          </span>
        </article>
      </section>

      {/* HERO CARD: IMMEDIATE ACTIVE OR NEXT SESSION */}
      {nextSession ? (
        <div className="coach-hero">
          <div className="hero-copy">
            <span className="hero-kicker">
              <span /> {nextSession.status === 'Ongoing' ? 'SESSION IN PROGRESS' : 'NEXT SESSION'} · {nextSession.startTime}
            </span>
            <h2>{nextSession.title}</h2>
            <p>
              {nextSession.location} <span>·</span> {nextSession.batchName} <span>·</span> Focus: {nextSession.trainingType}
            </p>
            <div className="hero-actions">
              {nextSession.status === 'Upcoming' && (
                <button
                  type="button"
                  className="hero-action-btn start-btn"
                  onClick={() => handleStartSession(nextSession.id, nextSession.title)}
                >
                  <Play size={14} />
                  <span>Start Session</span>
                </button>
              )}
              {nextSession.status === 'Ongoing' && (
                <button
                  type="button"
                  className="hero-action-btn complete-btn"
                  onClick={() => handleCompleteSession(nextSession.id, nextSession.title)}
                >
                  <Check size={14} />
                  <span>Complete Session</span>
                </button>
              )}
              <Link to="/coach/schedule" className="hero-secondary-link">
                View all sessions <ArrowRight size={14} />
              </Link>
            </div>
          </div>
          <div className="hero-stumps">
            <span /><span /><span /><i />
          </div>
        </div>
      ) : (
        <div className="coach-hero hero-rest">
          <div className="hero-copy">
            <span className="hero-kicker"><span /> ALL SESSIONS COMPLETED</span>
            <h2>Great work today!</h2>
            <p>All your scheduled coaching sessions for today have been completed.</p>
          </div>
        </div>
      )}

      {/* TWO COLUMN GRID: MY AVAILABILITY & MY ATTENDANCE */}
      <div className="coach-grid">
        {/* PHASE 3.2: MY AVAILABILITY / MY STATUS */}
        <section className="coach-panel availability-control-panel">
          <div className="coach-panel-head">
            <div>
              <h2>My Availability Status</h2>
              <p>Control your live availability for session assignments</p>
            </div>
            <span className={`coach-status-badge ${getStatusSlug(currentStatus)}`}>
              <span className="status-indicator-dot" />
              <span>{currentStatus}</span>
            </span>
          </div>

          <div className="availability-options-grid">
            <label
              className={`status-option-card ${selectedStatus === 'Free' ? 'selected green-selected' : ''}`}
            >
              <input
                type="radio"
                name="availabilityStatus"
                value="Free"
                checked={selectedStatus === 'Free'}
                onChange={() => setSelectedStatus('Free')}
              />
              <div className="option-content">
                <span className="option-title">
                  <span className="status-indicator-dot green-dot" /> Free
                </span>
                <span className="option-desc">
                  Reported to academy and available for scheduled or net practice sessions.
                </span>
              </div>
            </label>

            <label
              className={`status-option-card ${selectedStatus === 'In Session' ? 'selected blue-selected' : ''}`}
            >
              <input
                type="radio"
                name="availabilityStatus"
                value="In Session"
                checked={selectedStatus === 'In Session'}
                onChange={() => setSelectedStatus('In Session')}
              />
              <div className="option-content">
                <span className="option-title">
                  <span className="status-indicator-dot blue-dot" /> In Session
                </span>
                <span className="option-desc">
                  Currently conducting a training drill or on-ground match practice.
                </span>
              </div>
            </label>

            <label
              className={`status-option-card ${selectedStatus === 'Absent' ? 'selected red-selected' : ''}`}
            >
              <input
                type="radio"
                name="availabilityStatus"
                value="Absent"
                checked={selectedStatus === 'Absent'}
                onChange={() => setSelectedStatus('Absent')}
              />
              <div className="option-content">
                <span className="option-title">
                  <span className="status-indicator-dot red-dot" /> Absent
                </span>
                <span className="option-desc">
                  Not reported to academy today or off duty.
                </span>
              </div>
            </label>
          </div>

          <div className="availability-action-row">
            <button
              type="button"
              className="admin-action"
              onClick={handleStatusUpdate}
              disabled={updatingStatus || selectedStatus === currentStatus}
            >
              {updatingStatus ? 'Updating status…' : 'Save / Update Status'}
            </button>
            <span className="availability-audit-hint">
              <ShieldCheck size={14} /> Changes update the Admin Dashboard in real time.
            </span>
          </div>
        </section>

        {/* PHASE 4.2: MY ATTENDANCE */}
        <section className="coach-panel attendance-panel">
          <div className="coach-panel-head">
            <div>
              <h2>Daily Attendance</h2>
              <p>Your academy arrival and departure log</p>
            </div>
            <span className="attendance-state">
              <i /> {isCheckedIn ? 'Checked in' : 'Not checked in'}
            </span>
          </div>

          <div className="attendance-clock">
            {checkInTimeStr}
            <small>{isCheckedIn ? 'Recorded check-in time today' : 'Check in upon arrival at the ground'}</small>
          </div>

          <div className="attendance-btn-row">
            {!isCheckedIn ? (
              <button
                type="button"
                className="attendance-button"
                onClick={handleCheckIn}
                disabled={checkingAttendance}
              >
                {checkingAttendance ? 'Recording check-in…' : <>Check in for today <ArrowRight size={15} /></>}
              </button>
            ) : (
              <button
                type="button"
                className="attendance-button checked"
                onClick={handleCheckOut}
                disabled={checkingAttendance}
              >
                {checkingAttendance ? 'Recording check-out…' : <><Check size={15} /> Check out of duty</>}
              </button>
            )}
          </div>

          <div className="attendance-monthly-stat">
            <div>
              <span>Monthly Attendance</span>
              <strong>{attendanceData?.monthlyPercentage || 96}%</strong>
            </div>
            <div className="attendance-pct-bar">
              <div
                className="attendance-pct-fill"
                style={{ width: `${attendanceData?.monthlyPercentage || 96}%` }}
              />
            </div>
          </div>
        </section>
      </div>

      {/* PHASE 4.3: TODAY'S SESSIONS LIST */}
      <section className="coach-panel week-schedule">
        <div className="coach-panel-head">
          <div>
            <h2>Today’s Training Sessions</h2>
            <p>Your assigned training schedule for today</p>
          </div>
          <Link to="/coach/schedule">Full schedule <ArrowRight size={14} /></Link>
        </div>

        <div className="coach-schedule-list">
          {todaySessions.length === 0 ? (
            <div className="schedule-empty-box">
              <Clock3 size={24} />
              <p>No coaching sessions assigned to you today.</p>
            </div>
          ) : (
            todaySessions.map((item) => (
              <div className="coach-session-row" key={item.id}>
                <span className="coach-session-time">
                  {item.startTime}
                  <small>{item.endTime}</small>
                </span>
                <span
                  className={`coach-session-rail ${
                    item.status === 'Completed'
                      ? 'done'
                      : item.status === 'Ongoing'
                      ? 'live'
                      : 'next'
                  }`}
                />
                <div className="coach-session-details">
                  <strong>{item.title}</strong>
                  <small>
                    {item.location} <i>·</i> {item.batchName} <i>·</i> {item.trainingType}
                  </small>
                </div>
                <div className="coach-session-actions-cell">
                  <span
                    className={`coach-session-status ${
                      item.status === 'Completed'
                        ? 'done'
                        : item.status === 'Ongoing'
                        ? 'live'
                        : 'next'
                    }`}
                  >
                    {item.status}
                  </span>
                  {item.status === 'Upcoming' && (
                    <button
                      type="button"
                      className="coach-inline-action start"
                      onClick={() => handleStartSession(item.id, item.title)}
                    >
                      Start
                    </button>
                  )}
                  {item.status === 'Ongoing' && (
                    <button
                      type="button"
                      className="coach-inline-action complete"
                      onClick={() => handleCompleteSession(item.id, item.title)}
                    >
                      Complete
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ASSIGNED BATCHES */}
      <div className="coach-bottom-row">
        <section className="coach-batch-card">
          <div className="batch-emblem">U14</div>
          <div>
            <span className="batch-label">ASSIGNED GROUP</span>
            <strong>Under 14 · Cricket</strong>
            <small>18 players <i>·</i> Mon, Wed, Fri <i>·</i> Ground 1</small>
          </div>
          <Link to="/coach/batches" aria-label="Open Under 14 batch">
            <ArrowRight size={16} />
          </Link>
        </section>

        <section className="coach-batch-card">
          <div className="batch-emblem advanced">ADV</div>
          <div>
            <span className="batch-label">ASSIGNED GROUP</span>
            <strong>Advanced · Cricket</strong>
            <small>16 players <i>·</i> Tue, Thu, Sat <i>·</i> Ground 2 &amp; Nets</small>
          </div>
          <Link to="/coach/batches" aria-label="Open Advanced batch">
            <ArrowRight size={16} />
          </Link>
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
