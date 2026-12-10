import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Edit3,
  Plus,
  UserCheck,
  XCircle,
} from 'lucide-react';
import api from '../services/api.js';
import {
  formatIstDate,
  formatIstDateTime,
  formatIstTime,
  getIstDateKey,
  toIstIsoString,
} from '../utils/ist.js';

const HOUR_HEIGHT = 54; // px per hour

function startOfWeek(date) {
  const key = getIstDateKey(date);
  const d = new Date(`${key}T00:00:00+05:30`);
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function startOfMonth(date) {
  const key = getIstDateKey(date);
  const [y, m] = key.split('-');
  return new Date(`${y}-${m}-01T00:00:00+05:30`);
}

function getIstMinutesOfDay(dateInput) {
  const d = new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

function formatHourLabel(hour24) {
  if (hour24 === 0) return '12 AM';
  if (hour24 < 12) return `${hour24} AM`;
  if (hour24 === 12) return '12 PM';
  return `${hour24 - 12} PM`;
}

/**
 * Computes non-overlapping horizontal columns for concurrent sessions in a day.
 */
function layoutDaySessions(daySessions) {
  const sorted = [...daySessions].sort(
    (a, b) => new Date(a.scheduledStart) - new Date(b.scheduledStart)
  );
  const items = sorted.map((s) => {
    const startMin = getIstMinutesOfDay(s.scheduledStart);
    const rawEnd = getIstMinutesOfDay(s.scheduledEnd);
    const endMin = Math.max(startMin + 30, rawEnd);
    return { session: s, startMin, endMin, col: 0, totalCols: 1 };
  });

  // Group overlapping intervals into clusters
  const clusters = [];
  let currentCluster = [];
  let clusterEnd = -1;
  for (const item of items) {
    if (currentCluster.length === 0 || item.startMin < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  for (const cluster of clusters) {
    const colEnds = [];
    for (const item of cluster) {
      let placed = -1;
      for (let c = 0; c < colEnds.length; c += 1) {
        if (colEnds[c] <= item.startMin) {
          placed = c;
          colEnds[c] = item.endMin;
          break;
        }
      }
      if (placed === -1) {
        placed = colEnds.length;
        colEnds.push(item.endMin);
      }
      item.col = placed;
    }
    const total = Math.max(1, colEnds.length);
    for (const item of cluster) {
      item.totalCols = total;
    }
  }
  return items;
}

function getSessionBlockStyle(status) {
  switch (status) {
    case 'COMPLETED':
      return { bg: '#e6f4ea', border: '#1e7e34', text: '#134e24' };
    case 'CANCELLED':
      return { bg: '#fdecea', border: '#c53929', text: '#7f1d1d' };
    case 'RESCHEDULED':
      return { bg: '#fef7e0', border: '#b06000', text: '#6b3a00' };
    default:
      return { bg: '#e8f0fe', border: '#1a73e8', text: '#174ea6' };
  }
}

export default function AdminSessionsPage() {
  const [tab, setTab] = useState('CALENDAR');
  const [calendarMode, setCalendarMode] = useState('WEEK'); // Weekly Google Calendar default
  const [sessions, setSessions] = useState([]);
  const [batches, setBatches] = useState([]);
  const [coaches, setCoaches] = useState([]);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [monthStart, setMonthStart] = useState(() => startOfMonth(new Date()));
  const [nowTick, setNowTick] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create session form
  const [batchId, setBatchId] = useState('');
  const [batchName, setBatchName] = useState('Under 14 · Cricket');
  const [coachId, setCoachId] = useState('');
  const [date, setDate] = useState(() => getIstDateKey());
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('17:30');
  const [recurrenceWeeks, setRecurrenceWeeks] = useState(1);
  const [clashWarning, setClashWarning] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Edit / reschedule modal state
  const [editingSession, setEditingSession] = useState(null);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState({
    coachId: '',
    date: '',
    startTime: '',
    endTime: '',
    status: 'SCHEDULED',
  });

  // New batch form
  const [newBatchName, setNewBatchName] = useState('');

  useEffect(() => {
    const id = setInterval(() => setNowTick(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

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

  // Live clash warning check (IST)
  useEffect(() => {
    if (!coachId || !date || !startTime || !endTime) {
      setClashWarning('');
      return undefined;
    }
    const startIso = toIstIsoString(date, startTime);
    const endIso = toIstIsoString(date, endTime);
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
      const scheduledStart = toIstIsoString(date, startTime);
      const scheduledEnd = toIstIsoString(date, endTime);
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

  function openEditModal(session) {
    const startKey = getIstDateKey(session.scheduledStart);
    const startDt = new Date(session.scheduledStart);
    const endDt = new Date(session.scheduledEnd);
    const istFmt = (d) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d);
    setEditingSession(session);
    setEditError('');
    setEditForm({
      coachId: session.coachId || '',
      date: startKey,
      startTime: istFmt(startDt),
      endTime: istFmt(endDt),
      status: session.status,
    });
  }

  async function handleEditSave(e) {
    e.preventDefault();
    if (!editingSession) return;
    setError('');
    setEditError('');
    setNotice('');
    try {
      await api.patch(`/sessions/${editingSession.id}`, {
        coachId: editForm.coachId || null,
        scheduledStart: toIstIsoString(editForm.date, editForm.startTime),
        scheduledEnd: toIstIsoString(editForm.date, editForm.endTime),
        status: editForm.status,
      });
      setNotice('Session updated.');
      setEditingSession(null);
      await loadAll();
    } catch (err) {
      setEditError(err.response?.data?.error?.message ?? 'Failed to update session.');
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

  const monthDays = useMemo(() => {
    const key = getIstDateKey(monthStart);
    const [year, month] = key.split('-').map(Number);
    const firstDay = new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00+05:30`);
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startPad = (firstDay.getDay() + 6) % 7;
    const cells = [];
    for (let i = 0; i < startPad; i += 1) cells.push(null);
    for (let day = 1; day <= totalDays; day += 1) {
      cells.push(new Date(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+05:30`));
    }
    return cells;
  }, [monthStart]);

  function shiftWeek(delta) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + delta * 7);
    setWeekStart(d);
  }

  function shiftMonth(delta) {
    const key = getIstDateKey(monthStart);
    const [y, m] = key.split('-').map(Number);
    const target = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonthStart(new Date(`${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-01T00:00:00+05:30`));
  }

  const sessionsByDayKey = useMemo(() => {
    const map = new Map();
    for (const s of sessions) {
      const k = getIstDateKey(s.scheduledStart);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(s);
    }
    return map;
  }, [sessions]);

  // Compute dynamic hour window for the displayed week (default 06:00–21:00 IST)
  const { startHour, endHour } = useMemo(() => {
    let minH = 6;
    let maxH = 21;
    for (const day of weekDays) {
      const dayList = sessionsByDayKey.get(getIstDateKey(day)) ?? [];
      for (const s of dayList) {
        const sh = Math.floor(getIstMinutesOfDay(s.scheduledStart) / 60);
        const eh = Math.ceil(getIstMinutesOfDay(s.scheduledEnd) / 60);
        if (sh < minH) minH = Math.max(0, sh);
        if (eh > maxH) maxH = Math.min(24, eh);
      }
    }
    return { startHour: minH, endHour: maxH };
  }, [weekDays, sessionsByDayKey]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const todayKey = getIstDateKey(nowTick);
  const nowMinutes = getIstMinutesOfDay(nowTick);
  const nowTopPx = ((nowMinutes - startHour * 60) / 60) * HOUR_HEIGHT;
  const showNowLine = nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;

  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><Clock3 size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>Batches &amp; Sessions</h1>
          <p>Google Calendar-style IST schedule, recurring sessions, clash detection, and batch rosters.</p>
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
        {[['CALENDAR', 'Calendar View'], ['LIST', 'All Sessions'], ['BATCHES', 'Batches']].map(([key, label]) => (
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
              <p>Automatic coach availability and double-booking check (Asia/Kolkata IST)</p>
            </div>
          </div>

          {clashWarning && (
            <div className="login-error" role="alert" style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={16} /> <strong>Clash warning:</strong> {clashWarning}
            </div>
          )}

          <form onSubmit={handleCreateSession} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, alignItems: 'end' }}>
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
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Date (IST)</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }} />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Start (IST)</label>
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 8 }} />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>End (IST)</label>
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
        <section className="admin-panel" style={{ padding: 20 }}>
          {/* Google Calendar-style toolbar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setWeekStart(startOfWeek(new Date()));
                  setMonthStart(startOfMonth(new Date()));
                }}
                style={{
                  height: 36,
                  padding: '0 14px',
                  border: '1px solid #dadce0',
                  borderRadius: 6,
                  background: '#fff',
                  fontWeight: 600,
                  color: '#194a34',
                }}
              >
                Today
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() => (calendarMode === 'WEEK' ? shiftWeek(-1) : shiftMonth(-1))}
                  style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', border: '1px solid #dadce0', borderRadius: '50%', background: '#fff' }}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  type="button"
                  aria-label="Next"
                  onClick={() => (calendarMode === 'WEEK' ? shiftWeek(1) : shiftMonth(1))}
                  style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', border: '1px solid #dadce0', borderRadius: '50%', background: '#fff' }}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1f3b2b' }}>
                {calendarMode === 'WEEK'
                  ? `${formatIstDate(weekDays[0], { month: 'short', day: 'numeric' })} – ${formatIstDate(weekDays[6], { month: 'short', day: 'numeric', year: 'numeric' })}`
                  : formatIstDate(monthStart, { month: 'long', year: 'numeric' })}
              </h2>
              <span style={{ fontSize: '0.75rem', color: '#5f6368', background: '#f1f3f4', padding: '2px 8px', borderRadius: 12 }}>
                GMT+5:30 IST
              </span>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 8, fontSize: '0.75rem', color: '#5f6368' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><i style={{ width: 10, height: 10, borderRadius: 2, background: '#1a73e8', display: 'inline-block' }} /> Scheduled</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><i style={{ width: 10, height: 10, borderRadius: 2, background: '#1e7e34', display: 'inline-block' }} /> Completed</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><i style={{ width: 10, height: 10, borderRadius: 2, background: '#c53929', display: 'inline-block' }} /> Cancelled</span>
              </div>
              <div style={{ display: 'inline-flex', border: '1px solid #dadce0', borderRadius: 8, overflow: 'hidden' }}>
                {[['WEEK', 'Week'], ['MONTH', 'Month']].map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCalendarMode(m)}
                    style={{
                      height: 34,
                      padding: '0 14px',
                      border: 0,
                      background: calendarMode === m ? '#194a34' : '#fff',
                      color: calendarMode === m ? '#fff' : '#3c4043',
                      fontWeight: 600,
                      fontSize: '0.8125rem',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <p style={{ color: '#6b8273' }}>Loading calendar…</p>
          ) : calendarMode === 'WEEK' ? (
            <div style={{ overflowX: 'auto', border: '1px solid #dadce0', borderRadius: 10, background: '#fff' }}>
              <div style={{ minWidth: 820 }}>
                {/* Sticky Day Column Headers */}
                <div style={{ display: 'grid', gridTemplateColumns: '68px repeat(7, minmax(0, 1fr))', borderBottom: '1px solid #dadce0', background: '#fff' }}>
                  <div style={{ padding: '10px 6px', fontSize: '0.7rem', color: '#70757a', textAlign: 'right', borderRight: '1px solid #e8eaed' }}>
                    IST
                  </div>
                  {weekDays.map((day) => {
                    const dayKey = getIstDateKey(day);
                    const isToday = dayKey === todayKey;
                    const weekdayLabel = formatIstDate(day, { weekday: 'short' }).toUpperCase();
                    const dayNum = Number(dayKey.slice(8, 10));
                    return (
                      <div
                        key={dayKey}
                        style={{
                          padding: '8px 6px',
                          textAlign: 'center',
                          borderRight: '1px solid #e8eaed',
                          background: isToday ? '#f4faf6' : '#fff',
                        }}
                      >
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: isToday ? '#194a34' : '#70757a', letterSpacing: '0.04em' }}>
                          {weekdayLabel}
                        </div>
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            margin: '4px auto 0',
                            borderRadius: '50%',
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: '1.05rem',
                            fontWeight: 700,
                            background: isToday ? '#194a34' : 'transparent',
                            color: isToday ? '#fff' : '#3c4043',
                          }}
                        >
                          {dayNum}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Time-Grid Body */}
                <div style={{ display: 'grid', gridTemplateColumns: '68px repeat(7, minmax(0, 1fr))', position: 'relative' }}>
                  {/* Left Time Axis */}
                  <div style={{ borderRight: '1px solid #e8eaed', background: '#fff' }}>
                    {hours.map((h) => (
                      <div
                        key={h}
                        style={{
                          height: HOUR_HEIGHT,
                          paddingRight: 8,
                          textAlign: 'right',
                          fontSize: '0.7rem',
                          color: '#70757a',
                          position: 'relative',
                        }}
                      >
                        <span style={{ position: 'relative', top: -7 }}>{formatHourLabel(h)}</span>
                      </div>
                    ))}
                  </div>

                  {/* 7 Day Columns */}
                  {weekDays.map((day) => {
                    const dayKey = getIstDateKey(day);
                    const isToday = dayKey === todayKey;
                    const laidOut = layoutDaySessions(sessionsByDayKey.get(dayKey) ?? []);
                    return (
                      <div
                        key={dayKey}
                        style={{
                          position: 'relative',
                          height: hours.length * HOUR_HEIGHT,
                          borderRight: '1px solid #e8eaed',
                          background: isToday ? '#fafdfb' : '#fff',
                        }}
                      >
                        {/* Hour Grid Lines */}
                        {hours.map((h) => (
                          <div
                            key={h}
                            style={{
                              height: HOUR_HEIGHT,
                              borderBottom: '1px solid #f1f3f4',
                              boxSizing: 'border-box',
                            }}
                          />
                        ))}

                        {/* Current Time Line on Today */}
                        {isToday && showNowLine && (
                          <div
                            style={{
                              position: 'absolute',
                              top: nowTopPx,
                              left: 0,
                              right: 0,
                              height: 2,
                              background: '#ea4335',
                              zIndex: 4,
                              pointerEvents: 'none',
                            }}
                          >
                            <span
                              style={{
                                position: 'absolute',
                                left: -5,
                                top: -4,
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: '#ea4335',
                              }}
                            />
                          </div>
                        )}

                        {/* Positioned Session Event Blocks */}
                        {laidOut.map(({ session: s, startMin, endMin, col, totalCols }) => {
                          const topPx = Math.max(0, ((startMin - startHour * 60) / 60) * HOUR_HEIGHT);
                          const heightPx = Math.max(38, ((endMin - startMin) / 60) * HOUR_HEIGHT - 2);
                          const widthPct = 100 / totalCols;
                          const leftPct = col * widthPct;
                          const palette = getSessionBlockStyle(s.status);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => openEditModal(s)}
                              style={{
                                position: 'absolute',
                                top: topPx + 1,
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                                height: heightPx,
                                background: palette.bg,
                                border: `1px solid ${palette.border}`,
                                borderLeftWidth: 4,
                                borderRadius: 6,
                                padding: '4px 6px',
                                textAlign: 'left',
                                overflow: 'hidden',
                                zIndex: 3,
                                cursor: 'pointer',
                                color: palette.text,
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'flex-start',
                                boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                              }}
                              title={`${s.batch?.name} · ${s.coach ? `${s.coach.firstName} ${s.coach.lastName}` : 'Unassigned'} (${formatIstTime(s.scheduledStart)} – ${formatIstTime(s.scheduledEnd)})`}
                            >
                              <div style={{ fontSize: '0.74rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {s.batch?.name}
                              </div>
                              <div style={{ fontSize: '0.68rem', fontWeight: 600, opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {formatIstTime(s.scheduledStart)} – {formatIstTime(s.scheduledEnd)}
                              </div>
                              {heightPx >= 52 && (
                                <div style={{ fontSize: '0.68rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 1 }}>
                                  {s.coach ? `${s.coach.firstName} ${s.coach.lastName}` : 'Unassigned'}
                                  {s.substituteCoach ? ' (Sub)' : ''}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6, marginBottom: 6 }}>
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((wd) => (
                  <div key={wd} style={{ fontWeight: 700, fontSize: '0.8125rem', color: '#5d7465', padding: '4px 6px' }}>{wd}</div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
                {monthDays.map((day, idx) => {
                  if (!day) return <div key={`pad-${idx}`} style={{ minHeight: 98, background: '#f5f7f5', borderRadius: 8 }} />;
                  const dayKey = getIstDateKey(day);
                  const daySessions = sessionsByDayKey.get(dayKey) ?? [];
                  const isToday = dayKey === todayKey;
                  return (
                    <div key={dayKey} style={{ minHeight: 98, border: isToday ? '2px solid #194a34' : '1px solid #e5ede7', borderRadius: 8, padding: 8, background: isToday ? '#f4faf6' : '#fafcfa' }}>
                      <strong style={{ fontSize: '0.8125rem', color: '#194a34' }}>{Number(dayKey.slice(8, 10))}</strong>
                      <div style={{ display: 'grid', gap: 4, marginTop: 4 }}>
                        {daySessions.map((s) => {
                          const palette = getSessionBlockStyle(s.status);
                          return (
                            <div
                              key={s.id}
                              onClick={() => openEditModal(s)}
                              style={{
                                cursor: 'pointer',
                                fontSize: '0.72rem',
                                padding: '3px 5px',
                                borderRadius: 4,
                                background: palette.bg,
                                borderLeft: `3px solid ${palette.border}`,
                                color: palette.text,
                              }}
                              title={`${s.batch?.name} · ${s.coach ? `${s.coach.firstName} ${s.coach.lastName}` : 'Unassigned'} (${s.status})`}
                            >
                              <strong>{formatIstTime(s.scheduledStart)}</strong> {s.batch?.name}
                              <div style={{ fontSize: '0.65rem', opacity: 0.85 }}>
                                {s.coach ? `${s.coach.firstName} ${s.coach.lastName}` : 'Unassigned'}
                                {s.substituteCoach ? ' (Sub)' : ''}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'LIST' && (
        <section className="admin-panel" style={{ padding: 24, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                <th style={{ padding: '12px 10px' }}>Date &amp; Time (IST)</th>
                <th style={{ padding: '12px 10px' }}>Batch</th>
                <th style={{ padding: '12px 10px' }}>Coach</th>
                <th style={{ padding: '12px 10px' }}>Status</th>
                <th style={{ padding: '12px 10px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id} style={{ borderBottom: '1px solid #edf2ee' }}>
                  <td style={{ padding: '12px 10px' }}>{formatIstDateTime(s.scheduledStart)}</td>
                  <td style={{ padding: '12px 10px', fontWeight: 600 }}>{s.batch?.name}</td>
                  <td style={{ padding: '12px 10px' }}>
                    {s.coach ? `${s.coach.firstName} ${s.coach.lastName}` : 'Unassigned'}
                    {s.substituteCoach && (
                      <span className="session-tag live" style={{ marginLeft: 8 }}>
                        <UserCheck size={12} style={{ display: 'inline' }} /> Sub (Orig: {s.originalCoach?.firstName ?? ''})
                      </span>
                    )}
                  </td>
                  <td style={{ padding: '12px 10px' }}>
                    <span className={`session-tag ${s.status === 'COMPLETED' ? 'done' : s.status === 'CANCELLED' ? 'rose' : 'next'}`}>{s.status}</span>
                  </td>
                  <td style={{ padding: '12px 10px' }}>
                    {s.status === 'SCHEDULED' && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" onClick={() => openEditModal(s)} style={{ border: '1px solid #d4ded6', background: '#fff', borderRadius: 6, padding: '4px 10px', fontSize: '0.8125rem' }}>
                          <Edit3 size={13} style={{ display: 'inline' }} /> Edit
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

      {editingSession && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">EDIT SESSION</span>
                <h2>{editingSession.batch?.name}</h2>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setEditingSession(null)}>×</button>
            </div>
            <form onSubmit={handleEditSave} className="modal-form">
              {editError && <div className="login-error" role="alert" style={{ marginBottom: 8 }}>{editError}</div>}
              {editingSession.substituteCoach && (
                <div style={{ fontSize: '0.8rem', padding: '8px 10px', borderRadius: 6, background: '#f4faf6', border: '1px solid #d5e6da', color: '#274c35' }}>
                  Substitute assigned{editingSession.originalCoach ? ` (covering for ${editingSession.originalCoach.firstName} ${editingSession.originalCoach.lastName})` : ''}. Changing the coach clears the substitute assignment.
                </div>
              )}
              <div className="form-group">
                <label>Coach</label>
                <select value={editForm.coachId} onChange={(e) => setEditForm((p) => ({ ...p, coachId: e.target.value }))}>
                  <option value="">Unassigned</option>
                  {coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Date (IST)</label>
                <input type="date" value={editForm.date} onChange={(e) => setEditForm((p) => ({ ...p, date: e.target.value }))} required />
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Start (IST)</label>
                  <input type="time" value={editForm.startTime} onChange={(e) => setEditForm((p) => ({ ...p, startTime: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label>End (IST)</label>
                  <input type="time" value={editForm.endTime} onChange={(e) => setEditForm((p) => ({ ...p, endTime: e.target.value }))} required />
                </div>
              </div>
              <div className="form-group">
                <label>Status</label>
                <select value={editForm.status} onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}>
                  <option value="SCHEDULED">SCHEDULED</option>
                  <option value="RESCHEDULED">RESCHEDULED</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div className="modal-actions">
                <button type="button" className="admin-action-secondary" onClick={() => setEditingSession(null)}>Close</button>
                <button type="submit" className="admin-action">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
