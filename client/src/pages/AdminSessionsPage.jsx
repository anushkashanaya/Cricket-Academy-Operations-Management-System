import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Check, Clock3, Plus, XCircle } from 'lucide-react';
import api from '../services/api.js';

function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export default function AdminSessionsPage() {
  const [tab, setTab] = useState('CALENDAR');
  const [sessions, setSessions] = useState([]);
  const [batches, setBatches] = useState([]);
  const [coaches, setCoaches] = useState([]);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create session form
  const [batchId, setBatchId] = useState('');
  const [batchName, setBatchName] = useState('Under 14 · Cricket');
  const [coachId, setCoachId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('17:30');
  const [recurrenceWeeks, setRecurrenceWeeks] = useState(1);
  const [clashWarning, setClashWarning] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // New batch form
  const [newBatchName, setNewBatchName] = useState('');

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [sessRes, batchRes, coachRes] = await Promise.all([
        api.get('/sessions'),
        api.get('/sessions/batches'),
        api.get('/coaches'),
      ]);
      setSessions(sessRes.data.sessions ?? []);
      setBatches(batchRes.data.batches ?? []);
      const coachList = coachRes.data.coaches ?? [];
      setCoaches(coachList);
      if (!coachId && coachList.length > 0) setCoachId(coachList[0].id);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load sessions and batches.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  // Live clash warning check
  useEffect(() => {
    if (!coachId || !date || !startTime || !endTime) {
      setClashWarning('');
      return undefined;
    }
    const startIso = new Date(`${date}T${startTime}:00`).toISOString();
    const endIso = new Date(`${date}T${endTime}:00`).toISOString();
    let active = true;
    api.get('/sessions/check-clash', { params: { coachId, start: startIso, end: endIso } })
      .then(({ data }) => {
        if (active) setClashWarning(data.clash || '');
      })
      .catch(() => {
        if (active) setClashWarning('');
      });
    return () => { active = false; };
  }, [coachId, date, startTime, endTime]);

  async function handleCreateSession(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const scheduledStart = new Date(`${date}T${startTime}:00`).toISOString();
      const scheduledEnd = new Date(`${date}T${endTime}:00`).toISOString();
      await api.post('/sessions', {
        batchId: batchId || undefined,
        batchName: batchId ? undefined : batchName,
        coachId: coachId || null,
        scheduledStart,
        scheduledEnd,
        recurrenceWeeks: Number(recurrenceWeeks) || 1,
      });
      setNotice(recurrenceWeeks > 1 ? `Created ${recurrenceWeeks} recurring weekly sessions.` : 'Session scheduled.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to schedule session.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusUpdate(id, status) {
    setError('');
    setNotice('');
    try {
      await api.patch(`/sessions/${id}`, { status });
      setNotice(`Session marked as ${status.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to update session.');
    }
  }

  async function handleCreateBatch(e) {
    e.preventDefault();
    if (!newBatchName.trim()) return;
    setError('');
    try {
      await api.post('/sessions/batches', { name: newBatchName.trim() });
      setNewBatchName('');
      setNotice('Batch created.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to create batch.');
    }
  }

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [weekStart]);

  function shiftWeek(delta) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + delta * 7);
    setWeekStart(d);
  }

  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><Clock3 size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>Batches &amp; Sessions</h1>
          <p>Weekly session calendar, recurring scheduling, clash warnings, and batch rosters.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        {[['CALENDAR', 'Weekly Calendar'], ['LIST', 'All Sessions'], ['BATCHES', 'Batches']].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={tab === key ? 'admin-action' : ''}
            style={tab === key ? undefined : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab !== 'BATCHES' && (
        <section className="admin-panel" style={{ padding: 24, marginBottom: 24 }}>
          <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
            <div>
              <h2>Schedule session (single or recurring)</h2>
              <p>Automatic coach availability and double-booking check</p>
            </div>
          </div>

          {clashWarning && (
            <div className="login-error" role="alert" style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={16} /> <strong>Clash warning:</strong> {clashWarning}
            </div>
          )}

          <form onSubmit={handleCreateSession} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Batch</label>
              {batches.length > 0 ? (
                <select value={batchId} onChange={(e) => setBatchId(e.target.value)} style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}>
                  <option value="">Custom / New ({batchName})</option>
                  {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              ) : (
                <input value={batchName} onChange={(e) => setBatchName(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }} />
              )}
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Coach</label>
              <select value={coachId} onChange={(e) => setCoachId(e.target.value)} style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }}>
                <option value="">Unassigned</option>
                {coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }} />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Start</label>
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }} />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>End</label>
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }} />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Repeat weeks</label>
              <input type="number" min={1} max={12} value={recurrenceWeeks} onChange={(e) => setRecurrenceWeeks(e.target.value)} style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }} />
            </div>
            <button type="submit" className="admin-action" disabled={submitting} style={{ height: 42, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Plus size={16} /> {submitting ? 'Saving…' : 'Schedule'}
            </button>
          </form>
        </section>
      )}

      {tab === 'CALENDAR' && (
        <section className="admin-panel" style={{ padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ margin: 0 }}>
              Week of {weekDays[0].toLocaleDateString()} – {weekDays[6].toLocaleDateString()}
            </h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => shiftWeek(-1)} style={{ height: 36, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 6, background: '#fff' }}>Previous</button>
              <button type="button" onClick={() => setWeekStart(startOfWeek(new Date()))} style={{ height: 36, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 6, background: '#fff' }}>This Week</button>
              <button type="button" onClick={() => shiftWeek(1)} style={{ height: 36, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 6, background: '#fff' }}>Next</button>
            </div>
          </div>

          {loading ? (
            <p style={{ color: '#6b8273' }}>Loading calendar…</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
              {weekDays.map((day) => {
                const dayKey = day.toISOString().slice(0, 10);
                const daySessions = sessions.filter((s) => new Date(s.scheduledStart).toISOString().slice(0, 10) === dayKey);
                return (
                  <div key={dayKey} style={{ border: '1px solid #e5ede7', borderRadius: 10, padding: 12, background: '#fafcfa' }}>
                    <strong style={{ display: 'block', marginBottom: 10, color: '#194a34' }}>
                      {day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    </strong>
                    {daySessions.length === 0 ? (
                      <span style={{ fontSize: '0.8125rem', color: '#8a9b90' }}>No sessions</span>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {daySessions.map((s) => (
                          <div key={s.id} style={{ background: '#fff', border: '1px solid #e5ede7', borderRadius: 8, padding: 10 }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#5d7465' }}>
                              {new Date(s.scheduledStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                            <strong style={{ display: 'block', fontSize: '0.875rem', marginTop: 2 }}>{s.batch?.name}</strong>
                            <div style={{ fontSize: '0.8125rem', color: '#4a6353', marginTop: 2 }}>
                              {s.coach ? `${s.coach.firstName} ${s.coach.lastName}` : 'Unassigned'}
                            </div>
                            {s.substituteCoach && (
                              <span className="session-tag live" style={{ display: 'inline-block', marginTop: 4 }}>Substitute</span>
                            )}
                            <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <span className={`session-tag ${s.status === 'COMPLETED' ? 'done' : s.status === 'CANCELLED' ? 'rose' : 'next'}`}>{s.status}</span>
                              {s.status === 'SCHEDULED' && (
                                <>
                                  <button type="button" onClick={() => handleStatusUpdate(s.id, 'COMPLETED')} style={{ fontSize: '0.75rem', border: '1px solid #cce0d2', background: '#f7faf8', borderRadius: 4, padding: '2px 6px' }}>Complete</button>
                                  <button type="button" onClick={() => handleStatusUpdate(s.id, 'CANCELLED')} style={{ fontSize: '0.75rem', border: '1px solid #e5c9c5', background: '#fff5f4', color: '#a82e22', borderRadius: 4, padding: '2px 6px' }}>Cancel</button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'LIST' && (
        <section className="admin-panel" style={{ padding: 24, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                <th style={{ padding: '12px 10px' }}>Date &amp; Time</th>
                <th style={{ padding: '12px 10px' }}>Batch</th>
                <th style={{ padding: '12px 10px' }}>Coach</th>
                <th style={{ padding: '12px 10px' }}>Status</th>
                <th style={{ padding: '12px 10px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id} style={{ borderBottom: '1px solid #edf2ee' }}>
                  <td style={{ padding: '12px 10px' }}>{new Date(s.scheduledStart).toLocaleString()}</td>
                  <td style={{ padding: '12px 10px', fontWeight: 600 }}>{s.batch?.name}</td>
                  <td style={{ padding: '12px 10px' }}>
                    {s.coach ? `${s.coach.firstName} ${s.coach.lastName}` : 'Unassigned'}
                    {s.substituteCoach && (
                      <span className="session-tag live" style={{ marginLeft: 8 }}>Sub (Orig: {s.originalCoach?.firstName ?? ''})</span>
                    )}
                  </td>
                  <td style={{ padding: '12px 10px' }}>
                    <span className={`session-tag ${s.status === 'COMPLETED' ? 'done' : s.status === 'CANCELLED' ? 'rose' : 'next'}`}>{s.status}</span>
                  </td>
                  <td style={{ padding: '12px 10px' }}>
                    {s.status === 'SCHEDULED' && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" onClick={() => handleStatusUpdate(s.id, 'COMPLETED')} style={{ border: '1px solid #cce0d2', background: '#f7faf8', borderRadius: 6, padding: '4px 10px', fontSize: '0.8125rem' }}>
                          <Check size={13} style={{ display: 'inline' }} /> Complete
                        </button>
                        <button type="button" onClick={() => handleStatusUpdate(s.id, 'CANCELLED')} style={{ border: '1px solid #e5c9c5', background: '#fff5f4', color: '#a82e22', borderRadius: 6, padding: '4px 10px', fontSize: '0.8125rem' }}>
                          <XCircle size={13} style={{ display: 'inline' }} /> Cancel
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'BATCHES' && (
        <section className="admin-panel" style={{ padding: 24 }}>
          <form onSubmit={handleCreateBatch} style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
            <input
              placeholder="New batch name (e.g. U-19 Elite)"
              value={newBatchName}
              onChange={(e) => setNewBatchName(e.target.value)}
              style={{ height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8, minWidth: 260 }}
            />
            <button type="submit" className="admin-action" style={{ height: 42 }}>Create Batch</button>
          </form>
          <div style={{ display: 'grid', gap: 10 }}>
            {batches.map((b) => (
              <div key={b.id} style={{ border: '1px solid #e5ede7', borderRadius: 8, padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{b.name}</strong>
                  <div style={{ fontSize: '0.8125rem', color: '#5d7465' }}>{b.sport?.name} · {b._count?.sessions ?? 0} session(s)</div>
                </div>
                <span className="session-tag done">{b.status}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
