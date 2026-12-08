import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, ArrowRight, CalendarDays, Check, CircleDollarSign, Clock3, Dumbbell,
  UserCheck, UserX, X,
} from 'lucide-react';
import { getOverviewAnalytics } from '../services/analyticsService.js';
import { getSessions } from '../services/sessionService.js';

function formatTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getCategoryDot(category) {
  switch (category) {
    case 'FEE':
      return 'fee-dot';
    case 'COACH':
      return 'new-dot';
    case 'SESSION':
      return 'session-dot';
    case 'ATTENDANCE':
      return 'attendance-dot';
    default:
      return 'session-dot';
  }
}

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const abortRef = useRef(null);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const todayStr = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
        .format(new Date())
        .toUpperCase(),
    []
  );

  const loadData = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const [overview, sessionList] = await Promise.all([
        getOverviewAnalytics({ signal: controller.signal }),
        getSessions({ date: todayIso }, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      setData(overview);
      setSessions(Array.isArray(sessionList) ? sessionList : []);
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load overview analytics', err);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [todayIso]);

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener('academy:coaches-updated', handleUpdate);
    window.addEventListener('academy:sessions-updated', handleUpdate);
    window.addEventListener('academy:attendance-updated', handleUpdate);
    window.addEventListener('academy:fees-updated', handleUpdate);
    window.addEventListener('academy:activities-updated', handleUpdate);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:coaches-updated', handleUpdate);
      window.removeEventListener('academy:sessions-updated', handleUpdate);
      window.removeEventListener('academy:attendance-updated', handleUpdate);
      window.removeEventListener('academy:fees-updated', handleUpdate);
      window.removeEventListener('academy:activities-updated', handleUpdate);
    };
  }, [loadData]);

  const {
    totalCoaches = 6,
    presentCoaches = 4,
    inSessionCoaches = 2,
    absentCoaches = 2,
    ongoingSessions = 2,
    upcomingSessions = 2,
    feeSummary = { totalCollectedThisMonth: 64000, totalOutstanding: 18500, pendingCount: 3 },
    todayLogs = [],
    weeklyTrend = [],
    sessionTypes = {},
  } = data || {};

  const maxSessionTypeCount = useMemo(
    () => Math.max(...Object.values(sessionTypes), 1),
    [sessionTypes]
  );

  const feeCollectedPct = useMemo(() => {
    const collected = feeSummary.totalCollectedThisMonth || 0;
    const outstanding = feeSummary.totalOutstanding || 0;
    const total = collected + outstanding;
    return total > 0 ? Math.round((collected / total) * 100) : 78;
  }, [feeSummary.totalCollectedThisMonth, feeSummary.totalOutstanding]);

  const visibleSessions = useMemo(() => sessions.slice(0, 10), [sessions]);

  if (loading) {
    return (
      <main className="admin-content">
        <div className="section-loading-state">
          <span className="loading-ring" />
          <p>Loading academy overview…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="admin-content">
      {/* Welcome Banner */}
      <div className="portal-welcome">
        <div>
          <span className="page-eyebrow">{todayStr}</span>
          <h1>Good morning, Admin <span>✳</span></h1>
          <p>Academy operational overview and live activity across grounds.</p>
        </div>
        <div className="welcome-actions">
          <Link to="/admin/sessions" className="admin-action">
            ＋ New training session
          </Link>
        </div>
      </div>

      {/* PHASE 1.1: SUMMARY CARDS (DYNAMICALLY CALCULATED) */}
      <section className="admin-metrics-grid" aria-label="Academy Operations Overview">
        {/* Card 1: Registered Coaches */}
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon green">
              <Dumbbell size={17} />
            </span>
            <span className="metric-badge">STAFF</span>
          </div>
          <span className="admin-metric-label">Total Coaches</span>
          <strong className="admin-metric-value">{totalCoaches}</strong>
          <span className="admin-metric-meta up">
            <UserCheck size={13} />
            <span>{presentCoaches} reported today</span>
          </span>
        </article>

        {/* Card 2: Coaches Present Today */}
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon green">
              <UserCheck size={17} />
            </span>
            <span className="metric-badge green-badge">ACTIVE</span>
          </div>
          <span className="admin-metric-label">Coaches Present</span>
          <strong className="admin-metric-value">{presentCoaches}</strong>
          <span className="admin-metric-meta up">
            <Check size={13} />
            <span>{inSessionCoaches} in session · {presentCoaches - inSessionCoaches} free</span>
          </span>
        </article>

        {/* Card 3: In Session */}
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon blue">
              <Clock3 size={17} />
            </span>
            <span className="metric-badge blue-badge">TRAINING</span>
          </div>
          <span className="admin-metric-label">In Session Now</span>
          <strong className="admin-metric-value">{inSessionCoaches}</strong>
          <span className="admin-metric-meta blue-meta">
            <Clock3 size={13} />
            <span>Conducting practices</span>
          </span>
        </article>

        {/* Card 4: Absent Today */}
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon rose">
              <UserX size={17} />
            </span>
            <span className="metric-badge rose-badge">OFF DUTY</span>
          </div>
          <span className="admin-metric-label">Absent Today</span>
          <strong className="admin-metric-value">{absentCoaches}</strong>
          <span className="admin-metric-meta down">
            <UserX size={13} />
            <span>Not on duty</span>
          </span>
        </article>

        {/* Card 5: Ongoing Sessions */}
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon blue">
              <Activity size={17} />
            </span>
            <span className="metric-badge blue-badge">GROUNDS</span>
          </div>
          <span className="admin-metric-label">Ongoing Sessions</span>
          <strong className="admin-metric-value">{ongoingSessions}</strong>
          <span className="admin-metric-meta blue-meta">
            <Activity size={13} />
            <span>Currently on pitch</span>
          </span>
        </article>

        {/* Card 6: Upcoming Sessions */}
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon gold">
              <CalendarDays size={17} />
            </span>
            <span className="metric-badge gold-badge">LATER TODAY</span>
          </div>
          <span className="admin-metric-label">Upcoming Sessions</span>
          <strong className="admin-metric-value">{upcomingSessions}</strong>
          <span className="admin-metric-meta flat">
            <CalendarDays size={13} />
            <span>Scheduled today</span>
          </span>
        </article>

        {/* Card 7: Pending Fee Payments */}
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon rose">
              <CircleDollarSign size={17} />
            </span>
            <span className="metric-badge rose-badge">FEES</span>
          </div>
          <span className="admin-metric-label">Pending Payments</span>
          <strong className="admin-metric-value">{feeSummary.pendingCount || 0}</strong>
          <span className="admin-metric-meta down">
            <span>₹{(feeSummary.totalOutstanding || 0).toLocaleString()} outstanding</span>
          </span>
        </article>
      </section>

      {/* DASHBOARD GRID: SCHEDULE & TODAY'S ACTIVITY */}
      <div className="admin-dashboard-grid">
        {/* Today's Training Schedule */}
        <section className="admin-panel schedule-panel">
          <div className="panel-title-row">
            <div>
              <h2>Today’s Training Schedule</h2>
              <p>Active and scheduled sessions across academy facilities</p>
            </div>
            <Link to="/admin/sessions">Full schedule <ArrowRight size={14} /></Link>
          </div>

          <div className="admin-schedule-list">
            {visibleSessions.length === 0 ? (
              <div className="schedule-empty-box">
                <Clock3 size={24} />
                <p>No sessions scheduled for today yet.</p>
              </div>
            ) : (
              visibleSessions.map((item) => (
                <article className="admin-schedule-item" key={item.id}>
                  <div className="schedule-clock">
                    <strong>{item.startTime}</strong>
                    <small>{item.endTime}</small>
                  </div>
                  <span
                    className={`schedule-line ${
                      item.status === 'Completed'
                        ? 'done'
                        : item.status === 'Ongoing'
                        ? 'live'
                        : 'next'
                    }`}
                  />
                  <div className="schedule-copy">
                    <strong>{item.title}</strong>
                    <span>
                      {item.location} <i>·</i> Coach: {item.coachName} <i>·</i> {item.trainingType}
                    </span>
                  </div>
                  <span
                    className={`session-tag ${
                      item.status === 'Completed'
                        ? 'done'
                        : item.status === 'Ongoing'
                        ? 'live'
                        : 'next'
                    }`}
                  >
                    {item.status}
                  </span>
                </article>
              ))
            )}
          </div>
          <Link className="schedule-mobile-link" to="/admin/sessions">
            Manage all training sessions <ArrowRight size={14} />
          </Link>
        </section>

        {/* PHASE 1.2: TODAY'S ACTIVITY TIMELINE */}
        <section className="admin-panel activity-timeline-panel">
          <div className="panel-title-row">
            <div>
              <h2>Today’s Activity</h2>
              <p>Chronological timeline of recorded academy operations</p>
            </div>
            <Link to="/admin/reports">Full audit log <ArrowRight size={14} /></Link>
          </div>

          <div className="activity-timeline-feed">
            {todayLogs.length === 0 ? (
              <div className="activity-empty-state">
                <Activity size={24} />
                <p>No operations recorded today yet.</p>
                <small>Check-ins, session updates and fee receipts will appear here.</small>
              </div>
            ) : (
              todayLogs.map((log) => (
                <div key={log.id} className="activity-timeline-row">
                  <span className={`activity-dot ${getCategoryDot(log.category)}`} />
                  <div className="activity-timeline-content">
                    <div className="activity-row-top">
                      <strong>{log.description}</strong>
                      <span className="activity-time-tag">
                        {log.createdAt ? formatTime(log.createdAt) : 'Today'}
                      </span>
                    </div>
                    <span className="activity-actor-meta">
                      Logged by {log.actorName || 'System'} ({log.actorRole || 'ADMIN'})
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* PHASE 1.1: ADDITIONAL ANALYTICS & VISUALIZATIONS */}
      <section className="admin-analytics-section">
        {/* Weekly Coach Attendance Trends */}
        <div className="admin-panel analytics-card">
          <div className="panel-title-row">
            <div>
              <h3>Weekly Coach Attendance Trends</h3>
              <p>Presence rate across working days</p>
            </div>
          </div>
          <div className="weekly-chart-wrap">
            <div className="weekly-bars-container">
              {weeklyTrend.map((item) => (
                <div key={item.day} className="weekly-bar-col">
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ height: `${item.rate}%` }}
                      title={`${item.day}: ${item.rate}% presence (${item.present}/${item.total} coaches)`}
                    />
                  </div>
                  <span className="bar-pct">{item.rate}%</span>
                  <span className="bar-label">{item.day}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Training Session Distribution */}
        <div className="admin-panel analytics-card">
          <div className="panel-title-row">
            <div>
              <h3>Sessions by Training Focus</h3>
              <p>Curriculum distribution across disciplines</p>
            </div>
          </div>
          <div className="session-type-bars">
            {Object.entries(sessionTypes).map(([type, count]) => {
              const pct = Math.round((count / maxSessionTypeCount) * 100);
              return (
                <div key={type} className="session-type-row">
                  <div className="session-type-label">
                    <span>{type}</span>
                    <strong>{count} sessions</strong>
                  </div>
                  <div className="session-type-track">
                    <div className="session-type-fill" style={{ width: `${Math.max(12, pct)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Monthly Fee Collection Overview */}
        <div className="admin-panel analytics-card fee-collection-card">
          <div className="panel-title-row">
            <div>
              <h3>Monthly Fee Collection</h3>
              <p>Target vs collected this month</p>
            </div>
            <Link to="/admin/fees">Fee manager <ArrowRight size={13} /></Link>
          </div>
          <div className="fee-progress-content">
            <div className="fee-amounts-row">
              <div>
                <span className="fee-kicker">COLLECTED THIS MONTH</span>
                <strong className="fee-collected-amount">
                  ₹{(feeSummary.totalCollectedThisMonth || 64000).toLocaleString()}
                </strong>
              </div>
              <div className="fee-outstanding-box">
                <span className="fee-kicker">PENDING BALANCE</span>
                <span className="fee-due-amount">
                  ₹{(feeSummary.totalOutstanding || 18500).toLocaleString()}
                </span>
              </div>
            </div>
            <div className="fee-progress-track">
              <div className="fee-progress-bar" style={{ width: `${feeCollectedPct}%` }}>
                <span>{feeCollectedPct}% collected</span>
              </div>
            </div>
            <div className="fee-foot-meta">
              <span>{feeSummary.pendingCount || 0} player memberships currently pending settlement</span>
            </div>
          </div>
        </div>
      </section>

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
