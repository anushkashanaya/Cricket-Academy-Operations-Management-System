import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import api from '../services/api.js';

function getTargetRoute(title = '') {
  const t = title.toLowerCase();
  if (t.includes('leave')) return '/coach/leave';
  if (t.includes('substitute') || t.includes('session')) return '/coach/schedule';
  if (t.includes('payroll') || t.includes('payment')) return '/coach/earnings';
  return null;
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function load() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleMarkAllRead() {
    try {
      await api.patch('/notifications/read-all');
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to mark all as read.');
    }
  }

  async function handleClick(n) {
    if (!n.readAt) {
      try {
        await api.patch(`/notifications/${n.id}/read`);
      } catch {
        // non-blocking
      }
    }
    const target = getTargetRoute(n.title);
    if (target) navigate(target);
    else await load();
  }

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span className="section-icon"><Bell size={22} /></span>
          <div>
            <span className="page-eyebrow">RX CRICKET ACADEMY · NOTIFICATIONS</span>
            <h1>Notifications</h1>
            <p>Click any notification to jump to the relevant page.</p>
          </div>
        </div>
        <button type="button" className="admin-action" onClick={handleMarkAllRead} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <CheckCheck size={16} /> Mark all as read
        </button>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      <section className="coach-panel" style={{ padding: 24 }}>
        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading notifications…</p>
        ) : notifications.length === 0 ? (
          <div style={{ padding: '24px 0', color: '#6b8273' }}>No notifications yet.</div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => handleClick(n)}
                style={{
                  textAlign: 'left',
                  border: '1px solid #e5ede7',
                  borderRadius: 10,
                  padding: 16,
                  background: n.readAt ? '#fff' : '#f3f9f5',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 12,
                }}
              >
                <div>
                  <strong style={{ display: 'block', fontSize: '1rem', color: '#193826' }}>{n.title}</strong>
                  <p style={{ margin: '4px 0 0', color: '#4a6353', fontSize: '0.9375rem' }}>{n.body}</p>
                </div>
                <span style={{ fontSize: '0.8125rem', color: '#6b8273', whiteSpace: 'nowrap' }}>
                  {new Date(n.createdAt).toLocaleDateString()}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
