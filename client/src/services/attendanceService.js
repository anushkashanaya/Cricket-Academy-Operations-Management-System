import api from './api.js';

const ATTENDANCE_STORAGE_KEY = 'academy_coach_attendance';
const today = new Date().toISOString().slice(0, 10);

export const DEFAULT_ATTENDANCE = [
  {
    id: 'att-1',
    coachId: 'coach-1',
    coachName: 'Arjun Mehta',
    date: today,
    checkInAt: new Date(new Date().setHours(6, 15, 0, 0)).toISOString(),
    checkOutAt: null,
    status: 'Present',
    note: 'On-time morning arrival',
  },
  {
    id: 'att-2',
    coachId: 'coach-2',
    coachName: 'Karan Singh',
    date: today,
    checkInAt: new Date(new Date().setHours(7, 45, 0, 0)).toISOString(),
    checkOutAt: null,
    status: 'Present',
    note: 'Arrived for U-16 session',
  },
  {
    id: 'att-3',
    coachId: 'coach-3',
    coachName: 'Vikram Sen',
    date: today,
    checkInAt: new Date(new Date().setHours(8, 10, 0, 0)).toISOString(),
    checkOutAt: null,
    status: 'Present',
    note: 'Indoor nets duty',
  },
  {
    id: 'att-4',
    coachId: 'coach-4',
    coachName: 'Praveen Sharma',
    date: today,
    checkInAt: new Date(new Date().setHours(8, 40, 0, 0)).toISOString(),
    checkOutAt: null,
    status: 'Present',
    note: 'Reported for morning clinic',
  },
];

export function getStoredAttendance() {
  try {
    const raw = sessionStorage.getItem(ATTENDANCE_STORAGE_KEY);
    if (!raw) {
      sessionStorage.setItem(ATTENDANCE_STORAGE_KEY, JSON.stringify(DEFAULT_ATTENDANCE));
      return DEFAULT_ATTENDANCE;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_ATTENDANCE;
  } catch {
    return DEFAULT_ATTENDANCE;
  }
}

export function cacheStoredAttendance(records) {
  try {
    sessionStorage.setItem(ATTENDANCE_STORAGE_KEY, JSON.stringify(records));
  } catch (error) {
    console.error('Failed to cache attendance', error);
  }
}

export function saveStoredAttendance(records) {
  cacheStoredAttendance(records);
  window.dispatchEvent(new CustomEvent('academy:attendance-updated', { detail: records }));
}

export async function getAttendance(filters = {}, { signal } = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.date) params.set('date', filters.date);
    if (filters.coachId) params.set('coachId', filters.coachId);

    const response = await api.get(`/attendance?${params.toString()}`, { signal });
    if (response?.data) {
      return response.data;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  const list = getStoredAttendance();
  return {
    attendance: list,
    coachStats: [],
  };
}

export async function getMyAttendance({ signal } = {}) {
  try {
    const response = await api.get('/attendance/me', { signal });
    if (response?.data) {
      return response.data;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  // Fallback for demo coach-1
  const list = getStoredAttendance();
  const coach1Records = list.filter((a) => a.coachId === 'coach-1');
  const todayRecord = coach1Records.find((a) => a.date === today);
  const isCheckedIn = Boolean(todayRecord && todayRecord.checkInAt && !todayRecord.checkOutAt);

  return {
    coachId: 'coach-1',
    todayRecord: todayRecord || null,
    isCheckedIn,
    currentStatus: isCheckedIn ? 'Free' : 'Absent',
    history: coach1Records,
    monthlyPercentage: 96,
    totalHoursThisMonth: 48,
  };
}

export async function checkIn(note = '') {
  try {
    const response = await api.post('/attendance/check-in', { note });
    if (response?.data) {
      window.dispatchEvent(new CustomEvent('academy:attendance-updated'));
      window.dispatchEvent(new CustomEvent('academy:coaches-updated'));
      return response.data;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  // Fallback for coach-1
  const list = getStoredAttendance();
  const existing = list.find((a) => a.coachId === 'coach-1' && a.date === today);
  if (existing && existing.checkInAt && !existing.checkOutAt) {
    throw new Error('Coach has already checked in for today.');
  }

  const now = new Date().toISOString();
  let updated;
  if (existing) {
    existing.checkInAt = now;
    existing.checkOutAt = null;
    existing.status = 'Present';
    updated = [...list];
  } else {
    const newRecord = {
      id: `att-${Date.now()}`,
      coachId: 'coach-1',
      coachName: 'Arjun Mehta',
      date: today,
      checkInAt: now,
      checkOutAt: null,
      status: 'Present',
      note: note || 'Checked in',
    };
    updated = [newRecord, ...list];
  }
  saveStoredAttendance(updated);
  return { ok: true, status: 'Free' };
}

export async function checkOut() {
  try {
    const response = await api.post('/attendance/check-out');
    if (response?.data) {
      window.dispatchEvent(new CustomEvent('academy:attendance-updated'));
      window.dispatchEvent(new CustomEvent('academy:coaches-updated'));
      return response.data;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  const list = getStoredAttendance();
  const record = list.find((a) => a.coachId === 'coach-1' && a.date === today);
  if (!record || !record.checkInAt) {
    throw new Error('Cannot check out: No active check-in record found for today.');
  }

  record.checkOutAt = new Date().toISOString();
  saveStoredAttendance([...list]);
  return { ok: true, status: 'Absent' };
}

export async function submitCorrection(data) {
  try {
    const response = await api.post('/attendance/correction', data);
    if (response?.data) {
      window.dispatchEvent(new CustomEvent('academy:attendance-updated'));
      return response.data;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  const list = getStoredAttendance();
  const newRecord = {
    id: `att-corr-${Date.now()}`,
    coachId: data.coachId,
    coachName: 'Coach',
    date: data.date,
    checkInAt: data.checkInAt,
    checkOutAt: data.checkOutAt,
    status: data.status || 'Present',
    note: `Correction: ${data.reason}`,
    isCorrection: true,
  };
  saveStoredAttendance([newRecord, ...list]);
  return { ok: true, record: newRecord };
}
