import { useEffect, useState } from 'react';
import { Activity, BarChart3, Search } from 'lucide-react';
import api from '../services/api.js';

export default function AdminReportsPage() {
  const [tab, setTab] = useState('CHARTS');
  const [overview, setOverview] = useState(null);
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [ovRes, logRes] = await Promise.all([
          api.get('/analytics/overview'),
          api.get('/activity-logs'),
        ]);
        if (!active) return;
        setOverview(ovRes.data ?? null);
        setLogs(logRes.data?.logs ?? []);
      } catch (err) {
        if (active) setError(err.response?.data?.error?.message ?? 'Could not load reports.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  const revenueSeries = overview?.revenueSeries ?? [];
  const maxRevenue = Math.max(1, ...revenueSeries.map((r) => r.amount));
  const attendanceSeries = overview?.attendanceSeries ?? [];
  const maxAtt = Math.max(1, ...attendanceSeries.map((a) => a.count));

  const filteredLogs = logs.filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action?.toLowerCase().includes(q) ||
      l.entityType?.toLowerCase().includes(q) ||
      l.actor?.email?.toLowerCase().includes(q)
    );
  });

  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><Activity size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · REPORTS</span>
          <h1>Reports &amp; Activity Log</h1>
          <p>Live MySQL revenue, attendance charts, and chronological audit history.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        <button
          type="button"
          onClick={() => setTab('CHARTS')}
          className={tab === 'CHARTS' ? 'admin-action' : ''}
          style={tab === 'CHARTS' ? undefined : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
        >
          Revenue &amp; Attendance Charts
        </button>
        <button
          type="button"
          onClick={() => setTab('ACTIVITY')}
          className={tab === 'ACTIVITY' ? 'admin-action' : ''}
          style={tab === 'ACTIVITY' ? undefined : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
        >
          Activity Log
        </button>
      </div>

      {loading ? (
        <p style={{ color: '#6b8273' }}>Loading reports…</p>
      ) : tab === 'CHARTS' ? (
        <div style={{ display: 'grid', gap: 20 }}>
          <section className="admin-metrics">
            <article className="admin-metric">
              <span className="admin-metric-label">Collected this month</span>
              <strong className="admin-metric-value">₹{(overview?.collectedThisMonth ?? 0).toLocaleString('en-IN')}</strong>
            </article>
            <article className="admin-metric">
              <span className="admin-metric-label">Overdue fees</span>
              <strong className="admin-metric-value">₹{(overview?.overdueFees ?? 0).toLocaleString('en-IN')}</strong>
            </article>
            <article className="admin-metric">
              <span className="admin-metric-label">Active players</span>
              <strong className="admin-metric-value">{overview?.activePlayers ?? 0}</strong>
            </article>
            <article className="admin-metric">
              <span className="admin-metric-label">Pending leave requests</span>
              <strong className="admin-metric-value">{overview?.pendingLeaveRequests ?? 0}</strong>
            </article>
          </section>

          <div className="admin-dashboard-grid">
            <section className="admin-panel" style={{ padding: 24 }}>
              <div className="panel-title-row" style={{ padding: '0 0 18px' }}>
                <div>
                  <h2>Monthly fee collections (Last 6 months)</h2>
                  <p>Calculated from PlayerPayment records</p>
                </div>
                <BarChart3 size={18} color="#194a34" />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 180, paddingTop: 20 }}>
                {revenueSeries.map((r) => (
                  <div key={r.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>₹{r.amount.toLocaleString('en-IN')}</span>
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 48,
                        height: `${Math.max(8, Math.round((r.amount / maxRevenue) * 120))}px`,
                        background: '#194a34',
                        borderRadius: '6px 6px 0 0',
                      }}
                    />
                    <span style={{ fontSize: '0.8125rem', color: '#5d7465' }}>{r.label}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="admin-panel" style={{ padding: 24 }}>
              <div className="panel-title-row" style={{ padding: '0 0 18px' }}>
                <div>
                  <h2>Coach check-ins (Last 7 days)</h2>
                  <p>Calculated from CoachAttendance records</p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 180, paddingTop: 20 }}>
                {attendanceSeries.map((a) => (
                  <div key={a.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{a.count}</span>
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 36,
                        height: `${Math.max(8, Math.round((a.count / maxAtt) * 120))}px`,
                        background: '#469e64',
                        borderRadius: '6px 6px 0 0',
                      }}
                    />
                    <span style={{ fontSize: '0.8125rem', color: '#5d7465' }}>{a.label}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : (
        <section className="admin-panel" style={{ padding: 24, overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0 }}>Audit Log</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Search size={16} color="#5d7465" />
              <input
                type="search"
                placeholder="Search action, entity, actor…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ height: 38, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
              />
            </div>
          </div>
          {filteredLogs.length === 0 ? (
            <div style={{ padding: '24px 0', color: '#6b8273' }}>No audit log entries found.</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                  <th style={{ padding: '10px' }}>Time</th>
                  <th style={{ padding: '10px' }}>Action</th>
                  <th style={{ padding: '10px' }}>Entity</th>
                  <th style={{ padding: '10px' }}>Actor</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((l) => (
                  <tr key={l.id} style={{ borderBottom: '1px solid #edf2ee' }}>
                    <td style={{ padding: '10px', fontSize: '0.875rem', color: '#5d7465' }}>{new Date(l.createdAt).toLocaleString()}</td>
                    <td style={{ padding: '10px', fontWeight: 600 }}>{l.action}</td>
                    <td style={{ padding: '10px' }}>{l.entityType}</td>
                    <td style={{ padding: '10px' }}>{l.actor?.email || 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </main>
  );
}
