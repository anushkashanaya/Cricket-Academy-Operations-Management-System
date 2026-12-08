import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../services/api.js';
import {
  localLogin,
  localLogout,
  localMe,
} from '../services/localAuth.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState('api');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function restoreSession() {
      try {
        const { data } = await api.get('/auth/me', { signal: controller.signal });
        if (active && data?.user) {
          setUser(data.user);
          setAuthMode('api');
          return;
        }
      } catch (err) {
        if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
        // Fall back to local session if API is not running or unauthenticated
        try {
          const localUser = await localMe();
          if (active && localUser) {
            setUser(localUser);
            setAuthMode('local');
          }
        } catch {
          if (active) setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    restoreSession();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const login = useCallback(async (email, password) => {
    try {
      const { data } = await api.post('/auth/login', { email, password });
      if (data?.token) {
        sessionStorage.setItem('academy_jwt_token', data.token);
      }
      setUser(data.user);
      setAuthMode('api');
      return data.user;
    } catch (apiError) {
      // If 401 invalid credentials or API unreachable, check if local fallback demo matches
      const status = apiError.response?.status;
      if (status === 401 || !apiError.response) {
        try {
          const localUser = await localLogin(email, password);
          setUser(localUser);
          setAuthMode('local');
          return localUser;
        } catch {
          throw apiError;
        }
      }
      throw apiError;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      sessionStorage.removeItem('academy_jwt_token');
      await api.post('/auth/logout').catch(() => {});
      await localLogout().catch(() => {});
    } finally {
      setUser(null);
    }
  }, []);

  const updateUserStatus = useCallback((newStatus) => {
    setUser((prev) => {
      if (!prev || prev.status === newStatus) return prev;
      return { ...prev, status: newStatus };
    });
  }, []);

  const updateUserProfile = useCallback((updatedUser, token = null) => {
    if (token) {
      try {
        sessionStorage.setItem('academy_jwt_token', token);
      } catch {}
    }
    setUser((prev) => {
      if (!prev) return updatedUser || null;
      return {
        ...prev,
        ...updatedUser,
      };
    });
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    authMode,
    login,
    logout,
    updateUserStatus,
    updateUserProfile,
  }), [user, loading, authMode, login, logout, updateUserStatus, updateUserProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
