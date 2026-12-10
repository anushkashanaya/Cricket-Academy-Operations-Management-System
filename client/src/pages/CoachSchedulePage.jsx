import { useEffect, useState } from 'react';
import { CalendarDays, Check, ClipboardCheck, FileText, Info, UserCheck, Users, X } from 'lucide-react';
import api from '../services/api.js';
import { formatIstDateTime, formatIstTime, getIstDateKey } from '../utils/ist.js';

export default function CoachSchedulePage() {
  const [sessions, setSessions] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Attendance, notes & completion modal state
  const [activeSession, setActiveSession] = useState(null);
  const [players, setPlayers] = useState([]);
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [attendanceSaved, setAttendanceSaved] = useState(false);
  const [coachCheckedIn, setCoachCheckedIn] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [modalError, setModalError] = useState('');

  // Session notes state
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteNotice, setNoteNotice] = useState('');
  const [viewingNoteSession, setViewingNoteSession] = useState(null);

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
    const onFocus = () => loadSessions();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  async function openSessionModal(session) {
    setActiveSession(session);
    setLoadingPlayers(true);
    setAttendanceSaved(false);
    setModalError('');
    setNoteNotice('');
    setError('');
    setNoteContent(session.myNote?.content ?? '');
    try {
      const [attRes, noteRes] = await Promise.all([
        api.get(`/sessions/${session.id}/attendance`),
        api.get(`/sessions/${session.id}/notes`).catch(() => ({ data: { note: session.myNote ?? null } })),
      ]);
      setPlayers(attRes.data.players ?? []);
      setAttendanceSaved(Boolean(attRes.data.attendanceSubmitted));
      setCoachCheckedIn(Boolean(attRes.data.coachCheckedIn));
      if (noteRes.data?.note?.content !== undefined) {
        setNoteContent(noteRes.data.note.content);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load session details.');
      setActiveSession(null);
    } finally {
      setLoadingPlayers(false);
    }
  }

  function updatePlayerStatus(playerId, status) {
    setAttendanceSaved(false);
    setPlayers((prev) => prev.map((p) => (p.playerId === playerId ? { ...p, status } : p)));
  }

  async function handleSaveAttendance() {
    if (!activeSession) return;
    setSavingAttendance(true);
    setModalError('');
    try {
      await api.put(`/sessions/${activeSession.id}/attendance`, {
        records: players.map((p) => ({ playerId: p.playerId, status: p.status, note: p.note || undefined })),
      });
      setAttendanceSaved(true);
      setNotice('Student attendance saved. You can now mark the session complete.');
      await loadSessions();
    } catch (err) {
      setModalError(err.response?.data?.error?.message ?? 'Failed to save student attendance.');
    } finally {
      setSavingAttendance(false);
    }
  }

  async function handleSaveNotes() {
    if (!activeSession) return;
    const trimmed = noteContent.trim();
    if (!trimmed) {
      setModalError('Please enter session notes before saving.');
      return;
    }
    if (trimmed.length > 2000) {
      setModalError('Session notes must be 2000 characters or fewer.');
      return;
    }

    setSavingNote(true);
    setModalError('');
    setNoteNotice('');
    try {
      const { data } = await api.put(`/sessions/${activeSession.id}/notes`, { content: trimmed });
      setNoteNotice('Session notes saved to MySQL.');
      setNotice('Session notes saved.');
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSession.id ? { ...s, myNote: data.note } : s))
      );
      setActiveSession((prev) => (prev ? { ...prev, myNote: data.note } : prev));
    } catch (err) {
      setModalError(err.response?.data?.error?.message ?? 'Failed to save session notes.');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleQuickCheckIn() {
    setCheckingIn(true);
    setModalError('');
    try {
      await api.post('/attendance/check-in', {});
      setCoachCheckedIn(true);
      setNotice('Checked in for today.');
    } catch (err) {
      setModalError(err.response?.data?.error?.message ?? 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  }

  async function handleConfirmComplete() {
    if (!activeSession) return;
    setCompleting(true);
    setModalError('');
    setNotice('');
    try {
      await api.patch(`/sessions/${activeSession.id}`, { status: 'COMPLETED' });
      setNotice('Student attendance verified and session marked completed. Credited to your earnings.');
      setActiveSession(null);
      await loadSessions();
    } catch (err) {
      setModalError(err.response?.data?.error?.message ?? 'Failed to complete session.');
    } finally {
      setCompleting(false);
    }
  }

  const filtered = sessions.filter((s) => {
    if (filter === 'SUBSTITUTE') return Boolean(s.substituteCoachId);
    if (filter === 'ALL') return true;
    return s.status === filter;
  });

  const summary = {
    total: players.length,
    present: players.filter((p) => p.status === 'PRESENT' || p.status === 'LATE').length,
    absent: players.filter((p) => p.status === 'ABSENT').length,
    excused: players.filter((p) => p.status === 'EXCUSED').length,
  };

  const sessionHasStarted = activeSession ? new Date(activeSession.scheduledStart) <= new Date() : false;
  const isSessionToday = activeSession ? getIstDateKey(activeSession.scheduledStart) === getIstDateKey() : false;
  const canMarkComplete =
    Boolean(activeSession) &&
    ['SCHEDULED', 'RESCHEDULED'].includes(activeSession.status) &&
    sessionHasStarted &&
    coachCheckedIn &&
    (players.length === 0 || attendanceSaved);

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><CalendarDays size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My Schedule</h1>
          <p>Your assigned weekly sessions, substitute duties, student attendance, and session notes (IST).</p>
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
            {filtered.map((s) => {
              const isFuture = new Date(s.scheduledStart) > new Date();
              const hasNote = Boolean(s.myNote?.content);
              return (
                <article key={s.id} style={{ border: '1px solid #e5ede7', borderRadius: 10, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.0625rem' }}>{s.batch?.name}</strong>
                      {hasNote && (
                        <button
                          type="button"
                          onClick={() => setViewingNoteSession(s)}
                          aria-label="View saved session notes"
                          title="View saved session notes"
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: '50%',
                            border: '1px solid #b9d7c2',
                            background: '#eef7f0',
                            color: '#194a34',
                            display: 'inline-grid',
                            placeItems: 'center',
                            padding: 0,
                            cursor: 'pointer',
                          }}
                        >
                          <Info size={14} />
                        </button>
                      )}
                      {s.substituteCoachId && (
                        <span className="session-tag live" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <UserCheck size={13} /> Substitute{s.originalCoach ? ` (for ${s.originalCoach.firstName} ${s.originalCoach.lastName})` : ''}
                        </span>
                      )}
                      <span className={`session-tag ${s.status === 'COMPLETED' ? 'done' : s.status === 'CANCELLED' ? 'rose' : 'next'}`}>
                        {s.status}
                      </span>
                      {s._count?.attendance > 0 && (
                        <span className="session-tag done" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Users size={12} /> {s._count.attendance} marked
                        </span>
                      )}
                    </div>
                    <div style={{ color: '#5d7465', fontSize: '0.875rem', marginTop: 4 }}>
                      {formatIstDateTime(s.scheduledStart)} – {formatIstTime(s.scheduledEnd)} IST
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {['SCHEDULED', 'RESCHEDULED'].includes(s.status) ? (
                      <button
                        type="button"
                        className="admin-action"
                        style={{ height: 38, display: 'inline-flex', alignItems: 'center', gap: 6, opacity: isFuture ? 0.65 : 1 }}
                        title={isFuture ? 'Open session notes & roster (completion unlocks after start time)' : 'Take student attendance, add notes & mark complete'}
                        onClick={() => openSessionModal(s)}
                      >
                        <ClipboardCheck size={15} /> {isFuture ? 'Details & Notes' : 'Attendance & Mark Complete'}
                      </button>
                    ) : s.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        className="admin-action-secondary"
                        style={{ height: 36, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8125rem' }}
                        onClick={() => openSessionModal(s)}
                      >
                        <FileText size={14} /> {hasNote ? 'Edit Notes' : 'Add Notes'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Read-only Session Note Popover / Modal triggered by (i) icon */}
      {viewingNoteSession && (
        <div className="modal-overlay" role="dialog" aria-modal="true" onClick={() => setViewingNoteSession(null)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">SAVED SESSION NOTES</span>
                <h2>{viewingNoteSession.batch?.name}</h2>
                <small style={{ color: '#5d7465' }}>{formatIstDateTime(viewingNoteSession.scheduledStart)} IST</small>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setViewingNoteSession(null)} aria-label="Close notes">
                <X size={18} />
              </button>
            </div>
            <div style={{ paddingTop: 12, display: 'grid', gap: 10 }}>
              <div style={{ background: '#f7faf8', border: '1px solid #dce8df', borderRadius: 8, padding: 14, whiteSpace: 'pre-wrap', color: '#1f3b2b', fontSize: '0.9375rem', lineHeight: 1.5 }}>
                {viewingNoteSession.myNote?.content}
              </div>
              {viewingNoteSession.myNote?.updatedAt && (
                <small style={{ color: '#6b8273' }}>
                  Last updated: {formatIstDateTime(viewingNoteSession.myNote.updatedAt)} IST
                </small>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => {
                    const target = viewingNoteSession;
                    setViewingNoteSession(null);
                    openSessionModal(target);
                  }}
                >
                  Edit Notes
                </button>
                <button type="button" className="admin-action" onClick={() => setViewingNoteSession(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Attendance, Session Notes & Completion Modal */}
      {activeSession && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 660 }}>
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">SESSION ATTENDANCE, NOTES &amp; COMPLETION</span>
                <h2>{activeSession.batch?.name}</h2>
                <small style={{ color: '#5d7465' }}>{formatIstDateTime(activeSession.scheduledStart)} IST</small>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setActiveSession(null)}>
                <X size={18} />
              </button>
            </div>

            {modalError && <div className="login-error" role="alert" style={{ margin: '10px 0' }}>{modalError}</div>}
            {noteNotice && <div className="preview-alert" role="status" style={{ margin: '10px 0' }}>{noteNotice}</div>}

            {loadingPlayers ? (
              <p style={{ padding: 16, color: '#6b8273' }}>Loading session details…</p>
            ) : (
              <div style={{ display: 'grid', gap: 16, paddingTop: 8 }}>
                {['SCHEDULED', 'RESCHEDULED'].includes(activeSession.status) && (
                  <>
                    {!coachCheckedIn && (
                      <div style={{ padding: 12, background: '#fff8e6', border: '1px solid #f0d78c', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.85rem', color: '#7a5200' }}>
                          Coach check-in is required on the session day before marking complete.
                        </span>
                        {isSessionToday && (
                          <button type="button" className="admin-action" style={{ height: 34, padding: '0 12px', fontSize: '0.8rem' }} disabled={checkingIn} onClick={handleQuickCheckIn}>
                            {checkingIn ? 'Checking in…' : 'Check in today'}
                          </button>
                        )}
                      </div>
                    )}

                    {players.length === 0 ? (
                      <div style={{ padding: 12, background: '#fafcfa', borderRadius: 8, color: '#5d7465' }}>
                        No enrolled students in this batch.
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'grid', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
                          {players.map((p) => (
                            <div key={p.playerId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid #e5ede7', borderRadius: 8, padding: '8px 12px', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{p.firstName} {p.lastName}</strong>
                              <div style={{ display: 'flex', gap: 6 }}>
                                {['PRESENT', 'ABSENT', 'EXCUSED'].map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => updatePlayerStatus(p.playerId, st)}
                                    style={{
                                      padding: '4px 10px',
                                      borderRadius: 6,
                                      fontSize: '0.78rem',
                                      fontWeight: 600,
                                      border: '1px solid #d4ded6',
                                      background: p.status === st
                                        ? (st === 'PRESENT' ? '#194a34' : st === 'ABSENT' ? '#a82e22' : '#9a6700')
                                        : '#fff',
                                      color: p.status === st ? '#fff' : '#334d3d',
                                    }}
                                  >
                                    {st.charAt(0) + st.slice(1).toLowerCase()}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div style={{ background: attendanceSaved ? '#e9f4eb' : '#f7faf8', border: `1px solid ${attendanceSaved ? '#a7d7b4' : '#dce8df'}`, borderRadius: 8, padding: 12, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: '0.875rem' }}>
                          <span><strong>{attendanceSaved ? 'Saved Attendance Summary:' : 'Attendance Summary (unsaved):'}</strong></span>
                          <span>Total: <strong>{summary.total}</strong></span>
                          <span style={{ color: '#194a34' }}>Present: <strong>{summary.present}</strong></span>
                          <span style={{ color: '#a82e22' }}>Absent: <strong>{summary.absent}</strong></span>
                          <span style={{ color: '#9a6700' }}>Excused: <strong>{summary.excused}</strong></span>
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* Add / Edit Session Notes section */}
                <div style={{ borderTop: '1px solid #e5ede7', paddingTop: 12, display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label htmlFor="session-notes-input" style={{ fontWeight: 700, color: '#194a34' }}>
                      Add Session Notes
                    </label>
                    <small style={{ color: '#6b8273' }}>{noteContent.length}/2000</small>
                  </div>
                  <textarea
                    id="session-notes-input"
                    rows={3}
                    maxLength={2000}
                    placeholder="Record drills covered, player observations, or follow-ups for this session..."
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    style={{ width: '100%', padding: 10, border: '1px solid #d4ded6', borderRadius: 8, resize: 'vertical' }}
                  />
                  <div>
                    <button
                      type="button"
                      className="admin-action-secondary"
                      style={{ height: 36, fontSize: '0.84rem' }}
                      disabled={savingNote}
                      onClick={handleSaveNotes}
                    >
                      {savingNote ? 'Saving Notes…' : activeSession.myNote ? 'Update Notes' : 'Save Notes'}
                    </button>
                  </div>
                </div>

                <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
                  <button type="button" className="admin-action-secondary" onClick={() => setActiveSession(null)}>
                    Close
                  </button>
                  {['SCHEDULED', 'RESCHEDULED'].includes(activeSession.status) && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {players.length > 0 && (
                        <button
                          type="button"
                          className={attendanceSaved ? 'admin-action-secondary' : 'admin-action'}
                          disabled={savingAttendance}
                          onClick={handleSaveAttendance}
                        >
                          {savingAttendance ? 'Saving…' : attendanceSaved ? 'Attendance Saved ✓' : 'Save Attendance'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="admin-action"
                        disabled={!canMarkComplete || completing}
                        style={{ opacity: canMarkComplete ? 1 : 0.5 }}
                        title={!sessionHasStarted ? 'Session has not started yet' : !attendanceSaved && players.length > 0 ? 'Save student attendance first' : !coachCheckedIn ? 'Coach check-in required' : 'Mark session complete'}
                        onClick={handleConfirmComplete}
                      >
                        <Check size={15} /> {completing ? 'Completing…' : 'Mark Complete'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
