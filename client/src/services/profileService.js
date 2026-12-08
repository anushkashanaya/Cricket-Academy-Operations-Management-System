import api from './api.js';
import {
  localChangePassword,
  localGetProfile,
  localUpdateProfile,
} from './localAuth.js';

export async function getProfile({ signal } = {}) {
  try {
    const response = await api.get('/profile', { signal });
    if (response?.data?.profile) {
      return response.data.profile;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
    if (err.response) {
      // If server responded with 401 when in local demo fallback, check local session
      if (err.response.status === 401) {
        try {
          return await localGetProfile();
        } catch {
          throw new Error(err.response.data?.error?.message || 'Sign in to view your profile.');
        }
      }
      throw new Error(err.response.data?.error?.message || 'Failed to load profile.');
    }
  }

  return localGetProfile();
}

export async function updateProfile(profileData) {
  try {
    const response = await api.patch('/profile', profileData);
    if (response?.data) {
      return response.data;
    }
  } catch (err) {
    if (err.response) {
      if (err.response.status === 401) {
        try {
          const updated = await localUpdateProfile(profileData);
          return { profile: updated, user: updated };
        } catch (localErr) {
          throw new Error(localErr.message || err.response.data?.error?.message || 'Failed to update profile.');
        }
      }
      throw new Error(err.response.data?.error?.message || 'Failed to update profile.');
    }
  }

  const updated = await localUpdateProfile(profileData);
  return { profile: updated, user: updated };
}

export async function changePassword(passwordData) {
  try {
    const response = await api.patch('/profile/password', passwordData);
    if (response?.data) {
      return response.data;
    }
  } catch (err) {
    if (err.response) {
      if (err.response.status === 401) {
        try {
          return await localChangePassword(passwordData);
        } catch (localErr) {
          throw new Error(localErr.message || err.response.data?.error?.message || 'Failed to update password.');
        }
      }
      throw new Error(err.response.data?.error?.message || 'Failed to update password.');
    }
  }

  return localChangePassword(passwordData);
}
