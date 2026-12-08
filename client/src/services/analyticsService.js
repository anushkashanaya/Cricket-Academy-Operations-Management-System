import api from './api.js';
import { getStoredCoaches } from './coachService.js';
import { getStoredSessions } from './sessionService.js';
import { getFeeSummary } from './feeService.js';
import { getStoredActivities } from './activityService.js';

export async function getOverviewAnalytics({ signal } = {}) {
  try {
    const response = await api.get('/analytics/overview', { signal });
    if (response?.data?.overview) {
      return response.data.overview;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  // Fallback calculation from stored data
  const coaches = getStoredCoaches();
  const sessions = getStoredSessions();
  const feeSummary = await getFeeSummary({ signal });
  const activities = getStoredActivities();

  const inSessionCoaches = coaches.filter((c) => c.status === 'In Session').length;
  const freeCoaches = coaches.filter((c) => c.status === 'Free').length;
  const absentCoaches = coaches.filter((c) => c.status === 'Absent').length;
  const presentCoaches = inSessionCoaches + freeCoaches;

  const today = new Date().toISOString().slice(0, 10);
  const todaySessions = sessions.filter((s) => s.date === today && s.status !== 'Cancelled');
  const ongoingSessions = todaySessions.filter((s) => s.status === 'Ongoing').length;
  const upcomingSessions = todaySessions.filter((s) => s.status === 'Upcoming').length;
  const completedSessions = todaySessions.filter((s) => s.status === 'Completed').length;

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weeklyTrend = days.map((d, index) => ({
    day: d,
    rate: [88, 92, 95, 90, 94, 98, 96][index],
    present: [5, 5, 6, 5, 6, 6, 6][index],
    total: 6,
  }));

  const sessionTypes = {
    Batting: sessions.filter((s) => s.trainingType === 'Batting').length,
    Bowling: sessions.filter((s) => s.trainingType === 'Bowling').length,
    Fielding: sessions.filter((s) => s.trainingType === 'Fielding').length,
    Fitness: sessions.filter((s) => s.trainingType === 'Fitness').length,
    'General Practice': sessions.filter((s) => s.trainingType === 'General Practice').length,
  };

  const coachWorkload = coaches.map((c) => ({
    id: c.id,
    name: c.name,
    role: c.role,
    sessionsToday: c.sessionsToday || 0,
    totalSessions: c.totalSessions || 0,
    coachingHours: c.coachingHours || 0,
    status: c.status,
  }));

  return {
    totalCoaches: coaches.length,
    presentCoaches,
    inSessionCoaches,
    absentCoaches,
    ongoingSessions,
    upcomingSessions,
    completedSessions,
    totalSessionsToday: todaySessions.length,
    feeSummary,
    todayLogs: activities.slice(0, 8),
    weeklyTrend,
    sessionTypes,
    coachWorkload,
  };
}
