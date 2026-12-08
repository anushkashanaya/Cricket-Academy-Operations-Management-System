/**
 * Local staff auth for frontend-only development.
 * Replace with the Express/JWT API when the database stage begins.
 * These accounts are for local UI testing only — not production credentials.
 */

const SESSION_KEY = 'academy_local_session';
const LOCAL_PROFILES_KEY = 'academy_local_profiles';

export const LOCAL_STAFF = [
  {
    id: 'local-admin-1',
    email: 'admin@rxcricket.local',
    password: 'AdminDemo123!',
    role: 'ADMIN',
    displayName: 'Academy Admin',
    phone: '+91 98450 00001',
    dateOfBirth: null,
    address: '',
    accountStatus: 'ACTIVE',
    createdAt: '2026-11-16T10:00:00.000Z',
  },
  {
    id: 'local-coach-1',
    email: 'coach@rxcricket.local',
    password: 'CoachDemo123!',
    role: 'COACH',
    displayName: 'Arjun Mehta',
    coachId: 'coach-1',
    phone: '+91 98450 12345',
    dateOfBirth: null,
    address: '',
    accountStatus: 'ACTIVE',
    createdAt: '2026-11-16T10:00:00.000Z',
  },
];

export function isLocalAuthEnabled() {
  // Default to local while backend/DB work is deferred.
  // Set VITE_AUTH_MODE=api when the real auth server is ready.
  return (typeof import.meta !== 'undefined' && import.meta.env?.VITE_AUTH_MODE) !== 'api';
}

function getLocalStaffDirectory() {
  try {
    const raw = sessionStorage.getItem(LOCAL_PROFILES_KEY);
    if (!raw) return LOCAL_STAFF;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : LOCAL_STAFF;
  } catch {
    return LOCAL_STAFF;
  }
}

function saveLocalStaffDirectory(list) {
  sessionStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(list));
}

function toPublicUser(staff) {
  return {
    id: staff.id,
    email: staff.email,
    role: staff.role,
    displayName: staff.displayName,
    coachId: staff.coachId || null,
    phone: staff.phone || '',
    dateOfBirth: staff.dateOfBirth || null,
    address: staff.address || '',
    accountStatus: staff.accountStatus || 'ACTIVE',
    createdAt: staff.createdAt || null,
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
  const directory = getLocalStaffDirectory();
  const match = directory.find(
    (staff) => staff.email.toLowerCase() === normalized && staff.password === password,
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

export async function localGetProfile() {
  const session = readLocalSession();
  if (!session) {
    throw new Error('Sign in to view your profile.');
  }
  const directory = getLocalStaffDirectory();
  const match = directory.find((s) => s.id === session.id);
  return match ? toPublicUser(match) : session;
}

export async function localUpdateProfile(updates) {
  const session = readLocalSession();
  if (!session) {
    throw new Error('Sign in to update your profile.');
  }
  const directory = getLocalStaffDirectory().map((item) => ({ ...item }));
  const normalizedEmail = updates.email.trim().toLowerCase();
  const duplicate = directory.find(
    (s) => s.id !== session.id && s.email.toLowerCase() === normalizedEmail,
  );
  if (duplicate) {
    throw new Error('This email address is already in use by another account.');
  }

  const idx = directory.findIndex((s) => s.id === session.id);
  if (idx === -1) {
    throw new Error('User profile not found.');
  }

  directory[idx] = {
    ...directory[idx],
    displayName: updates.displayName.trim(),
    email: normalizedEmail,
    phone: updates.phone ? updates.phone.trim() : '',
    dateOfBirth: updates.dateOfBirth || null,
    address: updates.address ? updates.address.trim() : '',
  };

  saveLocalStaffDirectory(directory);
  const publicUser = toPublicUser(directory[idx]);
  writeLocalSession(publicUser);
  return publicUser;
}

export async function localChangePassword({ currentPassword, newPassword }) {
  const session = readLocalSession();
  if (!session) {
    throw new Error('Sign in to change your password.');
  }
  const directory = getLocalStaffDirectory().map((item) => ({ ...item }));
  const idx = directory.findIndex((s) => s.id === session.id);
  if (idx === -1) {
    throw new Error('User account not found.');
  }
  if (directory[idx].password !== currentPassword) {
    throw new Error('Current password is incorrect.');
  }
  directory[idx].password = newPassword;
  saveLocalStaffDirectory(directory);
  return { ok: true, message: 'Password updated successfully.' };
}
