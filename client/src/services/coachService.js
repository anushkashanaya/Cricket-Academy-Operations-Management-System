/**
 * Coach data management service for RX Cricket Academy.
 * 
 * Provides registered coaches roster, current attendance and session statuses,
 * dynamic status updates, profile viewing, and persistence across sessions.
 * Communicates with the Express backend (/api/coaches) with fallback to local session.
 */

import api from './api.js';

const COACHES_STORAGE_KEY = 'academy_registered_coaches';

export const DEFAULT_COACHES = [
  {
    id: 'coach-1',
    name: 'Arjun Mehta',
    firstName: 'Arjun',
    lastName: 'Mehta',
    role: 'Head Coach · Batting Specialist',
    specialization: 'Batting Specialist',
    phone: '+91 98450 12345',
    email: 'coach@rxcricket.local',
    status: 'Free',
    color: 'sand',
    experience: '12 years',
    bio: 'Former state opening batsman with 12+ years of elite coaching experience across senior academies.',
    batches: ['Under 14 · Cricket', 'Advanced · Cricket'],
    rating: 4.9,
    sessionsToday: 2,
    totalSessions: 18,
    coachingHours: 27,
  },
  {
    id: 'coach-2',
    name: 'Karan Singh',
    firstName: 'Karan',
    lastName: 'Singh',
    role: 'Senior Coach · Fielding & Bowling',
    specialization: 'Fielding & Bowling',
    phone: '+91 98450 23456',
    email: 'karan.singh@rxcricket.com',
    status: 'In Session',
    color: 'mint',
    experience: '8 years',
    bio: 'Specialist in athletic fielding drills, wicket-keeping agility and medium pace bowling biomechanics.',
    batches: ['Under 16 · Cricket'],
    rating: 4.8,
    sessionsToday: 1,
    totalSessions: 14,
    coachingHours: 21,
  },
  {
    id: 'coach-3',
    name: 'Vikram Sen',
    firstName: 'Vikram',
    lastName: 'Sen',
    role: 'Pace Bowling Specialist',
    specialization: 'Pace Bowling',
    phone: '+91 98450 34567',
    email: 'vikram.sen@rxcricket.com',
    status: 'In Session',
    color: 'sky',
    experience: '10 years',
    bio: 'Focuses on run-up consistency, wrist positioning, seam presentation, and injury-prevention protocols.',
    batches: ['Advanced · Cricket'],
    rating: 4.7,
    sessionsToday: 1,
    totalSessions: 16,
    coachingHours: 24,
  },
  {
    id: 'coach-4',
    name: 'Praveen Sharma',
    firstName: 'Praveen',
    lastName: 'Sharma',
    role: 'Spin Bowling & Strategy',
    specialization: 'Spin Bowling',
    phone: '+91 98450 45678',
    email: 'praveen.sharma@rxcricket.com',
    status: 'Free',
    color: 'lilac',
    experience: '7 years',
    bio: 'Tactical mentor for off-break and leg-spin variations, flight trajectory, and match scenario planning.',
    batches: ['Under 16 · Cricket'],
    rating: 4.8,
    sessionsToday: 1,
    totalSessions: 12,
    coachingHours: 18,
  },
  {
    id: 'coach-5',
    name: 'Amit Mishra',
    firstName: 'Amit',
    lastName: 'Mishra',
    role: 'Junior Development Coach',
    specialization: 'Junior Development',
    phone: '+91 98450 56789',
    email: 'amit.mishra@rxcricket.com',
    status: 'Absent',
    color: 'sand',
    experience: '5 years',
    bio: 'Dedicated to grassroots talent development, hand-eye coordination drills, and fundamental mechanics.',
    batches: ['Under 14 · Cricket'],
    rating: 4.6,
    sessionsToday: 0,
    totalSessions: 10,
    coachingHours: 15,
  },
  {
    id: 'coach-6',
    name: 'Rohan Kadam',
    firstName: 'Rohan',
    lastName: 'Kadam',
    role: 'Strength & Conditioning',
    specialization: 'Strength & Conditioning',
    phone: '+91 98450 67890',
    email: 'rohan.kadam@rxcricket.com',
    status: 'Absent',
    color: 'mint',
    experience: '6 years',
    bio: 'Certified sports physiologist specializing in cricket-specific endurance, core strength, and recovery.',
    batches: ['All Batches'],
    rating: 4.9,
    sessionsToday: 0,
    totalSessions: 15,
    coachingHours: 22.5,
  },
];

export function getStoredCoaches() {
  try {
    const raw = sessionStorage.getItem(COACHES_STORAGE_KEY);
    if (!raw) {
      sessionStorage.setItem(COACHES_STORAGE_KEY, JSON.stringify(DEFAULT_COACHES));
      return DEFAULT_COACHES;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_COACHES;
  } catch {
    return DEFAULT_COACHES;
  }
}

export function cacheStoredCoaches(coaches) {
  try {
    sessionStorage.setItem(COACHES_STORAGE_KEY, JSON.stringify(coaches));
  } catch (error) {
    console.error('Failed to cache coaches', error);
  }
}

export function saveStoredCoaches(coaches) {
  cacheStoredCoaches(coaches);
  window.dispatchEvent(new CustomEvent('academy:coaches-updated', { detail: coaches }));
}

export async function getCoaches({ signal } = {}) {
  try {
    const response = await api.get('/coaches', { signal });
    if (response?.data?.coaches) {
      cacheStoredCoaches(response.data.coaches);
      return response.data.coaches;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
    // API failed, use local storage
  }
  return getStoredCoaches();
}

export async function getCoachById(id, { signal } = {}) {
  try {
    const response = await api.get(`/coaches/${id}`, { signal });
    if (response?.data?.coach) {
      return response.data.coach;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
    // Fall back to stored
  }
  const localList = getStoredCoaches();
  return localList.find((c) => c.id === id) || null;
}

export async function getCoachWorkload({ signal } = {}) {
  try {
    const response = await api.get('/coaches/workload/overview', { signal });
    if (response?.data?.workload) {
      return response.data.workload;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }
  const coaches = getStoredCoaches();
  return coaches.map((c) => ({
    id: c.id,
    name: c.name,
    role: c.role,
    specialization: c.specialization,
    sessionsToday: c.sessionsToday || 0,
    totalSessions: c.totalSessions || 0,
    coachingHours: c.coachingHours || 0,
    status: c.status,
  }));
}

/**
 * Register a new coach (Admin only).
 */
export async function addCoach(coachData) {
  try {
    const response = await api.post('/coaches', coachData);
    if (response?.data?.coach) {
      const refreshed = await getCoaches();
      window.dispatchEvent(new CustomEvent('academy:coaches-updated', { detail: refreshed }));
      return refreshed;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  const current = getStoredCoaches();
  const newCoach = {
    id: `coach-${Date.now()}`,
    name: coachData.name.trim(),
    role: coachData.role?.trim() || `${coachData.specialization || 'Coaching Staff'}`,
    specialization: coachData.specialization?.trim() || 'General Coaching',
    phone: coachData.phone?.trim() || '',
    email: coachData.email?.trim() || '',
    status: 'Free',
    color: ['mint', 'sand', 'sky', 'lilac'][current.length % 4],
    experience: coachData.experience || '3 years',
    bio: coachData.bio || 'Academy coaching professional.',
    batches: ['Under 14 · Cricket'],
    sessionsToday: 0,
    totalSessions: 0,
    coachingHours: 0,
  };

  const updated = [newCoach, ...current];
  saveStoredCoaches(updated);
  return updated;
}

/**
 * Update coach profile details.
 */
export async function updateCoachProfile(coachId, profileData) {
  try {
    const response = await api.patch(`/coaches/${coachId}/profile`, profileData);
    if (response?.data?.coach) {
      const refreshed = await getCoaches();
      window.dispatchEvent(new CustomEvent('academy:coaches-updated', { detail: refreshed }));
      return response.data.coach;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  const current = getStoredCoaches();
  const updated = current.map((c) => (c.id === coachId ? { ...c, ...profileData } : c));
  saveStoredCoaches(updated);
  return updated.find((c) => c.id === coachId);
}

/**
 * Coach updates own status.
 * CRITICAL (Phase 3): Only Coach can update status.
 */
export async function updateCoachStatus(coachId, newStatus) {
  if (!['In Session', 'Free', 'Absent'].includes(newStatus)) {
    throw new Error(`Invalid status: ${newStatus}`);
  }

  try {
    const response = await api.patch('/coaches/my/status', { status: newStatus });
    if (response?.data?.coach) {
      const refreshed = await getCoaches();
      window.dispatchEvent(new CustomEvent('academy:coaches-updated', { detail: refreshed }));
      return response.data.coach;
    }
  } catch (err) {
    if (err.response?.status === 403) {
      throw new Error(err.response?.data?.error?.message || 'Permission denied. Admins have view-only access.');
    }
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  // Local sync
  const current = getStoredCoaches();
  const updated = current.map((c) => (c.id === coachId ? { ...c, status: newStatus } : c));
  saveStoredCoaches(updated);
  return updated.find((c) => c.id === coachId);
}

export async function updateCoachPayRate(coachId, { compensationType, payRate }) {
  const response = await api.patch(`/coaches/${coachId}/pay-rate`, {
    compensationType,
    payRate: Number(payRate),
  });
  const refreshed = await getCoaches();
  window.dispatchEvent(new CustomEvent('academy:coaches-updated', { detail: refreshed }));
  return response.data.coach;
}

export function resetCoaches() {
  sessionStorage.setItem(COACHES_STORAGE_KEY, JSON.stringify(DEFAULT_COACHES));
  window.dispatchEvent(new CustomEvent('academy:coaches-updated', { detail: DEFAULT_COACHES }));
  return DEFAULT_COACHES;
}
