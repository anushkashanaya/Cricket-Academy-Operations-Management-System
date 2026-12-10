import api from './api.js';

const NOTIF_STORAGE_KEY = 'academy_user_notifications';

export const DEFAULT_NOTIFICATIONS = [
  {
    id: 'notif-1',
    role: 'ADMIN',
    title: 'Coach checked in',
    body: 'Arjun Mehta checked in at 06:15 AM today.',
    readAt: null,
    type: 'ATTENDANCE',
    createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
  },
  {
    id: 'notif-2',
    role: 'ADMIN',
    title: 'Training session started',
    body: 'Karan Singh started "U-16 Cricket · Fielding drills" on Ground 2.',
    readAt: null,
    type: 'SESSION',
    createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  },
  {
    id: 'notif-3',
    role: 'ADMIN',
    title: 'Fee payment recorded',
    body: '₹4,500 received for Aarav Sharma (U-14 Annual).',
    readAt: null,
    type: 'FEE',
    createdAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
  },
  {
    id: 'notif-4',
    role: 'COACH',
    title: 'New session assigned',
    body: 'You are assigned to "Advanced · Match practice" at 04:30 PM today.',
    readAt: null,
    type: 'SESSION',
    createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
  },
  {
    id: 'notif-5',
    role: 'ADMIN',
    title: 'Coach marked absent',
    body: 'Amit Mishra is marked Absent for today\'s scheduled training.',
    readAt: null,
    type: 'ATTENDANCE',
    createdAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
  },
];

export function getStoredNotifications() {
  try {
    const raw = sessionStorage.getItem(NOTIF_STORAGE_KEY);
    if (!raw) {
      sessionStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(DEFAULT_NOTIFICATIONS));
      return DEFAULT_NOTIFICATIONS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_NOTIFICATIONS;
  } catch {
    return DEFAULT_NOTIFICATIONS;
  }
}

export function saveStoredNotifications(notifs) {
  try {
    sessionStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(notifs));
    window.dispatchEvent(new CustomEvent('academy:notifications-updated', { detail: notifs }));
  } catch (error) {
    console.error('Failed to save notifications', error);
  }
}

export async function getNotifications(role = 'ADMIN', { signal } = {}) {
  try {
    const response = await api.get('/notifications', { signal });
    if (response?.data) {
      return response.data;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  const all = getStoredNotifications();
  const filtered = all.filter((n) => (role === 'ADMIN' ? n.role === 'ADMIN' : n.role === 'COACH'));
  const unreadCount = filtered.filter((n) => !n.readAt).length;
  return { notifications: filtered, unreadCount };
}

export async function markNotificationRead(id) {
  try {
    await api.patch(`/notifications/${id}/read`);
    window.dispatchEvent(new CustomEvent('academy:notifications-updated'));
    return;
  } catch {}

  const all = getStoredNotifications();
  const target = all.find((n) => n.id === id);
  if (target) {
    target.readAt = new Date().toISOString();
    saveStoredNotifications([...all]);
  }
}

export async function markAllNotificationsRead(role = 'ADMIN') {
  try {
    await api.patch('/notifications/read-all');
    window.dispatchEvent(new CustomEvent('academy:notifications-updated'));
    return;
  } catch {}

  const all = getStoredNotifications();
  const now = new Date().toISOString();
  all.forEach((n) => {
    if (role === 'ADMIN' ? n.role === 'ADMIN' : n.role === 'COACH') {
      n.readAt = now;
    }
  });
  saveStoredNotifications([...all]);
}
