import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Clock3 } from 'lucide-react';
import api from '../services/api.js';

function currentMonthValue() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function CoachAttendancePage() {
  const [month, setMonth] = useState(currentMonthValue);
  const [records, setRecords] = useState([]);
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
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load attendance.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecords();
  }, []);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayRecord = records.find((r) => r.checkInAt && new Date(r.checkInAt).toISOString().slice(0, 10) === todayStr);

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
    return records.filter((r) => r.checkInAt && new Date(r.checkInAt).toISOString().slice(0, 7) === month);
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

  // Build calendar days for the selected month
  const calendarDays = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const totalDays = new Date(y, m, 0).getDate();
    return Array.from({ length: totalDays }, (_, idx) => {
      const dayNum = idx + 1;
      const key = `${month}-${String(dayNum).padStart(2, '0')}`;
      const rec = monthRecords.find((r) => new Date(r.checkInAt).toISOString().slice(0, 10) === key);
      return { dayNum, key, rec };
    });
  }, [month, monthRecords]);

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><Check size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My Attendance</h1>
          <p>Monthly attendance calendar, total hours worked, and daily check-in.</p>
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <label htmlFor="att-month" style={{ fontWeight: 700 }}>Month:</label>
          <input
            id="att-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            style={{ height: 40, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
          />
          <span className="session-tag done" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock3 size={14} /> {monthRecords.length} day(s) · {totalHours}
          </span>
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10 }}>
            {calendarDays.map((d) => (
              <div
                key={d.key}
                style={{
                  border: '1px solid #e5ede7',
                  borderRadius: 8,
                  padding: 10,
                  background: d.rec ? '#e9f4eb' : '#fafcfa',
                }}
              >
                <strong style={{ display: 'block', fontSize: '0.9375rem', color: d.rec ? '#194a34' : '#6b8273' }}>{d.dayNum}</strong>
                {d.rec ? (
                  <div style={{ fontSize: '0.75rem', color: '#2b6b42', marginTop: 4 }}>
                    In: {new Date(d.rec.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {d.rec.checkOutAt && (
                      <div>Out: {new Date(d.rec.checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                    )}
                  </div>
                ) : (
                  <span style={{ fontSize: '0.75rem', color: '#9ab0a2' }}>—</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
