import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Check, Clock3, UserCheck } from 'lucide-react';
import api from '../services/api.js';

export default function CoachOverviewPage() {
  const [sessions, setSessions] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [sessRes, attRes, leaveRes] = await Promise.all([
        api.get('/sessions'),
        api.get('/attendance'),
        api.get('/leave/my'),
      ]);
      setSessions(sessRes.data.sessions ?? []);
      setAttendanceRecords(attRes.data.records ?? []);
      setLeaveRequests(leaveRes.data.requests ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load coach overview.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayRecord = attendanceRecords.find((r) => r.checkInAt && new Date(r.checkInAt).toISOString().slice(0, 10) === todayStr);
  const isCheckedIn = Boolean(todayRecord && !todayRecord.checkOutAt);

  async function handleCheckIn() {
    setActing(true);
    setError('');
    try {
      await api.post('/attendance/check-in', {});
      setNotice('Checked in for today.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Check-in failed.');
    } finally {
      setActing(false);
    }
  }

  async function handleCheckOut() {
    setActing(true);
    setError('');
    try {
      await api.post('/attendance/check-out', {});
      setNotice('Checked out for today.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Check-out failed.');
    } finally {
      setActing(false);
    }
  }

  const upcomingSessions = sessions.filter((s) => s.status === 'SCHEDULED' || s.status === 'RESCHEDULED');
  const nextSession = upcomingSessions[0] ?? null;
  const substituteDuties = upcomingSessions.filter((s) => Boolean(s.substituteCoachId));
  const pendingLeaves = leaveRequests.filter((l) => l.status === 'PENDING').length;

  return (
    <main className="coach-content">
      <div className="coach-greeting">
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>Ready for the day, Coach.</h1>
          <p>Your next session, daily check-in, and substitute duties from MySQL.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <p style={{ color: '#6b8273' }}>Loading workspace…</p>
      ) : (
        <>
          <div className="coach-hero">
            <div className="hero-copy">
              <span className="hero-kicker"><span /> NEXT SESSION</span>
              <h2>{nextSession ? nextSession.batch?.name : 'No upcoming sessions scheduled'}</h2>
              <p>
                {nextSession
                  ? `${new Date(nextSession.scheduledStart).toLocaleString()} · ${nextSession.substituteCoachId ? 'Substitute Duty' : 'Regular Batch'}`
                  : 'Check your full schedule for completed or future sessions.'}
              </p>
              <Link to="/coach/schedule" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 16, color: '#fff', textDecoration: 'none', fontWeight: 600 }}>
                Open My Schedule <ArrowRight size={15} />
              </Link>
            </div>
          </div>

          <section className="coach-stat-grid">
            <article>
              <span className="coach-stat-icon players"><CalendarDays size={18} /></span>
              <span>
                <small>Upcoming sessions</small>
                <strong>{upcomingSessions.length}</strong>
                <em>{substituteDuties.length} substitute</em>
              </span>
            </article>
            <article>
              <span className="coach-stat-icon sessions"><Clock3 size={18} /></span>
              <span>
                <small>Pending leaves</small>
                <strong>{pendingLeaves}</strong>
                <em><Link to="/coach/leave" style={{ color: 'inherit' }}>View</Link></em>
              </span>
            </article>
            <article>
              <span className="coach-stat-icon presence"><Check size={18} /></span>
              <span>
                <small>Today&apos;s attendance</small>
                <strong>{isCheckedIn ? 'In' : todayRecord?.checkOutAt ? 'Done' : 'Out'}</strong>
                <em>{todayRecord?.checkInAt ? new Date(todayRecord.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Not checked in'}</em>
              </span>
            </article>
          </section>

          <div className="coach-grid">
            <section className="coach-panel" style={{ padding: 24 }}>
              <div className="panel-title-row" style={{ padding: '0 0 14px' }}>
                <div>
                  <h2>Substitute duties</h2>
                  <p>Sessions assigned to you as a substitute coach</p>
                </div>
                <Link to="/coach/schedule">Schedule <ArrowRight size={14} /></Link>
              </div>
              {substituteDuties.length === 0 ? (
                <p style={{ color: '#6b8273', margin: 0 }}>No active substitute duties assigned.</p>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {substituteDuties.map((s) => (
                    <div key={s.id} style={{ border: '1px solid #e5ede7', borderRadius: 8, padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong>{s.batch?.name}</strong>
                        <div style={{ fontSize: '0.8125rem', color: '#5d7465' }}>{new Date(s.scheduledStart).toLocaleString()}</div>
                      </div>
                      <span className="session-tag live"><UserCheck size={13} style={{ display: 'inline', marginRight: 4 }} />Substitute</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="coach-panel attendance-panel" style={{ padding: 24 }}>
              <div className="panel-title-row" style={{ padding: '0 0 12px' }}>
                <div>
                  <h2>Attendance</h2>
                  <p>Daily academy check-in</p>
                </div>
              </div>
              {!todayRecord ? (
                <button type="button" className="attendance-button" style={{ width: '100%', margin: 0 }} disabled={acting} onClick={handleCheckIn}>
                  Check in for today <ArrowRight size={15} />
                </button>
              ) : !todayRecord.checkOutAt ? (
                <button type="button" className="attendance-button checked" style={{ width: '100%', margin: 0 }} disabled={acting} onClick={handleCheckOut}>
                  <Check size={15} /> Checked in · Check out
                </button>
              ) : (
                <div className="session-tag done" style={{ textAlign: 'center', padding: 12 }}>
                  Completed today ({new Date(todayRecord.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – {new Date(todayRecord.checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
