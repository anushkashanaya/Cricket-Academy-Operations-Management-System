import { useEffect, useState } from 'react';
import { Bell, Check, Clock3, Dumbbell, X } from 'lucide-react';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js';

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export default function CoachNotifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadNotifs = async () => {
    try {
      const data = await getNotifications('COACH');
      setNotifications(data.notifications || []);
    } catch (err) {
      console.error('Failed to load notifications', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifs();
    const handleUpdate = () => loadNotifs();
    window.addEventListener('academy:notifications-updated', handleUpdate);
    return () => window.removeEventListener('academy:notifications-updated', handleUpdate);
  }, []);

  const handleRead = async (id) => {
    await markNotificationRead(id);
    await loadNotifs();
  };

  const handleReadAll = async () => {
    await markAllNotificationsRead('COACH');
    await loadNotifs();
  };

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon">
          <Bell size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>Notifications</h1>
          <p>Training session assignments, reschedule alerts, and academy announcements.</p>
        </div>
        {notifications.some((n) => !n.readAt) && (
          <div className="header-actions-right">
            <button
              type="button"
              className="admin-action-secondary"
              onClick={handleReadAll}
            >
              Mark all as read
            </button>
          </div>
        )}
      </div>

      <section className="admin-panel">
        <div className="panel-title-row">
          <div>
            <h2>Recent Notifications</h2>
            <p>Direct updates regarding your coaching schedule</p>
          </div>
        </div>

        {notifications.length === 0 ? (
          <div className="coaches-empty-state">
            <Bell size={32} />
            <h3>No notifications yet</h3>
            <p>You have no notifications or schedule alerts at this time.</p>
          </div>
        ) : (
          <div className="notif-full-list">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`notif-card-row ${!n.readAt ? 'unread' : 'read'}`}
                onClick={() => !n.readAt && handleRead(n.id)}
              >
                <span className={`notif-item-icon ${n.type?.toLowerCase() || 'general'}`}>
                  {n.type === 'SESSION' ? <Clock3 size={16} /> : <Bell size={16} />}
                </span>
                <div className="notif-card-body">
                  <div className="notif-card-head">
                    <strong>{n.title}</strong>
                    <span className="notif-time">{formatTime(n.createdAt)}</span>
                  </div>
                  <p>{n.body}</p>
                </div>
                {!n.readAt && (
                  <button
                    type="button"
                    className="mark-read-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRead(n.id);
                    }}
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
