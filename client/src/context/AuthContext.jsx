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
  const localMode = isLocalAuthEnabled();

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        if (localMode) {
          const localUser = await localMe();
          if (active) setUser(localUser);
          return;
        }

        const { data } = await api.get('/auth/me');
        if (active) setUser(data.user);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    restoreSession();
    return () => { active = false; };
  }, [localMode]);

  const value = useMemo(() => ({
    user,
    loading,
    authMode: localMode ? 'local' : 'api',
    async login(email, password) {
      if (localMode) {
        const signedInUser = await localLogin(email, password);
        setUser(signedInUser);
        return signedInUser;
      }

      const { data } = await api.post('/auth/login', { email, password });
      setUser(data.user);
      return data.user;
    },
    async logout() {
      try {
        if (localMode) await localLogout();
        else await api.post('/auth/logout');
      } finally {
        setUser(null);
      }
    },
  }), [user, loading, localMode]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
