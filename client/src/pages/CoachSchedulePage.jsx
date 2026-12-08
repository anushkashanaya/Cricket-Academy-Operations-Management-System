import { useEffect, useState } from 'react';
import { CalendarDays, Check, UserCheck } from 'lucide-react';
import api from '../services/api.js';

export default function CoachSchedulePage() {
  const [sessions, setSessions] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadSessions() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/sessions');
      setSessions(data.sessions ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load your schedule.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSessions();
  }, []);

  async function handleComplete(id) {
    setError('');
    setNotice('');
    try {
      await api.patch(`/sessions/${id}`, { status: 'COMPLETED' });
      setNotice('Session marked as completed. Credited to your earnings.');
      await loadSessions();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to complete session.');
    }
  }

  const filtered = sessions.filter((s) => {
    if (filter === 'SUBSTITUTE') return Boolean(s.substituteCoachId);
    if (filter === 'ALL') return true;
    return s.status === filter;
  });

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><CalendarDays size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My Schedule</h1>
          <p>Your assigned weekly sessions and substitute duties.</p>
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
        {['ALL', 'SCHEDULED', 'COMPLETED', 'SUBSTITUTE'].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={filter === tab ? 'admin-action' : ''}
            style={filter === tab ? undefined : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
          >
            {tab === 'ALL' ? 'All sessions' : tab === 'SUBSTITUTE' ? 'Substitute duties' : tab.charAt(0) + tab.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      <section className="coach-panel" style={{ padding: 24 }}>
        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading schedule…</p>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '24px 0', color: '#6b8273' }}>No sessions found for this filter.</div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {filtered.map((s) => (
              <article key={s.id} style={{ border: '1px solid #e5ede7', borderRadius: 10, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1.0625rem' }}>{s.batch?.name}</strong>
                    {s.substituteCoachId && (
                      <span className="session-tag live" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <UserCheck size={13} /> Substitute{s.originalCoach ? ` (for ${s.originalCoach.firstName} ${s.originalCoach.lastName})` : ''}
                      </span>
                    )}
                    <span className={`session-tag ${s.status === 'COMPLETED' ? 'done' : s.status === 'CANCELLED' ? 'rose' : 'next'}`}>
                      {s.status}
                    </span>
                  </div>
                  <div style={{ color: '#5d7465', fontSize: '0.875rem', marginTop: 4 }}>
                    {new Date(s.scheduledStart).toLocaleString()} – {new Date(s.scheduledEnd).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
                {['SCHEDULED', 'RESCHEDULED'].includes(s.status) && (
                  <button
                    type="button"
                    className="admin-action"
                    style={{ height: 38, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    onClick={() => handleComplete(s.id)}
                  >
                    <Check size={15} /> Mark Completed
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
