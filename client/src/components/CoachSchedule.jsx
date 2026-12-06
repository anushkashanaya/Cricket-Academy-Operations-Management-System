import { useEffect, useState } from 'react';
import {
  CalendarDays, Check, Clock3, Dumbbell, MapPin, Play, X,
} from 'lucide-react';
import { getMySessions, startSession, completeSession } from '../services/sessionService.js';

export default function CoachSchedule() {
  const [sessions, setSessions] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');

  const loadSessions = async () => {
    try {
      const data = await getMySessions();
      setSessions(data || []);
    } catch (err) {
      console.error('Failed to load my sessions', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSessions();
    const handleUpdate = () => loadSessions();
    window.addEventListener('academy:sessions-updated', handleUpdate);
    return () => window.removeEventListener('academy:sessions-updated', handleUpdate);
  }, []);

  const handleStart = async (id, title) => {
    try {
      await startSession(id);
      setNoticeType('success');
      setNotice(`Session "${title}" started. Your availability is In Session.`);
      await loadSessions();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not start session.');
    }
  };

  const handleComplete = async (id, title) => {
    try {
      await completeSession(id);
      setNoticeType('success');
      setNotice(`Session "${title}" marked completed.`);
      await loadSessions();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not complete session.');
    }
  };

  const filtered = sessions.filter((s) => {
    if (statusFilter === 'ALL') return true;
    return s.status === statusFilter;
  });

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon">
          <CalendarDays size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My Schedule</h1>
          <p>Assigned training drills, pitch sessions, and tactical match practices.</p>
        </div>
      </div>

      <section className="admin-panel">
        <div className="panel-title-row coaches-panel-header">
          <div>
            <h2>Assigned Sessions</h2>
            <p>Your current and upcoming training schedule</p>
          </div>
          <div className="coaches-filter-pills" role="tablist">
            {['ALL', 'Upcoming', 'Ongoing', 'Completed'].map((st) => (
              <button
                key={st}
                type="button"
                className={`filter-pill ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="coaches-empty-state">
            <Clock3 size={32} />
            <h3>No sessions found</h3>
            <p>No sessions match the selected status filter.</p>
          </div>
        ) : (
          <div className="coaches-table-wrap">
            <table className="coaches-table">
              <thead>
                <tr>
                  <th>Session Title</th>
                  <th>Discipline Focus</th>
                  <th>Assigned Group</th>
                  <th>Facility Location</th>
                  <th>Timing</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id} className="coaches-table-row">
                    <td>
                      <strong>{s.title}</strong>
                    </td>
                    <td>
                      <span className="coach-spec-tag">{s.trainingType}</span>
                    </td>
                    <td>{s.batchName}</td>
                    <td>
                      <span className="session-location-tag">
                        <MapPin size={12} /> {s.location}
                      </span>
                    </td>
                    <td>
                      <strong>{s.startTime} – {s.endTime}</strong>
                      <small style={{ display: 'block', color: '#688172' }}>{s.date}</small>
                    </td>
                    <td>
                      <span
                        className={`session-tag ${
                          s.status === 'Completed'
                            ? 'done'
                            : s.status === 'Ongoing'
                            ? 'live'
                            : 'next'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {s.status === 'Upcoming' && (
                        <button
                          type="button"
                          className="session-action-btn start-btn"
                          onClick={() => handleStart(s.id, s.title)}
                        >
                          <Play size={13} /> Start
                        </button>
                      )}
                      {s.status === 'Ongoing' && (
                        <button
                          type="button"
                          className="session-action-btn complete-btn"
                          onClick={() => handleComplete(s.id, s.title)}
                        >
                          <Check size={13} /> Complete
                        </button>
                      )}
                      {s.status === 'Completed' && (
                        <span className="completed-label"><Check size={13} /> Done</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
