import { useEffect, useRef, useState } from 'react';
import { Bell, Check, Clock3, Dumbbell, ShieldAlert, X } from 'lucide-react';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js';
import { useAuth } from '../context/AuthContext.jsx';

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

export default function NotificationsCenter() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const popoverRef = useRef(null);

  const role = user?.role || 'ADMIN';

  const fetchNotifs = async () => {
    try {
      const data = await getNotifications(role);
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (err) {
      console.error('Failed to load notifications', err);
    }
  };

  useEffect(() => {
    fetchNotifs();
    const handleUpdate = () => fetchNotifs();
    window.addEventListener('academy:notifications-updated', handleUpdate);
    window.addEventListener('academy:activities-updated', handleUpdate);
    const interval = setInterval(fetchNotifs, 10000);
    return () => {
      window.removeEventListener('academy:notifications-updated', handleUpdate);
      window.removeEventListener('academy:activities-updated', handleUpdate);
      clearInterval(interval);
    };
  }, [role]);

  // Click outside to close
  useEffect(() => {
    function handleClickOutside(event) {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  const handleMarkAsRead = async (id) => {
    await markNotificationRead(id);
    fetchNotifs();
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead(role);
    fetchNotifs();
  };

  return (
    <div className="notif-center-wrap" ref={popoverRef}>
      <button
        type="button"
        className={`header-bell ${unreadCount > 0 ? 'has-unread' : ''}`}
        aria-label="Notifications"
        onClick={() => setOpen(!open)}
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
            {notifications.length === 0 ? (
              <div className="notif-empty">
                <Bell size={24} />
                <p>No notifications yet</p>
                <small>Important academy updates will appear here</small>
              </div>
            ) : (
              notifications.map((item) => (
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
            <span>RX Cricket Academy Notification Centre</span>
          </div>
        </div>
      )}
    </div>
  );
}
