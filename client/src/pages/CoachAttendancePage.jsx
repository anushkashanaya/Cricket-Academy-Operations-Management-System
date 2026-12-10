import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Clock3 } from 'lucide-react';
import api from '../services/api.js';
import { formatIstTime, getIstDateKey, getIstMonthKey } from '../utils/ist.js';

function formatHours(checkInAt, checkOutAt) {
  if (!checkInAt || !checkOutAt) return null;
  const mins = Math.max(0, Math.floor((new Date(checkOutAt) - new Date(checkInAt)) / 60000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export default function CoachAttendancePage() {
  const [month, setMonth] = useState(() => getIstMonthKey());
  const [records, setRecords] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [completedSessions, setCompletedSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadRecords() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/attendance');
      setRecords(data.records ?? []);
      setLeaves(data.leaves ?? []);
      setCompletedSessions(data.completedSessions ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load attendance.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecords();
  }, []);

  const todayStr = getIstDateKey();
  const todayRecord = records.find((r) => r.checkInAt && getIstDateKey(r.checkInAt) === todayStr);

  async function handleCheckIn() {
    setActing(true);
    setError('');
    try {
      await api.post('/attendance/check-in', {});
      setNotice('Checked in for today.');
      await loadRecords();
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
      await loadRecords();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Check-out failed.');
    } finally {
      setActing(false);
    }
  }

  const monthRecords = useMemo(() => {
    return records.filter((r) => r.checkInAt && getIstMonthKey(r.checkInAt) === month);
  }, [records, month]);

  const totalHours = useMemo(() => {
    let mins = 0;
    for (const r of monthRecords) {
      if (r.checkInAt && r.checkOutAt) {
        mins += Math.max(0, Math.floor((new Date(r.checkOutAt) - new Date(r.checkInAt)) / 60000));
      }
    }
    return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  }, [monthRecords]);

  // Build calendar days for the selected month in IST
  const calendarDays = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: totalDays }, (_, idx) => {
      const dayNum = idx + 1;
      const key = `${month}-${String(dayNum).padStart(2, '0')}`;
      const rec = monthRecords.find((r) => getIstDateKey(r.checkInAt) === key);
      const dayStart = new Date(`${key}T00:00:00+05:30`);
      const dayEnd = new Date(`${key}T23:59:59+05:30`);
      const leave = leaves.find((l) => new Date(l.startsAt) <= dayEnd && new Date(l.endsAt) >= dayStart);
      const dayCompleted = completedSessions.filter((s) => getIstDateKey(s.scheduledStart) === key).length;
      const isPast = key < todayStr;
      const weekday = dayStart.getDay();
      const isAbsent = !rec && !leave && isPast && weekday !== 0; // Past Mon-Sat with no check-in or approved leave
      const status = rec ? 'PRESENT' : leave ? 'LEAVE' : isAbsent ? 'ABSENT' : 'UPCOMING';
      return { dayNum, key, rec, leave, dayCompleted, status };
    });
  }, [month, monthRecords, leaves, completedSessions, todayStr]);

  const summary = useMemo(() => {
    return {
      present: calendarDays.filter((d) => d.status === 'PRESENT').length,
      leave: calendarDays.filter((d) => d.status === 'LEAVE').length,
      absent: calendarDays.filter((d) => d.status === 'ABSENT').length,
      completed: calendarDays.reduce((sum, d) => sum + d.dayCompleted, 0),
    };
  }, [calendarDays]);

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><Check size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My Attendance</h1>
          <p>Monthly IST attendance calendar, check-in/check-out hours, leave days, and completed sessions.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label htmlFor="att-month" style={{ fontWeight: 700 }}>Month:</label>
          <input
            id="att-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            style={{ height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
          />
          <span className="session-tag done" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock3 size={14} /> {summary.present} present · {totalHours}
          </span>
          <span className="session-tag live">{summary.leave} leave</span>
          <span className="session-tag rose">{summary.absent} absent</span>
          <span className="session-tag next">{summary.completed} completed session(s)</span>
        </div>

        <div>
          {!todayRecord ? (
            <button type="button" className="admin-action" disabled={acting} onClick={handleCheckIn}>
              Check in today <ArrowRight size={15} style={{ display: 'inline', marginLeft: 4 }} />
            </button>
          ) : !todayRecord.checkOutAt ? (
            <button type="button" className="admin-action" disabled={acting} onClick={handleCheckOut}>
              Check out today
            </button>
          ) : (
            <span className="session-tag done">Checked out today</span>
          )}
        </div>
      </div>

      <section className="coach-panel" style={{ padding: 24 }}>
        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading monthly calendar…</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 10 }}>
            {calendarDays.map((d) => {
              const bg = d.status === 'PRESENT'
                ? '#e9f4eb'
                : d.status === 'LEAVE'
                  ? '#fff8e6'
                  : d.status === 'ABSENT'
                    ? '#fff2f1'
                    : '#fafcfa';
              const isDemo = d.rec?.note?.startsWith('[DEMO]');
              return (
                <div
                  key={d.key}
                  style={{
                    border: '1px solid #e5ede7',
                    borderRadius: 8,
                    padding: 10,
                    background: bg,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9375rem', color: '#194a34' }}>{d.dayNum}</strong>
                    {isDemo && <span style={{ fontSize: '0.65rem', padding: '1px 4px', borderRadius: 4, background: '#dce8df', color: '#2b543a' }}>DEMO</span>}
                  </div>
                  {d.rec ? (
                    <div style={{ fontSize: '0.74rem', color: '#2b6b42', marginTop: 4, display: 'grid', gap: 2 }}>
                      <span>In: {formatIstTime(d.rec.checkInAt)}</span>
                      {d.rec.checkOutAt && <span>Out: {formatIstTime(d.rec.checkOutAt)}</span>}
                      {formatHours(d.rec.checkInAt, d.rec.checkOutAt) && (
                        <strong>Hrs: {formatHours(d.rec.checkInAt, d.rec.checkOutAt)}</strong>
                      )}
                      {d.dayCompleted > 0 && <span>{d.dayCompleted} session done</span>}
                    </div>
                  ) : d.leave ? (
                    <div style={{ fontSize: '0.75rem', color: '#9a6700', marginTop: 4 }}>
                      {d.leave.type ? `${d.leave.type} Leave` : 'On Leave'}
                    </div>
                  ) : d.status === 'ABSENT' ? (
                    <div style={{ fontSize: '0.75rem', color: '#a82e22', marginTop: 4 }}>Absent</div>
                  ) : (
                    <div style={{ fontSize: '0.75rem', color: '#8a9b90', marginTop: 4 }}>—</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
