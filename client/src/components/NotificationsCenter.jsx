import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Clock3, Dumbbell } from 'lucide-react';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js';
import { useAuth } from '../context/AuthContext.jsx';

const POLL_INTERVAL_MS = 30000;
const MAX_POPOVER_ITEMS = 25;

function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function getNotificationIcon(type) {
  switch (type) {
    case 'SESSION':
      return <Clock3 size={15} />;
    case 'ATTENDANCE':
      return <Check size={15} />;
    case 'COACH':
      return <Dumbbell size={15} />;
    default:
      return <Bell size={15} />;
  }
}

function buildNotifSignature(list, unreadCount) {
  const head = list.slice(0, MAX_POPOVER_ITEMS).map((n) => `${n.id}:${n.readAt || ''}`).join('|');
  return `${list.length}:${unreadCount}:${head}`;
}

function NotificationsCenter() {
  const { user, authMode } = useAuth();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const popoverRef = useRef(null);
  const signatureRef = useRef('');
  const abortRef = useRef(null);

  const role = user?.role || 'ADMIN';

  const fetchNotifs = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const data = await getNotifications(role, { signal: controller.signal });
      if (controller.signal.aborted) return;

      const list = Array.isArray(data?.notifications) ? data.notifications : [];
      const nextUnread = data?.unreadCount ?? 0;
      const nextSig = buildNotifSignature(list, nextUnread);

      if (nextSig !== signatureRef.current) {
        signatureRef.current = nextSig;
        setNotifications(list);
        setUnreadCount(nextUnread);
      }
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load notifications', err);
    }
  }, [role]);

  useEffect(() => {
    fetchNotifs();

    const handleUpdate = () => fetchNotifs();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && authMode === 'api') {
        fetchNotifs();
      }
    };

    window.addEventListener('academy:notifications-updated', handleUpdate);
    document.addEventListener('visibilitychange', handleVisibility);

    let interval = null;
    if (authMode === 'api') {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          fetchNotifs();
        }
      }, POLL_INTERVAL_MS);
    }

    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:notifications-updated', handleUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (interval) clearInterval(interval);
    };
  }, [fetchNotifs, authMode]);

  // Click outside or Escape to close
  useEffect(() => {
    if (!open) return undefined;

    function handleClickOutside(event) {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleMarkAsRead = useCallback(async (id) => {
    await markNotificationRead(id);
    fetchNotifs();
  }, [fetchNotifs]);

  const handleMarkAllRead = useCallback(async () => {
    await markAllNotificationsRead(role);
    fetchNotifs();
  }, [role, fetchNotifs]);

  const visibleNotifications = useMemo(
    () => notifications.slice(0, MAX_POPOVER_ITEMS),
    [notifications],
  );

  return (
    <div className="notif-center-wrap" ref={popoverRef}>
      <button
        type="button"
        className={`header-bell ${unreadCount > 0 ? 'has-unread' : ''}`}
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        title={`${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
      >
        <Bell size={18} />
        {unreadCount > 0 && <span className="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-dropdown-popover" role="dialog" aria-label="Notifications Panel">
          <div className="notif-dropdown-head">
            <div>
              <h3>Notifications</h3>
              <p>{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                className="notif-mark-all-btn"
                onClick={handleMarkAllRead}
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="notif-dropdown-list">
            {visibleNotifications.length === 0 ? (
              <div className="notif-empty">
                <Bell size={24} />
                <p>No notifications yet</p>
                <small>Important academy updates will appear here</small>
              </div>
            ) : (
              visibleNotifications.map((item) => (
                <div
                  key={item.id}
                  className={`notif-item ${!item.readAt ? 'unread' : 'read'}`}
                  onClick={() => !item.readAt && handleMarkAsRead(item.id)}
                >
                  <span className={`notif-item-icon ${item.type?.toLowerCase() || 'general'}`}>
                    {getNotificationIcon(item.type)}
                  </span>
                  <div className="notif-item-body">
                    <div className="notif-item-title-row">
                      <strong>{item.title}</strong>
                      <span className="notif-time">{formatRelativeTime(item.createdAt)}</span>
                    </div>
                    <p>{item.body}</p>
                  </div>
                  {!item.readAt && <span className="unread-dot" title="Unread notification" />}
                </div>
              ))
            )}
          </div>

          <div className="notif-dropdown-foot">
            <span>
              {notifications.length > MAX_POPOVER_ITEMS
                ? `Showing latest ${MAX_POPOVER_ITEMS} of ${notifications.length} notifications`
                : 'RX Cricket Academy Notification Centre'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(NotificationsCenter);
