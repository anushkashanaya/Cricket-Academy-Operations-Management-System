import api from './api.js';

const ACTIVITY_STORAGE_KEY = 'academy_activity_logs';

export const DEFAULT_ACTIVITIES = [
  {
    id: 'log-1',
    action: 'COACH_CHECK_IN',
    description: 'Coach Arjun Mehta checked in at 06:15 AM.',
    category: 'ATTENDANCE',
    actorName: 'Arjun Mehta',
    actorRole: 'COACH',
    createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
  },
  {
    id: 'log-2',
    action: 'SESSION_COMPLETED',
    description: 'Session "U-14 Cricket · Batting basics" completed by Arjun Mehta.',
    category: 'SESSION',
    actorName: 'Arjun Mehta',
    actorRole: 'COACH',
    createdAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
  },
  {
    id: 'log-3',
    action: 'SESSION_STARTED',
    description: 'Session "U-16 Cricket · Fielding drills" started by Karan Singh.',
    category: 'SESSION',
    actorName: 'Karan Singh',
    actorRole: 'COACH',
    createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  },
  {
    id: 'log-4',
    action: 'FEE_PAYMENT_RECORDED',
    description: 'Fee payment of ₹4,500 recorded for Aarav Sharma.',
    category: 'FEE',
    actorName: 'Academy Admin',
    actorRole: 'ADMIN',
    createdAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
  },
  {
    id: 'log-5',
    action: 'SESSION_ASSIGNED',
    description: 'Session "Advanced · Match practice" assigned to Arjun Mehta for 04:30 PM.',
    category: 'SESSION',
    actorName: 'Academy Admin',
    actorRole: 'ADMIN',
    createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
  },
];

export function getStoredActivities() {
  try {
    const raw = sessionStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (!raw) {
      sessionStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(DEFAULT_ACTIVITIES));
      return DEFAULT_ACTIVITIES;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_ACTIVITIES;
  } catch {
    return DEFAULT_ACTIVITIES;
  }
}

export function cacheStoredActivities(activities) {
  try {
    sessionStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(activities));
  } catch (error) {
    console.error('Failed to cache activities', error);
  }
}

export function saveStoredActivities(activities) {
  cacheStoredActivities(activities);
  window.dispatchEvent(new CustomEvent('academy:activities-updated', { detail: activities }));
}

export async function getActivityLogs(filters = {}, { signal } = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.category && filters.category !== 'ALL') params.set('category', filters.category);
    if (filters.search) params.set('search', filters.search);

    const response = await api.get(`/activity-logs?${params.toString()}`, { signal });
    if (response?.data?.logs) {
      cacheStoredActivities(response.data.logs);
      return response.data.logs;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  let list = getStoredActivities();
  if (filters.category && filters.category !== 'ALL') {
    list = list.filter((l) => l.category.toUpperCase() === filters.category.toUpperCase());
  }
  if (filters.search) {
    const q = filters.search.toLowerCase().trim();
    list = list.filter(
      (l) => l.description.toLowerCase().includes(q) || l.actorName?.toLowerCase().includes(q)
    );
  }
  return list;
}
