/**
 * Local staff auth for frontend-only development.
 * Replace with the Express/JWT API when the database stage begins.
 * These accounts are for local UI testing only — not production credentials.
 */

const SESSION_KEY = 'academy_local_session';

export const LOCAL_STAFF = [
  {
    id: 'local-admin-1',
    email: 'admin@rxcricket.local',
    password: 'AdminDemo123!',
    role: 'ADMIN',
    displayName: 'Academy Admin',
  },
  {
    id: 'local-coach-1',
    email: 'coach@rxcricket.local',
    password: 'CoachDemo123!',
    role: 'COACH',
    displayName: 'Arjun Mehta',
  },
];

export function isLocalAuthEnabled() {
  // Default to local while backend/DB work is deferred.
  // Set VITE_AUTH_MODE=api when the real auth server is ready.
  return (typeof import.meta !== 'undefined' && import.meta.env?.VITE_AUTH_MODE) !== 'api';
}

function toPublicUser(staff) {
  return {
    id: staff.id,
    email: staff.email,
    role: staff.role,
    displayName: staff.displayName,
  };
}

export function readLocalSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const user = JSON.parse(raw);
    if (!user?.id || !user?.email || !['ADMIN', 'COACH'].includes(user.role)) return null;
    return user;
  } catch {
    return null;
  }
}

export function writeLocalSession(user) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function clearLocalSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

export async function localLogin(email, password) {
  const normalized = String(email ?? '').trim().toLowerCase();
  const match = LOCAL_STAFF.find(
    (staff) => staff.email === normalized && staff.password === password,
  );
  if (!match) {
    const error = new Error('Invalid credentials');
    error.response = { status: 401 };
    throw error;
  }
  const user = toPublicUser(match);
  writeLocalSession(user);
  return user;
}

export async function localMe() {
  return readLocalSession();
}

export async function localLogout() {
  clearLocalSession();
}
