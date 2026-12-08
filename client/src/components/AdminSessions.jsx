import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays, Check, Clock3, MapPin,
  Play, Plus, Search, X,
} from 'lucide-react';
import {
  cancelSession,
  completeSession,
  createSession,
  getSessions,
  startSession,
  updateSession,
} from '../services/sessionService.js';
import { getCoaches } from '../services/coachService.js';
import PaginationControls from './PaginationControls.jsx';

const PAGE_SIZE = 15;

export default function AdminSessions() {
  const [sessions, setSessions] = useState([]);
  const [coaches, setCoaches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCoachId, setSelectedCoachId] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');
  const abortRef = useRef(null);

  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedSession, setSelectedSession] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [formData, setFormData] = useState({
    title: '',
    trainingType: 'Batting',
    coachId: '',
    batchName: 'Under 14 · Cricket',
    location: 'Ground 1',
    date: todayStr,
    startTime: '07:00',
    endTime: '08:30',
    description: '',
  });

  const loadData = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const [sessionList, coachList] = await Promise.all([
        getSessions({}, { signal: controller.signal }),
        getCoaches({ signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      setSessions(Array.isArray(sessionList) ? sessionList : []);
      const safeCoaches = Array.isArray(coachList) ? coachList : [];
      setCoaches(safeCoaches);
      if (safeCoaches.length > 0) {
        setFormData((prev) => (prev.coachId ? prev : { ...prev, coachId: safeCoaches[0].id }));
      }
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load training sessions', err);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener('academy:sessions-updated', handleUpdate);
    window.addEventListener('academy:coaches-updated', handleUpdate);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:sessions-updated', handleUpdate);
      window.removeEventListener('academy:coaches-updated', handleUpdate);
    };
  }, [loadData]);

  // Summary counts
  const ongoingCount = useMemo(() => sessions.filter((s) => s.status === 'Ongoing').length, [sessions]);
  const upcomingCount = useMemo(() => sessions.filter((s) => s.status === 'Upcoming').length, [sessions]);
  const completedCount = useMemo(() => sessions.filter((s) => s.status === 'Completed').length, [sessions]);

  // Filtering
  const filteredSessions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return sessions.filter((s) => {
      const matchesSearch =
        q === '' ||
        s.title.toLowerCase().includes(q) ||
        s.coachName?.toLowerCase().includes(q) ||
        s.batchName?.toLowerCase().includes(q) ||
        s.location?.toLowerCase().includes(q);

      const matchesStatus = statusFilter === 'ALL' || s.status === statusFilter;
      const matchesType = typeFilter === 'ALL' || s.trainingType === typeFilter;
      const matchesCoach = selectedCoachId === 'ALL' || s.coachId === selectedCoachId;

      return matchesSearch && matchesStatus && matchesType && matchesCoach;
    });
  }, [sessions, searchQuery, statusFilter, typeFilter, selectedCoachId]);

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedSessions = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredSessions.slice(start, start + PAGE_SIZE);
  }, [filteredSessions, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, typeFilter, selectedCoachId]);

  // Create Session
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    try {
      const coach = coaches.find((c) => c.id === formData.coachId);
      await createSession({
        ...formData,
        coachName: coach ? coach.name : 'Assigned Coach',
      });
      setNoticeType('success');
      setNotice(`Training session "${formData.title}" created and assigned to ${coach?.name || 'coach'}.`);
      setShowCreateModal(false);
      setFormData({
        title: '',
        trainingType: 'Batting',
        coachId: coaches[0]?.id || '',
        batchName: 'Under 14 · Cricket',
        location: 'Ground 1',
        date: todayStr,
        startTime: '07:00',
        endTime: '08:30',
        description: '',
      });
      await loadData();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not schedule session.');
    }
  };

  // Edit / Reschedule
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selectedSession) return;
    try {
      await updateSession(selectedSession.id, formData);
      setNoticeType('success');
      setNotice(`Session "${formData.title}" updated successfully.`);
      setShowEditModal(false);
      setSelectedSession(null);
      await loadData();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Failed to update session.');
    }
  };

  // Cancel Session
  const handleCancelSubmit = async (e) => {
    e.preventDefault();
    if (!selectedSession) return;
    try {
      await cancelSession(selectedSession.id, cancelReason);
      setNoticeType('success');
      setNotice(`Session "${selectedSession.title}" has been cancelled.`);
      setShowCancelModal(false);
      setSelectedSession(null);
      setCancelReason('');
      await loadData();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Failed to cancel session.');
    }
  };

  // Start Session
  const handleStartSession = async (id, title) => {
    try {
      await startSession(id);
      setNoticeType('success');
      setNotice(`Session "${title}" started. Assigned coach status updated to In Session.`);
      await loadData();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not start session.');
    }
  };

  // Complete Session
  const handleCompleteSession = async (id, title) => {
    try {
      await completeSession(id);
      setNoticeType('success');
      setNotice(`Session "${title}" marked completed. Assigned coach status updated to Free.`);
      await loadData();
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Could not complete session.');
    }
  };

  const openEditModal = (session) => {
    setSelectedSession(session);
    setFormData({
      title: session.title,
      trainingType: session.trainingType || 'Batting',
      coachId: session.coachId,
      batchName: session.batchName || 'Under 14 · Cricket',
      location: session.location || 'Ground 1',
      date: session.date || todayStr,
      startTime: session.startTime,
      endTime: session.endTime,
      description: session.description || '',
    });
    setShowEditModal(true);
  };

  const openCancelModal = (session) => {
    setSelectedSession(session);
    setCancelReason('');
    setShowCancelModal(true);
  };

  return (
    <main className="section-content admin-sessions-content">
      {/* Page Header */}
      <div className="section-heading">
        <span className="section-icon">
          <Clock3 size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · OPERATIONS</span>
          <h1>Training Sessions</h1>
          <p>Create, assign, reschedule, and monitor academy training sessions across grounds.</p>
        </div>
        <div className="header-actions-right">
          <button
            type="button"
            className="admin-action"
            onClick={() => setShowCreateModal(true)}
          >
            <Plus size={16} />
            <span>Schedule Session</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <section className="coaches-overview-grid" aria-label="Session Overview Summary">
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon blue">
              <Clock3 size={19} />
            </span>
            <span className="summary-card-tag blue-tag">ACTIVE</span>
          </div>
          <span className="admin-metric-label">Ongoing Sessions</span>
          <strong className="admin-metric-value">{ongoingCount}</strong>
          <span className="admin-metric-meta blue-meta">
            <Clock3 size={13} />
            <span>Currently on pitch</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon gold">
              <CalendarDays size={19} />
            </span>
            <span className="summary-card-tag gold-tag">SCHEDULED</span>
          </div>
          <span className="admin-metric-label">Upcoming Sessions</span>
          <strong className="admin-metric-value">{upcomingCount}</strong>
          <span className="admin-metric-meta flat">
            <CalendarDays size={13} />
            <span>Ready for training</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon green">
              <Check size={19} />
            </span>
            <span className="summary-card-tag green-tag">FINISHED</span>
          </div>
          <span className="admin-metric-label">Completed Today</span>
          <strong className="admin-metric-value">{completedCount}</strong>
          <span className="admin-metric-meta up">
            <Check size={13} />
            <span>Practice recorded</span>
          </span>
        </article>
      </section>

      {/* Sessions Toolbar and Panel */}
      <section className="admin-panel sessions-panel">
        <div className="panel-title-row coaches-panel-header">
          <div>
            <h2>Academy Training Schedule</h2>
            <p>Live session roster with assigned coaching staff</p>
          </div>
          <div className="coaches-toolbar">
            {/* Search */}
            <div className="coaches-search-input">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                placeholder="Search sessions or coach..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Status Filter */}
            <div className="coaches-filter-pills" role="tablist">
              {['ALL', 'Ongoing', 'Upcoming', 'Completed', 'Cancelled'].map((st) => (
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

            {/* Type Filter */}
            <select
              className="table-select-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by training focus"
            >
              <option value="ALL">All Disciplines</option>
              <option value="Batting">Batting</option>
              <option value="Bowling">Bowling</option>
              <option value="Fielding">Fielding</option>
              <option value="Fitness">Fitness</option>
              <option value="General Practice">General Practice</option>
            </select>

            {/* Coach Filter */}
            <select
              className="table-select-filter"
              value={selectedCoachId}
              onChange={(e) => setSelectedCoachId(e.target.value)}
              aria-label="Filter by coach"
            >
              <option value="ALL">All Coaches</option>
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Sessions Table */}
        {filteredSessions.length === 0 ? (
          <div className="coaches-empty-state">
            <span className="empty-state-icon">
              <Clock3 size={32} />
            </span>
            <h3>No sessions found</h3>
            <p>No training sessions match your selected filters.</p>
            <button
              type="button"
              className="admin-action"
              onClick={() => {
                setStatusFilter('ALL');
                setTypeFilter('ALL');
                setSelectedCoachId('ALL');
                setSearchQuery('');
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="coaches-table-wrap">
            <table className="coaches-table sessions-table">
              <thead>
                <tr>
                  <th>Session Title &amp; Focus</th>
                  <th>Assigned Coach</th>
                  <th>Facility Location</th>
                  <th>Date &amp; Timing</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedSessions.map((session) => (
                  <tr key={session.id} className="coaches-table-row">
                    <td>
                      <div className="session-title-cell">
                        <strong>{session.title}</strong>
                        <span className="session-batch-meta">
                          {session.batchName} <i>·</i> <span className="spec-chip">{session.trainingType}</span>
                        </span>
                      </div>
                    </td>

                    <td>
                      <div className="session-coach-cell">
                        <strong>{session.coachName || 'Unassigned'}</strong>
                        <small>Coaching Staff</small>
                      </div>
                    </td>

                    <td>
                      <span className="session-location-tag">
                        <MapPin size={12} /> {session.location}
                      </span>
                    </td>

                    <td>
                      <div className="session-time-cell">
                        <strong>{session.startTime} – {session.endTime}</strong>
                        <small>{session.date}</small>
                      </div>
                    </td>

                    <td>
                      <span
                        className={`session-tag ${
                          session.status === 'Completed'
                            ? 'done'
                            : session.status === 'Ongoing'
                            ? 'live'
                            : session.status === 'Cancelled'
                            ? 'cancelled'
                            : 'next'
                        }`}
                      >
                        {session.status}
                      </span>
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div className="session-actions-row">
                        {session.status === 'Upcoming' && (
                          <button
                            type="button"
                            className="session-action-btn start-btn"
                            title="Start session"
                            onClick={() => handleStartSession(session.id, session.title)}
                          >
                            <Play size={13} /> Start
                          </button>
                        )}
                        {session.status === 'Ongoing' && (
                          <button
                            type="button"
                            className="session-action-btn complete-btn"
                            title="Complete session"
                            onClick={() => handleCompleteSession(session.id, session.title)}
                          >
                            <Check size={13} /> Complete
                          </button>
                        )}
                        {session.status !== 'Completed' && session.status !== 'Cancelled' && (
                          <>
                            <button
                              type="button"
                              className="session-action-btn edit-btn"
                              title="Reschedule / Edit session"
                              onClick={() => openEditModal(session)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="session-action-btn cancel-btn"
                              title="Cancel session"
                              onClick={() => openCancelModal(session)}
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="coaches-panel-footer">
          <div className="footer-summary">
            Showing <strong>{paginatedSessions.length}</strong> of <strong>{filteredSessions.length}</strong> training sessions
          </div>
          <PaginationControls
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filteredSessions.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="sessions"
          />
        </div>
      </section>

      {/* CREATE SESSION MODAL */}
      {showCreateModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="create-session-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">ACADEMY OPERATIONS</span>
                <h2 id="create-session-title">Schedule Training Session</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowCreateModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="modal-form">
              <div className="form-group">
                <label htmlFor="sess-title">Session Title *</label>
                <input
                  id="sess-title"
                  type="text"
                  placeholder="e.g. U-14 Cricket · Batting basics"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="sess-type">Training Focus *</label>
                  <select
                    id="sess-type"
                    value={formData.trainingType}
                    onChange={(e) => setFormData({ ...formData, trainingType: e.target.value })}
                  >
                    <option value="Batting">Batting</option>
                    <option value="Bowling">Bowling</option>
                    <option value="Fielding">Fielding</option>
                    <option value="Fitness">Fitness</option>
                    <option value="General Practice">General Practice</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="sess-coach">Assign Coach *</label>
                  <select
                    id="sess-coach"
                    value={formData.coachId}
                    onChange={(e) => setFormData({ ...formData, coachId: e.target.value })}
                    required
                  >
                    {coaches.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="sess-batch">Group / Batch *</label>
                  <input
                    id="sess-batch"
                    type="text"
                    placeholder="e.g. Under 14 · Cricket"
                    value={formData.batchName}
                    onChange={(e) => setFormData({ ...formData, batchName: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="sess-loc">Ground Location *</label>
                  <select
                    id="sess-loc"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  >
                    <option value="Ground 1">Ground 1</option>
                    <option value="Ground 2">Ground 2</option>
                    <option value="Indoor Nets">Indoor Nets</option>
                    <option value="Fitness Center">Fitness Center</option>
                  </select>
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="sess-date">Date *</label>
                  <input
                    id="sess-date"
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                  />
                </div>

                <div className="form-row-2">
                  <div className="form-group">
                    <label htmlFor="sess-start">Start Time *</label>
                    <input
                      id="sess-start"
                      type="time"
                      value={formData.startTime}
                      onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sess-end">End Time *</label>
                    <input
                      id="sess-end"
                      type="time"
                      value={formData.endTime}
                      onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="sess-desc">Training Drill Objectives</label>
                <textarea
                  id="sess-desc"
                  rows={2}
                  className="modal-textarea"
                  placeholder="Specific focus drills, tactical targets, equipment needed..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-action"
                  disabled={!formData.title.trim() || !formData.coachId}
                >
                  Schedule &amp; Notify Coach
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT / RESCHEDULE MODAL */}
      {showEditModal && selectedSession && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="edit-session-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">RESCHEDULE / EDIT</span>
                <h2 id="edit-session-title">Edit Session Details</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowEditModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="modal-form">
              <div className="form-group">
                <label>Title *</label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Date *</label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Assign Coach *</label>
                  <select
                    value={formData.coachId}
                    onChange={(e) => setFormData({ ...formData, coachId: e.target.value })}
                    required
                  >
                    {coaches.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Start Time *</label>
                  <input
                    type="time"
                    value={formData.startTime}
                    onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>End Time *</label>
                  <input
                    type="time"
                    value={formData.endTime}
                    onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => setShowEditModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="admin-action">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCEL MODAL */}
      {showCancelModal && selectedSession && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">SESSION CANCELLATION</span>
                <h2 id="cancel-title">Cancel Session</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowCancelModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCancelSubmit} className="modal-form">
              <p className="cancel-prompt">
                Are you sure you want to cancel <strong>"{selectedSession.title}"</strong> scheduled for {selectedSession.date} ({selectedSession.startTime})?
              </p>
              <div className="form-group">
                <label htmlFor="cancel-reason">Cancellation Reason *</label>
                <textarea
                  id="cancel-reason"
                  rows={3}
                  className="modal-textarea"
                  placeholder="e.g. Rain / Pitch conditions, facility maintenance, emergency..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  required
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => setShowCancelModal(false)}
                >
                  Keep Session
                </button>
                <button
                  type="submit"
                  className="admin-action-danger"
                  disabled={!cancelReason.trim()}
                >
                  Confirm Cancellation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
