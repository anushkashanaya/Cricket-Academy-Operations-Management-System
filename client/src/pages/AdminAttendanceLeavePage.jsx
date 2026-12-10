import { useEffect, useState } from 'react';
import { CalendarDays, Check, RefreshCw, UserCheck, Users, AlertTriangle, X } from 'lucide-react';
import api from '../services/api.js';
import { formatIstDate, formatIstDateTime, formatIstTime } from '../utils/ist.js';

const LEAVE_TYPE_LABEL = {
  SICK: 'Sick Leave',
  WORK: 'Work Leave',
  PERSONAL: 'Personal Leave',
};

const STATUS_BADGE = {
  PENDING: { label: 'Pending', cls: 'live' },
  APPROVED: { label: 'Approved', cls: 'done' },
  REJECTED: { label: 'Rejected', cls: 'rose' },
  CANCELLED: { label: 'Cancelled', cls: 'next' },
};

export default function AdminAttendanceLeavePage() {
  const [activeTab, setActiveTab] = useState('LEAVE');
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [requests, setRequests] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [remarks, setRemarks] = useState({});
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [affectedSessions, setAffectedSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [finderError, setFinderError] = useState('');
  const [showReassignFor, setShowReassignFor] = useState({});
  const [manualChoice, setManualChoice] = useState({});
  const [assigningId, setAssigningId] = useState('');

  async function loadRequests() {
    setLoading(true);
    setError('');
    try {
      const params = filter !== 'ALL' ? { status: filter } : {};
      const { data } = await api.get('/leave', { params });
      setRequests(data.requests ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load leave requests.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRequests();
  }, [filter]);

  async function loadAttendance() {
    setLoadingAttendance(true);
    try {
      const { data } = await api.get('/attendance');
      setAttendanceRecords(data.records ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load attendance records.');
    } finally {
      setLoadingAttendance(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'ATTENDANCE') {
      loadAttendance();
    }
  }, [activeTab]);

  async function handleReview(id, status) {
    setError('');
    setNotice('');
    try {
      await api.patch(`/leave/${id}/review`, {
        status,
        reviewNote: remarks[id] || undefined,
      });
      setNotice(`Leave request ${status.toLowerCase()}. Coach has been notified.`);
      await loadRequests();
      if (status === 'APPROVED') {
        await openSubstituteFinder(id);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to review leave request.');
    }
  }

  async function openSubstituteFinder(leaveId, { preserveFinderError = false } = {}) {
    setLoadingSessions(true);
    if (!preserveFinderError) setFinderError('');
    setError('');
    try {
      const { data } = await api.get(`/leave/${leaveId}/affected-sessions`);
      setSelectedLeave(data.leave);
      setRequiresApproval(Boolean(data.requiresApproval));
      const list = data.sessions ?? [];
      setAffectedSessions(list);
      setSelectedSessionId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        const firstNeeding = list.find((s) => s.needsSubstitute ?? !s.substituteCoach);
        return firstNeeding?.id || list[0]?.id || '';
      });
    } catch (err) {
      const msg = err.response?.data?.error?.message ?? 'Could not load affected sessions.';
      setFinderError(msg);
      if (!selectedLeave || selectedLeave.id !== leaveId) {
        setError(msg);
      }
    } finally {
      setLoadingSessions(false);
    }
  }

  useEffect(() => {
    if (!selectedLeave?.id) return undefined;
    const onFocus = () => {
      if (!assigningId) {
        openSubstituteFinder(selectedLeave.id, { preserveFinderError: true });
        loadRequests();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [selectedLeave?.id, assigningId]);

  async function handleAssignSubstitute(sessionId, substituteCoachId, expectedSubstituteCoachId = null) {
    if (!substituteCoachId) return;
    setAssigningId(sessionId);
    setFinderError('');
    setError('');
    setNotice('');
    try {
      await api.post(`/leave/sessions/${sessionId}/assign-substitute`, {
        substituteCoachId,
        expectedSubstituteCoachId,
      });
      setNotice('Substitute coach assigned, schedules updated, and coaches notified.');
      setShowReassignFor((prev) => ({ ...prev, [sessionId]: false }));
      setManualChoice((prev) => ({ ...prev, [sessionId]: '' }));
      if (selectedLeave) {
        await openSubstituteFinder(selectedLeave.id);
      }
      await loadRequests();
    } catch (err) {
      const msg = err.response?.data?.error?.message ?? 'Failed to assign substitute.';
      setFinderError(msg);
      if (err.response?.status === 409 && selectedLeave) {
        await openSubstituteFinder(selectedLeave.id, { preserveFinderError: true });
        await loadRequests();
      }
    } finally {
      setAssigningId('');
    }
  }

  async function handleCancelAssignment(sessionId) {
    setAssigningId(sessionId);
    setFinderError('');
    setError('');
    setNotice('');
    try {
      await api.delete(`/leave/sessions/${sessionId}/assign-substitute`);
      setNotice('Substitute assignment cancelled and original coach restored.');
      setShowReassignFor((prev) => ({ ...prev, [sessionId]: false }));
      setManualChoice((prev) => ({ ...prev, [sessionId]: '' }));
      if (selectedLeave) {
        await openSubstituteFinder(selectedLeave.id);
      }
      await loadRequests();
    } catch (err) {
      setFinderError(err.response?.data?.error?.message ?? 'Failed to cancel substitute assignment.');
    } finally {
      setAssigningId('');
    }
  }

  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><Check size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>Attendance &amp; Leave Management</h1>
          <p>Review coach leave requests, inspect affected sessions, and assign eligible substitute coaches.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, borderBottom: '1px solid #e5ede7', paddingBottom: 12 }}>
        <button
          type="button"
          onClick={() => setActiveTab('ATTENDANCE')}
          className={activeTab === 'ATTENDANCE' ? 'admin-action' : ''}
          style={activeTab === 'ATTENDANCE' ? undefined : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
        >
          Attendance
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('LEAVE')}
          className={activeTab === 'LEAVE' ? 'admin-action' : ''}
          style={activeTab === 'LEAVE' ? undefined : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
        >
          Leave &amp; Substitutes
        </button>
      </div>

      {activeTab === 'ATTENDANCE' ? (
        <section className="admin-panel" style={{ padding: 24, overflowX: 'auto' }}>
          <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
            <div>
              <h2>Coach attendance records</h2>
              <p>Check-in and check-out history from MySQL</p>
            </div>
          </div>
          {loadingAttendance ? (
            <p style={{ color: '#6b8273' }}>Loading attendance records…</p>
          ) : attendanceRecords.length === 0 ? (
            <div style={{ padding: '24px 0', color: '#6b8273' }}>No attendance records found.</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                  <th style={{ padding: '12px 10px' }}>Coach</th>
                  <th style={{ padding: '12px 10px' }}>Check-in</th>
                  <th style={{ padding: '12px 10px' }}>Check-out</th>
                  <th style={{ padding: '12px 10px' }}>Note</th>
                </tr>
              </thead>
              <tbody>
                {attendanceRecords.map((rec) => (
                  <tr key={rec.id} style={{ borderBottom: '1px solid #edf2ee' }}>
                    <td style={{ padding: '12px 10px', fontWeight: 600 }}>
                      {rec.coach ? `${rec.coach.firstName} ${rec.coach.lastName}` : rec.coachId}
                    </td>
                    <td style={{ padding: '12px 10px' }}>{rec.checkInAt ? new Date(rec.checkInAt).toLocaleString() : '—'}</td>
                    <td style={{ padding: '12px 10px' }}>{rec.checkOutAt ? new Date(rec.checkOutAt).toLocaleString() : '—'}</td>
                    <td style={{ padding: '12px 10px', color: '#5d7465' }}>{rec.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : (
      <>
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={filter === tab ? 'admin-action' : 'welcome-actions'}
            style={
              filter === tab
                ? undefined
                : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }
            }
          >
            {tab === 'ALL' ? 'All requests' : tab.charAt(0) + tab.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      <section className="admin-panel" style={{ padding: 24, marginBottom: 24 }}>
        <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
          <div>
            <h2>Coach leave requests</h2>
            <p>Approving leave does not auto-cancel sessions; assign substitutes below</p>
          </div>
        </div>

        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading leave requests…</p>
        ) : requests.length === 0 ? (
          <div style={{ padding: '24px 0', color: '#6b8273' }}>No leave requests found for this filter.</div>
        ) : (
          <div style={{ display: 'grid', gap: 14 }}>
            {requests.map((lr) => {
              const badge = STATUS_BADGE[lr.status] ?? { label: lr.status, cls: 'next' };
              return (
                <article
                  key={lr.id}
                  style={{
                    border: '1px solid #e5ede7',
                    borderRadius: 10,
                    padding: 18,
                    display: 'grid',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1.0625rem' }}>
                          {lr.coach.firstName} {lr.coach.lastName}
                        </strong>
                        <span className={`session-tag ${badge.cls}`}>{badge.label}</span>
                        <span className="session-tag next">{LEAVE_TYPE_LABEL[lr.type] || lr.type || 'Personal Leave'}</span>
                        {lr.status === 'APPROVED' && lr.awaitingSubstituteCount > 0 && (
                          <span className="session-tag live" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <AlertTriangle size={13} /> {lr.awaitingSubstituteCount} session(s) awaiting substitute
                          </span>
                        )}
                      </div>
                      <div style={{ color: '#5d7465', fontSize: '0.875rem', marginTop: 4 }}>
                        <CalendarDays size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
                        {formatIstDate(lr.startsAt)} – {formatIstDate(lr.endsAt)}
                        {lr.coach.user?.email ? ` · ${lr.coach.user.email}` : ''}
                      </div>
                      <p style={{ margin: '8px 0 0', color: '#1f3b2b' }}>{lr.reason}</p>
                      {lr.affectedSessions?.length > 0 && (
                        <p style={{ margin: '6px 0 0', fontSize: '0.875rem', color: '#6b8273' }}>
                          Assigned sessions in period: <strong>{lr.affectedSessions.length}</strong>
                        </p>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      {lr.status === 'PENDING' && (
                        <>
                          <input
                            type="text"
                            placeholder="Optional remark"
                            value={remarks[lr.id] ?? ''}
                            onChange={(e) => setRemarks((prev) => ({ ...prev, [lr.id]: e.target.value }))}
                            style={{ height: 38, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 6 }}
                          />
                          <button type="button" className="admin-action" style={{ height: 38 }} onClick={() => handleReview(lr.id, 'APPROVED')}>
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReview(lr.id, 'REJECTED')}
                            style={{
                              height: 38,
                              padding: '0 14px',
                              border: '1px solid #e5c9c5',
                              background: '#fff6f5',
                              color: '#a82e22',
                              borderRadius: 8,
                              fontWeight: 600,
                            }}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {lr.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => openSubstituteFinder(lr.id)}
                          style={{
                            height: 38,
                            padding: '0 14px',
                            border: '1px solid #cce0d2',
                            background: '#f7faf8',
                            color: '#194a34',
                            borderRadius: 8,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Users size={15} /> Smart Substitute Finder
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selectedLeave && (
        <section className="admin-panel" style={{ padding: 24 }}>
          <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
            <div>
              <h2>
                Affected sessions for {selectedLeave.coach.firstName} {selectedLeave.coach.lastName}
              </h2>
              <p>
                {formatIstDate(selectedLeave.startsAt)} – {formatIstDate(selectedLeave.endsAt)} · Eligible coaches ranked least busy first
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="admin-action-secondary"
                style={{ height: 34, padding: '0 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                disabled={loadingSessions}
                onClick={() => openSubstituteFinder(selectedLeave.id)}
                title="Refresh coach availability and recommendations"
              >
                <RefreshCw size={14} /> Refresh
              </button>
              <button type="button" onClick={() => setSelectedLeave(null)} style={{ border: 0, background: 'transparent' }} aria-label="Close">
                <X size={20} />
              </button>
            </div>
          </div>

          <div style={{ background: '#f4faf6', border: '1px solid #d5e6da', borderRadius: 8, padding: '12px 14px', marginBottom: 16, fontSize: '0.84rem', color: '#274c35' }}>
            <strong>How does Smart Substitute Finder work?</strong>
            <div style={{ marginTop: 4 }}>
              It scans all active coaches, excludes anyone on approved leave or already booked during the session window (IST), checks batch compatibility, and ranks eligible coaches by lowest daily and weekly session workload.
            </div>
          </div>

          {finderError && (
            <div className="login-error" role="alert" style={{ marginBottom: 14 }}>{finderError}</div>
          )}

          {loadingSessions ? (
            <p style={{ color: '#6b8273' }}>Finding eligible substitutes…</p>
          ) : requiresApproval ? (
            <div style={{ padding: '16px 0', color: '#a82e22' }}>
              This leave request must be approved before substitutes can be assigned.
            </div>
          ) : affectedSessions.length === 0 ? (
            <div style={{ padding: '16px 0', color: '#6b8273' }}>No scheduled sessions fall within this leave period.</div>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              {/* Step 1: Select an affected session */}
              <div>
                <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#194a34', marginBottom: 8 }}>
                  Affected scheduled sessions ({affectedSessions.length}) — select a session:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                  {affectedSessions.map((sess) => {
                    const isSelected = sess.id === selectedSessionId;
                    const hasValidSub = Boolean(sess.substituteCoach && sess.coachId !== selectedLeave.coachId && !sess.substituteOnLeave);
                    return (
                      <button
                        key={sess.id}
                        type="button"
                        onClick={() => setSelectedSessionId(sess.id)}
                        style={{
                          textAlign: 'left',
                          padding: 12,
                          borderRadius: 10,
                          border: isSelected ? '2px solid #194a34' : '1px solid #dce8df',
                          background: isSelected ? '#f4faf6' : '#fff',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong>{sess.batch?.name}</strong>
                          {hasValidSub ? (
                            <span className="session-tag done">Assigned</span>
                          ) : (
                            <span className="session-tag live">Needs Sub</span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: '#5d7465', marginTop: 4 }}>
                          {formatIstDateTime(sess.scheduledStart)} – {formatIstTime(sess.scheduledEnd)} IST
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Eligible substitutes for the selected session */}
              {affectedSessions
                .filter((s) => s.id === selectedSessionId)
                .map((sess) => {
                  const isAssigned = Boolean(sess.substituteCoach && sess.coachId !== selectedLeave.coachId && !sess.substituteOnLeave);
                  const subNeedsReplacement = Boolean(sess.substituteOnLeave || (sess.substituteCoach && sess.coachId === selectedLeave.coachId));
                  const showCandidates = !isAssigned || Boolean(showReassignFor[sess.id]);
                  return (
                    <article key={sess.id} style={{ border: '1px solid #e5ede7', borderRadius: 10, padding: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                        <div>
                          <strong style={{ fontSize: '1rem' }}>{sess.batch?.name}</strong>
                          <div style={{ color: '#5d7465', fontSize: '0.875rem', marginTop: 2 }}>
                            {formatIstDateTime(sess.scheduledStart)} – {formatIstTime(sess.scheduledEnd)} IST
                          </div>
                          {sess.excludedSummary && (sess.excludedSummary.onLeave > 0 || sess.excludedSummary.timeClash > 0) && (
                            <div style={{ fontSize: '0.78rem', color: '#6b8273', marginTop: 2 }}>
                              Excluded: {sess.excludedSummary.onLeave} on approved leave, {sess.excludedSummary.timeClash} with time clash
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {isAssigned ? (
                            <>
                              <span className="session-tag done" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <UserCheck size={14} /> Substitute: {sess.substituteCoach.firstName} {sess.substituteCoach.lastName}
                              </span>
                              <button
                                type="button"
                                className="admin-action-secondary"
                                style={{ height: 32, padding: '0 10px', fontSize: '0.78rem' }}
                                disabled={assigningId === sess.id}
                                onClick={() => setShowReassignFor((p) => ({ ...p, [sess.id]: !p[sess.id] }))}
                              >
                                {showReassignFor[sess.id] ? 'Hide options' : 'Change substitute'}
                              </button>
                              <button
                                type="button"
                                disabled={assigningId === sess.id}
                                onClick={() => handleCancelAssignment(sess.id)}
                                style={{
                                  height: 32,
                                  padding: '0 10px',
                                  fontSize: '0.78rem',
                                  border: '1px solid #e5c9c5',
                                  background: '#fff6f5',
                                  color: '#a82e22',
                                  borderRadius: 8,
                                  fontWeight: 600,
                                }}
                              >
                                {assigningId === sess.id ? 'Updating…' : 'Cancel assignment'}
                              </button>
                            </>
                          ) : subNeedsReplacement ? (
                            <span className="session-tag live">
                              Previous sub ({sess.substituteCoach?.firstName} {sess.substituteCoach?.lastName}) is on leave — needs replacement
                            </span>
                          ) : (
                            <span className="session-tag live">Awaiting substitute</span>
                          )}
                        </div>
                      </div>

                      {showCandidates && (
                        sess.suggestions.length === 0 ? (
                          <div style={{ color: '#a82e22', fontSize: '0.875rem', background: '#fff5f4', padding: '10px 12px', borderRadius: 8 }}>
                            {sess.excludedSummary?.totalCandidates === 0
                              ? 'No other active coaches are available in the academy to substitute for this session.'
                              : 'No eligible substitute coach is available for this time slot (all active coaches are either on approved leave or already booked).'}
                          </div>
                        ) : (
                          <div style={{ display: 'grid', gap: 10 }}>
                            <div style={{ fontSize: '0.875rem', color: '#5d7465', fontWeight: 600 }}>
                              Eligible substitutes (ranked by least workload):
                            </div>
                            <div style={{ display: 'grid', gap: 8 }}>
                              {sess.suggestions.slice(0, 3).map((sug, idx) => (
                                <div
                                  key={sug.coachId}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: 10,
                                    border: '1px solid #dce8df',
                                    background: idx === 0 ? '#f4faf6' : '#fafcfa',
                                    borderRadius: 8,
                                    padding: '10px 12px',
                                  }}
                                >
                                  <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                      <strong style={{ color: '#194a34' }}>{sug.name}</strong>
                                      {idx === 0 && <span className="session-tag done">Best Match</span>}
                                      {sug.batchAssigned && <span className="session-tag next">Batch Coach</span>}
                                      <span className="session-tag next">
                                        Workload: {sug.workloadLevel || 'Low'} ({sug.daySessions} today · {sug.weekSessions} this week)
                                      </span>
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: '#4a6353', marginTop: 4 }}>
                                      {sug.eligibilityReason}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    className="admin-action"
                                    style={{ height: 34, padding: '0 12px', fontSize: '0.8125rem' }}
                                    disabled={assigningId === sess.id}
                                    onClick={() => handleAssignSubstitute(sess.id, sug.coachId, sess.substituteCoachId ?? null)}
                                  >
                                    {assigningId === sess.id ? 'Assigning…' : 'Assign Substitute'}
                                  </button>
                                </div>
                              ))}
                            </div>

                            {sess.suggestions.length > 3 && (
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                <select
                                  value={manualChoice[sess.id] ?? ''}
                                  onChange={(e) => setManualChoice((prev) => ({ ...prev, [sess.id]: e.target.value }))}
                                  style={{ height: 38, padding: '0 10px', border: '1px solid #d4ded6', borderRadius: 6 }}
                                >
                                  <option value="">Select another eligible coach…</option>
                                  {sess.suggestions.slice(3).map((sug) => (
                                    <option key={sug.coachId} value={sug.coachId}>
                                      {sug.name} — {sug.workloadLevel || 'Low'} ({sug.daySessions} today · {sug.weekSessions} this week)
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="admin-action"
                                  style={{ height: 38 }}
                                  disabled={!manualChoice[sess.id] || assigningId === sess.id}
                                  onClick={() => handleAssignSubstitute(sess.id, manualChoice[sess.id], sess.substituteCoachId ?? null)}
                                >
                                  Assign selected
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      )}
                    </article>
                  );
                })}
            </div>
          )}
        </section>
      )}
      </>
      )}
    </main>
  );
}
