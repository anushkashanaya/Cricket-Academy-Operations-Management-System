import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Clock3 } from 'lucide-react';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js';
import PaginationControls from './PaginationControls.jsx';

const PAGE_SIZE = 20;

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export default function CoachNotifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const abortRef = useRef(null);

  const loadNotifs = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const data = await getNotifications('COACH', { signal: controller.signal });
      if (controller.signal.aborted) return;
      setNotifications(Array.isArray(data?.notifications) ? data.notifications : []);
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load notifications', err);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadNotifs();
    const handleUpdate = () => loadNotifs();
    window.addEventListener('academy:notifications-updated', handleUpdate);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:notifications-updated', handleUpdate);
    };
  }, [loadNotifs]);

  const totalPages = Math.max(1, Math.ceil(notifications.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedNotifications = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return notifications.slice(start, start + PAGE_SIZE);
  }, [notifications, safePage]);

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
            {paginatedNotifications.map((n) => (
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
        <div className="coaches-panel-footer">
          <div className="footer-summary">
            Showing <strong>{paginatedNotifications.length}</strong> of <strong>{notifications.length}</strong> notifications
          </div>
          <PaginationControls
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={notifications.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="notifications"
          />
        </div>
      </section>
    </main>
  );
}
