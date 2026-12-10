import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownAZ, ArrowUpAZ, Check, Clock3, Dumbbell, Eye,
  Plus, RotateCcw, Search, ShieldCheck, UserCheck, UserX, X,
} from 'lucide-react';
import {
  addCoach,
  getCoaches,
  resetCoaches,
  updateCoachPayRate,
} from '../services/coachService.js';
import CoachProfileModal from './CoachProfileModal.jsx';
import PaginationControls from './PaginationControls.jsx';

const PAGE_SIZE = 15;

function getInitials(name) {
  if (!name) return 'C';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

function getStatusSlug(status) {
  switch (status) {
    case 'In Session':
      return 'status-in-session';
    case 'Free':
      return 'status-free';
    case 'Absent':
      return 'status-absent';
    default:
      return 'status-free';
  }
}

export default function CoachesDashboard() {
  const [coaches, setCoaches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState('asc'); // 'asc' | 'desc'
  const [activeTab, setActiveTab] = useState('roster'); // 'roster' | 'workload'
  const [currentPage, setCurrentPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [selectedCoachId, setSelectedCoachId] = useState(null);
  const [editingRateId, setEditingRateId] = useState(null);
  const [rateForm, setRateForm] = useState({ compensationType: 'PER_SESSION', payRate: '' });
  const [savingRate, setSavingRate] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const abortRef = useRef(null);
  const [newCoach, setNewCoach] = useState({
    name: '',
    role: '',
    specialization: 'Batting Specialist',
    phone: '',
    email: '',
    experience: '5 years',
    bio: '',
  });

  const loadCoaches = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const data = await getCoaches({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setCoaches(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load coaches', err);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadCoaches();
    function handleUpdate(event) {
      if (Array.isArray(event?.detail)) {
        setCoaches(event.detail);
      } else {
        loadCoaches();
      }
    }

    window.addEventListener('academy:coaches-updated', handleUpdate);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:coaches-updated', handleUpdate);
    };
  }, [loadCoaches]);

  // Summary counts
  const { inSessionCount, freeCount, absentCount, presentCount, workloadTotals } = useMemo(() => {
    let inSession = 0;
    let free = 0;
    let absent = 0;
    let sessionsToday = 0;
    let weeklySessions = 0;
    let hours = 0;

    for (const c of coaches) {
      if (c.status === 'In Session') inSession += 1;
      else if (c.status === 'Free') free += 1;
      else if (c.status === 'Absent') absent += 1;

      sessionsToday += c.sessionsToday || 0;
      weeklySessions += c.totalSessions || 0;
      hours += c.coachingHours || 0;
    }

    return {
      inSessionCount: inSession,
      freeCount: free,
      absentCount: absent,
      presentCount: inSession + free,
      workloadTotals: { sessionsToday, weeklySessions, hours },
    };
  }, [coaches]);

  // Filtered and sorted coaches
  const filteredCoaches = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const filtered = coaches.filter((coach) => {
      const matchesSearch =
        q === '' ||
        coach.name.toLowerCase().includes(q) ||
        (coach.role && coach.role.toLowerCase().includes(q)) ||
        (coach.specialization && coach.specialization.toLowerCase().includes(q));

      const matchesStatus =
        statusFilter === 'ALL' || coach.status === statusFilter;

      return matchesSearch && matchesStatus;
    });

    return filtered.sort((a, b) => {
      const cmp = a.name.localeCompare(b.name);
      return sortOrder === 'asc' ? cmp : -cmp;
    });
  }, [coaches, searchQuery, statusFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredCoaches.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedCoaches = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredCoaches.slice(start, start + PAGE_SIZE);
  }, [filteredCoaches, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, sortOrder]);

  async function handleAddCoachSubmit(e) {
    e.preventDefault();
    if (!newCoach.name.trim()) return;

    try {
      const updated = await addCoach(newCoach);
      setCoaches(updated);
      setNotice(`Coach "${newCoach.name.trim()}" registered successfully.`);
      setShowAddModal(false);
      setNewCoach({
        name: '',
        role: '',
        specialization: 'Batting Specialist',
        phone: '',
        email: '',
        experience: '5 years',
        bio: '',
      });
    } catch {
      setNotice('Could not register coach. Please try again.');
    }
  }

  function handleReset() {
    const defaultRoster = resetCoaches();
    setCoaches(defaultRoster);
    setSearchQuery('');
    setStatusFilter('ALL');
    setNotice('Coaches roster reset to default academy records.');
  }

  return (
    <main className="section-content coaches-dashboard-content">
      {/* Page Header */}
      <div className="section-heading coaches-header">
        <span className="section-icon">
          <Dumbbell size={24} />
        </span>
        <div className="coaches-header-titles">
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>Coaches</h1>
          <p>Coach profiles, workload statistics, and live attendance tracking.</p>
        </div>
        <div className="coaches-header-actions">
          <div className="coaches-view-tabs" role="tablist">
            <button
              type="button"
              className={`view-tab-btn ${activeTab === 'roster' ? 'active' : ''}`}
              onClick={() => setActiveTab('roster')}
            >
              All Coaches
            </button>
            <button
              type="button"
              className={`view-tab-btn ${activeTab === 'workload' ? 'active' : ''}`}
              onClick={() => setActiveTab('workload')}
            >
              Workload Overview
            </button>
          </div>
          <button
            type="button"
            className="admin-action-secondary"
            onClick={handleReset}
            title="Reset to default coach roster"
          >
            <RotateCcw size={14} />
            <span>Reset demo</span>
          </button>
          <button
            type="button"
            className="admin-action"
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={16} />
            <span>Add coach</span>
          </button>
        </div>
      </div>

      {/* View-Only Admin Notice */}
      <div className="preview-alert view-only-alert">
        <ShieldCheck size={16} />
        <span>
          <strong>Admin View-Only</strong> · Live coach availability statuses are self-managed by each coach. Click any coach to inspect their full profile and workload.
        </span>
      </div>

      {/* PHASE 2.1: COACH OVERVIEW CARDS */}
      <section className="coaches-overview-grid" aria-label="Coaches Overview Summary">
        {/* Card 1: Present Today */}
        <article
          className={`admin-metric coaches-summary-card present-card ${
            statusFilter === 'Present' ? 'card-filter-active' : ''
          }`}
        >
          <div className="admin-metric-head">
            <span className="admin-metric-icon green" aria-hidden="true">
              <UserCheck size={19} />
            </span>
            <span className="summary-card-tag green-tag">REPORTED</span>
          </div>
          <span className="admin-metric-label">Present Today</span>
          <strong className="admin-metric-value">{presentCount}</strong>
          <span className="admin-metric-meta up">
            <Check size={13} />
            <span>
              {inSessionCount} in session · {freeCount} free
            </span>
          </span>
        </article>

        {/* Card 2: In Session */}
        <article
          className={`admin-metric coaches-summary-card session-card ${
            statusFilter === 'In Session' ? 'card-filter-active' : ''
          }`}
          onClick={() =>
            setStatusFilter(statusFilter === 'In Session' ? 'ALL' : 'In Session')
          }
          title="Click to filter by In Session"
        >
          <div className="admin-metric-head">
            <span className="admin-metric-icon blue" aria-hidden="true">
              <Clock3 size={19} />
            </span>
            <span className="summary-card-tag blue-tag">ON GROUND</span>
          </div>
          <span className="admin-metric-label">In Session</span>
          <strong className="admin-metric-value">{inSessionCount}</strong>
          <span className="admin-metric-meta blue-meta">
            <Clock3 size={13} />
            <span>Conducting training now</span>
          </span>
        </article>

        {/* Card 3: Absent */}
        <article
          className={`admin-metric coaches-summary-card absent-card ${
            statusFilter === 'Absent' ? 'card-filter-active' : ''
          }`}
          onClick={() =>
            setStatusFilter(statusFilter === 'Absent' ? 'ALL' : 'Absent')
          }
          title="Click to filter by Absent"
        >
          <div className="admin-metric-head">
            <span className="admin-metric-icon rose" aria-hidden="true">
              <UserX size={19} />
            </span>
            <span className="summary-card-tag rose-tag">OFF DUTY</span>
          </div>
          <span className="admin-metric-label">Absent</span>
          <strong className="admin-metric-value">{absentCount}</strong>
          <span className="admin-metric-meta down">
            <UserX size={13} />
            <span>Not reported today</span>
          </span>
        </article>
      </section>

      {/* MAIN VIEW: TAB 1 (ALL COACHES TABLE) OR TAB 2 (WORKLOAD OVERVIEW) */}
      {activeTab === 'roster' ? (
        <section className="admin-panel coaches-table-panel" aria-labelledby="all-coaches-title">
          <div className="panel-title-row coaches-panel-header">
            <div>
              <h2 id="all-coaches-title">All Coaches</h2>
              <p>Every registered coach in the academy and their live attendance status</p>
            </div>
            <div className="coaches-toolbar">
              {/* Search Input */}
              <div className="coaches-search-input">
                <Search size={14} aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Search coach or specialization..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search coaches by name"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search query"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Status Filter Tabs */}
              <div className="coaches-filter-pills" role="tablist" aria-label="Status filters">
                <button
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === 'ALL'}
                  className={`filter-pill ${statusFilter === 'ALL' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('ALL')}
                >
                  All <i>{coaches.length}</i>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === 'In Session'}
                  className={`filter-pill blue-pill ${statusFilter === 'In Session' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('In Session')}
                >
                  In Session <i>{inSessionCount}</i>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === 'Free'}
                  className={`filter-pill green-pill ${statusFilter === 'Free' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('Free')}
                >
                  Free <i>{freeCount}</i>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === 'Absent'}
                  className={`filter-pill red-pill ${statusFilter === 'Absent' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('Absent')}
                >
                  Absent <i>{absentCount}</i>
                </button>
              </div>

              {/* Sort Order Toggle */}
              <button
                type="button"
                className="coach-sort-btn"
                onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                title={`Sorted ${sortOrder === 'asc' ? 'A to Z' : 'Z to A'}. Click to toggle.`}
              >
                {sortOrder === 'asc' ? <ArrowDownAZ size={16} /> : <ArrowUpAZ size={16} />}
                <span>{sortOrder === 'asc' ? 'A–Z' : 'Z–A'}</span>
              </button>
            </div>
          </div>

          {/* Table / Empty State */}
          {coaches.length === 0 ? (
            <div className="coaches-empty-state">
              <span className="empty-state-icon">
                <Dumbbell size={32} />
              </span>
              <h3>No coaches registered</h3>
              <p>There are currently no registered coaches in the academy system.</p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="admin-action"
                  onClick={() => setShowAddModal(true)}
                >
                  <Plus size={16} />
                  <span>Register coach</span>
                </button>
              </div>
            </div>
          ) : filteredCoaches.length === 0 ? (
            <div className="coaches-empty-state filtered-empty">
              <p>
                No coaches match your search criteria{' '}
                {searchQuery ? `"${searchQuery}"` : ''}
                {statusFilter !== 'ALL' ? ` with status "${statusFilter}"` : ''}.
              </p>
              <button
                type="button"
                className="reset-filters-btn"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="coaches-table-wrap">
              <table className="coaches-table">
                <thead>
                  <tr>
                    <th scope="col" className="col-name">Coach Name</th>
                    <th scope="col" className="col-specialization">Specialization</th>
                    <th scope="col" className="col-sessions">Sessions Today</th>
                    <th scope="col" className="col-payrate">Pay Rate</th>
                    <th scope="col" className="col-actions">Profile</th>
                    <th scope="col" className="col-status">Current Status</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedCoaches.map((coach) => (
                    <tr
                      key={coach.id}
                      className="coaches-table-row clickable-row"
                      onClick={() => setSelectedCoachId(coach.id)}
                      title="Click to view full coach profile"
                    >
                      {/* Coach Name Column */}
                      <td className="col-name">
                        <div className="coach-identity-cell">
                          <span
                            className={`renewal-initial coach-avatar ${coach.color || 'mint'}`}
                            aria-hidden="true"
                          >
                            {getInitials(coach.name)}
                          </span>
                          <div className="coach-info-copy">
                            <strong className="coach-name-text">{coach.name}</strong>
                            <small className="coach-role-text">{coach.phone || coach.email || 'Coaching Staff'}</small>
                          </div>
                        </div>
                      </td>

                      {/* Specialization Column */}
                      <td className="col-specialization">
                        <span className="coach-spec-tag">
                          {coach.specialization || coach.role || 'Cricket Coach'}
                        </span>
                      </td>

                      {/* Sessions Today Column */}
                      <td className="col-sessions">
                        <span className="coach-session-count">
                          <strong>{coach.sessionsToday ?? 0}</strong> session{coach.sessionsToday === 1 ? '' : 's'}
                        </span>
                      </td>

                      {/* Pay Rate Column */}
                      <td className="col-payrate" onClick={(e) => e.stopPropagation()}>
                        {editingRateId === coach.id ? (
                          <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <select
                              value={rateForm.compensationType}
                              onChange={(e) => setRateForm((prev) => ({ ...prev, compensationType: e.target.value }))}
                              style={{ padding: '2px 4px', fontSize: '12px' }}
                            >
                              <option value="PER_SESSION">Per Session</option>
                              <option value="MONTHLY_SALARY">Monthly</option>
                            </select>
                            <input
                              type="number"
                              min="0"
                              step="50"
                              value={rateForm.payRate}
                              onChange={(e) => setRateForm((prev) => ({ ...prev, payRate: e.target.value }))}
                              placeholder="₹"
                              style={{ width: '72px', padding: '2px 6px', fontSize: '12px' }}
                            />
                            <button
                              type="button"
                              disabled={savingRate || rateForm.payRate === ''}
                              onClick={async () => {
                                setSavingRate(true);
                                try {
                                  await updateCoachPayRate(coach.id, rateForm);
                                  setEditingRateId(null);
                                  await loadCoaches();
                                } catch (err) {
                                  setToast({ type: 'error', message: err.message || 'Failed to update pay rate.' });
                                } finally {
                                  setSavingRate(false);
                                }
                              }}
                              className="view-profile-btn"
                            >
                              <Check size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRateId(null)}
                              className="view-profile-btn"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '13px', color: coach.rateConfigured ? 'inherit' : '#b45309' }}>
                              {coach.rateConfigured && coach.payRate !== null
                                ? `₹${Number(coach.payRate).toLocaleString('en-IN')} / ${coach.compensationType === 'MONTHLY_SALARY' ? 'mo' : 'session'}`
                                : 'Not set'}
                            </span>
                            <button
                              type="button"
                              className="view-profile-btn"
                              onClick={() => {
                                setEditingRateId(coach.id);
                                setRateForm({
                                  compensationType: coach.compensationType || 'PER_SESSION',
                                  payRate: coach.payRate !== null && coach.payRate !== undefined ? String(coach.payRate) : '',
                                });
                              }}
                            >
                              Edit
                            </button>
                          </div>
                        )}
                      </td>

                      {/* View Profile Action Column */}
                      <td className="col-actions">
                        <button
                          type="button"
                          className="view-profile-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCoachId(coach.id);
                          }}
                        >
                          <Eye size={13} />
                          <span>View</span>
                        </button>
                      </td>

                      {/* Current Status Column (RIGHT SIDE — VIEW ONLY FOR ADMIN) */}
                      <td className="col-status">
                        <div className="coach-status-container">
                          <span
                            className={`coach-status-badge ${getStatusSlug(coach.status)} status-badge-viewonly`}
                            title={`Status: ${coach.status} (Managed by coach)`}
                          >
                            <span className="status-indicator-dot" aria-hidden="true" />
                            <span className="status-badge-text">{coach.status}</span>
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Table Footer */}
          <div className="coaches-panel-footer">
            <div className="footer-legend">
              <span><strong>Legend:</strong></span>
              <span className="legend-item"><i className="legend-dot in-session" /> In Session (Blue)</span>
              <span className="legend-item"><i className="legend-dot free" /> Free (Green)</span>
              <span className="legend-item"><i className="legend-dot absent" /> Absent (Red)</span>
            </div>
            <div className="footer-summary">
              Showing <strong>{paginatedCoaches.length}</strong> of <strong>{filteredCoaches.length}</strong> coaches
            </div>
            <PaginationControls
              currentPage={safePage}
              totalPages={totalPages}
              totalItems={filteredCoaches.length}
              pageSize={PAGE_SIZE}
              onPageChange={setCurrentPage}
              itemLabel="coaches"
            />
          </div>
        </section>
      ) : (
        /* PHASE 2.4: COACH WORKLOAD OVERVIEW */
        <section className="admin-panel coach-workload-panel">
          <div className="panel-title-row">
            <div>
              <h2>Coach Workload Overview</h2>
              <p>Workload distribution, scheduled sessions and coaching hours across all staff</p>
            </div>
            <button
              type="button"
              className="admin-action-secondary"
              onClick={() => setActiveTab('roster')}
            >
              Back to coaches list
            </button>
          </div>

          <div className="workload-summary-grid">
            <div className="workload-card-total">
              <span className="workload-num">{workloadTotals.sessionsToday}</span>
              <span className="workload-lbl">Sessions Assigned Today</span>
            </div>
            <div className="workload-card-total">
              <span className="workload-num">{workloadTotals.weeklySessions}</span>
              <span className="workload-lbl">Sessions Completed This Week</span>
            </div>
            <div className="workload-card-total">
              <span className="workload-num">{workloadTotals.hours} hrs</span>
              <span className="workload-lbl">Total Coaching Hours Clocked</span>
            </div>
          </div>

          <div className="workload-table-wrap">
            <table className="coaches-table workload-table">
              <thead>
                <tr>
                  <th>Coach Name</th>
                  <th>Specialization</th>
                  <th>Status</th>
                  <th>Sessions Today</th>
                  <th>Weekly Sessions</th>
                  <th>Coaching Hours</th>
                  <th>Workload Share</th>
                </tr>
              </thead>
              <tbody>
                {coaches.map((c) => {
                  const maxSessions = 20;
                  const pct = Math.min(100, Math.round(((c.totalSessions || 5) / maxSessions) * 100));
                  return (
                    <tr key={c.id} className="coaches-table-row">
                      <td>
                        <strong>{c.name}</strong>
                      </td>
                      <td>{c.specialization || c.role}</td>
                      <td>
                        <span className={`coach-status-badge ${getStatusSlug(c.status)}`}>
                          <span className="status-indicator-dot" />
                          <span>{c.status}</span>
                        </span>
                      </td>
                      <td><strong>{c.sessionsToday || 0}</strong></td>
                      <td>{c.totalSessions || 0}</td>
                      <td>{c.coachingHours || 0} hrs</td>
                      <td>
                        <div className="workload-bar-cell">
                          <div className="workload-bar-track">
                            <div className="workload-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <span>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Coach Profile Modal */}
      {selectedCoachId && (
        <CoachProfileModal
          coachId={selectedCoachId}
          onClose={() => setSelectedCoachId(null)}
        />
      )}

      {/* Add Coach Modal */}
      {showAddModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">ACADEMY MANAGEMENT</span>
                <h2 id="modal-title">Register New Coach</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddCoachSubmit} className="modal-form">
              <div className="form-group">
                <label htmlFor="coach-name">Full name *</label>
                <input
                  id="coach-name"
                  type="text"
                  placeholder="e.g. Rahul Dravid"
                  value={newCoach.name}
                  onChange={(e) => setNewCoach({ ...newCoach, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="coach-role">Role title</label>
                  <input
                    id="coach-role"
                    type="text"
                    placeholder="e.g. Senior Batting Coach"
                    value={newCoach.role}
                    onChange={(e) => setNewCoach({ ...newCoach, role: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="coach-spec">Specialization</label>
                  <select
                    id="coach-spec"
                    value={newCoach.specialization}
                    onChange={(e) => setNewCoach({ ...newCoach, specialization: e.target.value })}
                  >
                    <option value="Batting Specialist">Batting Specialist</option>
                    <option value="Pace Bowling">Pace Bowling</option>
                    <option value="Spin Bowling">Spin Bowling</option>
                    <option value="Fielding & Bowling">Fielding &amp; Bowling</option>
                    <option value="Strength & Conditioning">Strength &amp; Conditioning</option>
                    <option value="Junior Development">Junior Development</option>
                  </select>
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="coach-phone">Contact phone</label>
                  <input
                    id="coach-phone"
                    type="tel"
                    placeholder="+91 98450 00000"
                    value={newCoach.phone}
                    onChange={(e) => setNewCoach({ ...newCoach, phone: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="coach-email">Work email</label>
                  <input
                    id="coach-email"
                    type="email"
                    placeholder="name@rxcricket.com"
                    value={newCoach.email}
                    onChange={(e) => setNewCoach({ ...newCoach, email: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="coach-exp">Years of experience</label>
                <input
                  id="coach-exp"
                  type="text"
                  placeholder="e.g. 8 years"
                  value={newCoach.experience}
                  onChange={(e) => setNewCoach({ ...newCoach, experience: e.target.value })}
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => setShowAddModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-action"
                  disabled={!newCoach.name.trim()}
                >
                  Register Coach
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {notice && (
        <div className="portal-toast" role="status">
          {notice}
          <button type="button" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </main>
  );
}
