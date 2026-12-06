import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import api from '../services/api.js';
import {
  isLocalAuthEnabled,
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
    let active = true;

    async function restoreSession() {
      try {
        const { data } = await api.get('/auth/me');
        if (active && data?.user) {
          setUser(data.user);
          setAuthMode('api');
          return;
        }
      } catch (err) {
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
    return () => { active = false; };
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    authMode,
    async login(email, password) {
      try {
        const { data } = await api.post('/auth/login', { email, password });
        if (data?.token) {
          sessionStorage.setItem('academy_jwt_token', data.token);
        }
        setUser(data.user);
        setAuthMode('api');
        return data.user;
      } catch (apiError) {
        // If 401 invalid credentials, check if local fallback demo matches
        const status = apiError.response?.status;
        if (status === 401 || !apiError.response) {
          try {
            const localUser = await localLogin(email, password);
            setUser(localUser);
            setAuthMode('local');
            return localUser;
          } catch (localError) {
            throw apiError;
          }
        }
        throw apiError;
      }
    },
    async logout() {
      try {
        sessionStorage.removeItem('academy_jwt_token');
        await api.post('/auth/logout').catch(() => {});
        await localLogout().catch(() => {});
      } finally {
        setUser(null);
      }
    },
    // Helper to refresh user profile data in state
    updateUserStatus(newStatus) {
      setUser((prev) => (prev ? { ...prev, status: newStatus } : null));
    },
  }), [user, loading, authMode]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
