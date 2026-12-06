import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowDownRight, CalendarDays, Check, CircleDollarSign,
  Clock3, Dumbbell, Filter, RotateCcw, Search, ShieldCheck,
  User, UserCheck, Users,
} from 'lucide-react';
import { getActivityLogs } from '../services/activityService.js';

function formatTimestamp(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function getCategoryBadge(category) {
  switch (category) {
    case 'COACH':
      return { label: 'Coach', cls: 'cat-coach' };
    case 'SESSION':
      return { label: 'Session', cls: 'cat-session' };
    case 'ATTENDANCE':
      return { label: 'Attendance', cls: 'cat-attendance' };
    case 'FEE':
      return { label: 'Finance', cls: 'cat-fee' };
    case 'AUTH':
      return { label: 'Security', cls: 'cat-auth' };
    default:
      return { label: 'System', cls: 'cat-general' };
  }
}

export default function AdminActivityLog() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const loadLogs = async () => {
    try {
      const data = await getActivityLogs();
      setLogs(data || []);
    } catch (err) {
      console.error('Failed to load activity logs', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
    const handleUpdate = () => loadLogs();
    window.addEventListener('academy:activities-updated', handleUpdate);
    return () => window.removeEventListener('academy:activities-updated', handleUpdate);
  }, []);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      const matchesCategory = categoryFilter === 'ALL' || l.category === categoryFilter;
      const matchesSearch =
        searchQuery.trim() === '' ||
        l.description.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
        l.actorName?.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
        l.action.toLowerCase().includes(searchQuery.toLowerCase().trim());

      return matchesCategory && matchesSearch;
    });
  }, [logs, categoryFilter, searchQuery]);

  return (
    <main className="section-content admin-activity-content">
      {/* Page Heading */}
      <div className="section-heading">
        <span className="section-icon">
          <Activity size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · AUDIT</span>
          <h1>Activity Log &amp; Audit Trail</h1>
          <p>Verified chronological audit trail of all academy operations, staff events, and payments.</p>
        </div>
      </div>

      {/* Summary Stats */}
      <section className="coaches-overview-grid" aria-label="Activity Summary">
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon green">
              <Activity size={19} />
            </span>
            <span className="summary-card-tag green-tag">OPERATIONS</span>
          </div>
          <span className="admin-metric-label">Total Logged Events</span>
          <strong className="admin-metric-value">{logs.length}</strong>
          <span className="admin-metric-meta up">
            <Check size={13} />
            <span>Recorded in system</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon blue">
              <Clock3 size={19} />
            </span>
            <span className="summary-card-tag blue-tag">SESSION &amp; ATTENDANCE</span>
          </div>
          <span className="admin-metric-label">Training Operations</span>
          <strong className="admin-metric-value">
            {logs.filter((l) => l.category === 'SESSION' || l.category === 'ATTENDANCE').length}
          </strong>
          <span className="admin-metric-meta blue-meta">
            <span>On ground practice events</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon gold">
              <CircleDollarSign size={19} />
            </span>
            <span className="summary-card-tag gold-tag">FINANCIAL</span>
          </div>
          <span className="admin-metric-label">Fee Collections</span>
          <strong className="admin-metric-value">
            {logs.filter((l) => l.category === 'FEE').length}
          </strong>
          <span className="admin-metric-meta flat">
            <span>Payment audit entries</span>
          </span>
        </article>
      </section>

      {/* Log Feed Panel */}
      <section className="admin-panel activity-feed-panel">
        <div className="panel-title-row coaches-panel-header">
          <div>
            <h2>Chronological Operations Log</h2>
            <p>Immutable audit trail generated by authenticated system events</p>
          </div>
          <div className="coaches-toolbar">
            {/* Search */}
            <div className="coaches-search-input">
              <Search size={14} />
              <input
                type="text"
                placeholder="Search description, user or action..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Category tabs */}
            <div className="coaches-filter-pills" role="tablist">
              {['ALL', 'SESSION', 'ATTENDANCE', 'COACH', 'FEE', 'AUTH'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`filter-pill ${categoryFilter === cat ? 'active' : ''}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat === 'ALL' ? 'All Events' : cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Table / Timeline */}
        {filteredLogs.length === 0 ? (
          <div className="coaches-empty-state">
            <span className="empty-state-icon">
              <Activity size={32} />
            </span>
            <h3>No activity logs found</h3>
            <p>No operations match your current search or category filter.</p>
          </div>
        ) : (
          <div className="coaches-table-wrap">
            <table className="coaches-table activity-log-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Category</th>
                  <th>Action &amp; Description</th>
                  <th>Actor / User</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => {
                  const badge = getCategoryBadge(log.category);
                  return (
                    <tr key={log.id} className="coaches-table-row">
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="log-timestamp">{formatTimestamp(log.createdAt)}</span>
                      </td>

                      <td>
                        <span className={`log-cat-badge ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>

                      <td>
                        <div className="log-desc-cell">
                          <strong>{log.description}</strong>
                          <small className="log-action-tag">{log.action}</small>
                        </div>
                      </td>

                      <td>
                        <strong>{log.actorName || 'System'}</strong>
                      </td>

                      <td>
                        <span className="log-role-chip">{log.actorRole || 'ADMIN'}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="coaches-panel-footer">
          <div className="footer-summary">
            Showing <strong>{filteredLogs.length}</strong> recorded audit operations
          </div>
        </div>
      </section>
    </main>
  );
}
