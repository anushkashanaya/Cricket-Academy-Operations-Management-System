import api from './api.js';

const SESSIONS_STORAGE_KEY = 'academy_training_sessions';

const today = new Date().toISOString().slice(0, 10);

export const DEFAULT_SESSIONS = [
  {
    id: 'sess-1',
    title: 'U-14 Cricket · Batting basics',
    trainingType: 'Batting',
    coachId: 'coach-1',
    coachName: 'Arjun Mehta',
    batchName: 'Under 14 · Cricket',
    location: 'Ground 1',
    date: today,
    startTime: '06:30',
    endTime: '08:00',
    status: 'Completed',
    description: 'Front-foot drive mechanics, balance transfer, and soft-hand defensive work against swing.',
  },
  {
    id: 'sess-2',
    title: 'U-16 Cricket · Fielding drills',
    trainingType: 'Fielding',
    coachId: 'coach-2',
    coachName: 'Karan Singh',
    batchName: 'Under 16 · Cricket',
    location: 'Ground 2',
    date: today,
    startTime: '08:00',
    endTime: '09:30',
    status: 'Ongoing',
    description: 'Boundary cut-offs, direct hit target practice, and slip catching reflex routines.',
  },
  {
    id: 'sess-3',
    title: 'Pace Attack · Seam & Swing',
    trainingType: 'Bowling',
    coachId: 'coach-3',
    coachName: 'Vikram Sen',
    batchName: 'Advanced · Cricket',
    location: 'Indoor Nets',
    date: today,
    startTime: '08:30',
    endTime: '10:00',
    status: 'Ongoing',
    description: 'New ball seam presentation, yorker execution under pressure, and bouncer variation control.',
  },
  {
    id: 'sess-4',
    title: 'Advanced · Match practice',
    trainingType: 'General Practice',
    coachId: 'coach-1',
    coachName: 'Arjun Mehta',
    batchName: 'Advanced · Cricket',
    location: 'Ground 1',
    date: today,
    startTime: '16:30',
    endTime: '18:00',
    status: 'Upcoming',
    description: 'Center wicket 20-over simulated match scenarios with dynamic field placings.',
  },
  {
    id: 'sess-5',
    title: 'Spin Clinic · Flight & Variation',
    trainingType: 'Bowling',
    coachId: 'coach-4',
    coachName: 'Praveen Sharma',
    batchName: 'Under 16 · Cricket',
    location: 'Ground 2',
    date: today,
    startTime: '17:00',
    endTime: '18:30',
    status: 'Upcoming',
    description: 'Arm ball releases, drift angles, and attacking field coordination for spinners.',
  },
];

export function getStoredSessions() {
  try {
    const raw = sessionStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) {
      sessionStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(DEFAULT_SESSIONS));
      return DEFAULT_SESSIONS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SESSIONS;
  } catch {
    return DEFAULT_SESSIONS;
  }
}

export function cacheStoredSessions(sessions) {
  try {
    sessionStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
  } catch (error) {
    console.error('Failed to cache sessions', error);
  }
}

export function saveStoredSessions(sessions) {
  cacheStoredSessions(sessions);
  window.dispatchEvent(new CustomEvent('academy:sessions-updated', { detail: sessions }));
}

export async function getSessions(filters = {}, { signal } = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
    if (filters.coachId) params.set('coachId', filters.coachId);
    if (filters.date) params.set('date', filters.date);
    if (filters.search) params.set('search', filters.search);

    const response = await api.get(`/sessions?${params.toString()}`, { signal });
    if (response?.data?.sessions) {
      cacheStoredSessions(response.data.sessions);
      return response.data.sessions;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  let list = getStoredSessions();
  if (filters.status && filters.status !== 'ALL') {
    list = list.filter((s) => s.status.toLowerCase() === filters.status.toLowerCase());
  }
  if (filters.coachId) {
    list = list.filter((s) => s.coachId === filters.coachId);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase().trim();
    list = list.filter((s) => s.title.toLowerCase().includes(q) || s.coachName?.toLowerCase().includes(q));
  }
  return list;
}

export async function getMySessions({ signal } = {}) {
  try {
    const response = await api.get('/sessions/my', { signal });
    if (response?.data?.sessions) {
      return response.data.sessions;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  // Fallback: match coach-1 for local demo
  const all = getStoredSessions();
  return all.filter((s) => s.coachId === 'coach-1');
}

export async function createSession(sessionData) {
  try {
    const response = await api.post('/sessions', sessionData);
    if (response?.data?.session) {
      const refreshed = await getSessions();
      window.dispatchEvent(new CustomEvent('academy:sessions-updated', { detail: refreshed }));
      return { session: response.data.session, sessions: refreshed };
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  // Local fallback
  const current = getStoredSessions();
  const newSession = {
    id: `sess-${Date.now()}`,
    ...sessionData,
    status: sessionData.status || 'Upcoming',
    createdAt: new Date().toISOString(),
  };
  const updated = [...current, newSession];
  saveStoredSessions(updated);
  return { session: newSession, sessions: updated };
}

export async function updateSession(id, updates) {
  try {
    const response = await api.patch(`/sessions/${id}`, updates);
    if (response?.data?.session) {
      window.dispatchEvent(new CustomEvent('academy:sessions-updated'));
      return response.data.session;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  const current = getStoredSessions();
  const updated = current.map((s) => (s.id === id ? { ...s, ...updates } : s));
  saveStoredSessions(updated);
  return updated.find((s) => s.id === id);
}

export async function cancelSession(id, reason) {
  try {
    const response = await api.post(`/sessions/${id}/cancel`, { reason });
    if (response?.data?.session) {
      window.dispatchEvent(new CustomEvent('academy:sessions-updated'));
      return response.data.session;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  return updateSession(id, { status: 'Cancelled', cancellationReason: reason });
}

export async function startSession(id) {
  try {
    const response = await api.post(`/sessions/${id}/start`);
    if (response?.data?.session) {
      window.dispatchEvent(new CustomEvent('academy:sessions-updated'));
      window.dispatchEvent(new CustomEvent('academy:coaches-updated'));
      return response.data.session;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  return updateSession(id, { status: 'Ongoing', actualStart: new Date().toISOString() });
}

export async function completeSession(id) {
  try {
    const response = await api.post(`/sessions/${id}/complete`);
    if (response?.data?.session) {
      window.dispatchEvent(new CustomEvent('academy:sessions-updated'));
      window.dispatchEvent(new CustomEvent('academy:coaches-updated'));
      return response.data.session;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  return updateSession(id, { status: 'Completed', actualEnd: new Date().toISOString() });
}
