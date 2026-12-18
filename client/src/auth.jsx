import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setToken, setUnauthorizedHandler } from './api.js';

const STORAGE_KEY = 'budgetary.session';
const AuthContext = createContext(null);

// A stored session is used only if it has more than a minute left.
function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (s?.token && s.expiresAt > Date.now() + 60_000) {
      setToken(s.token);
      return s;
    }
  } catch {
    // Corrupt entry: fall through and clear it.
  }
  localStorage.removeItem(STORAGE_KEY);
  return null;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loadSession);
  const [notice, setNotice] = useState(null);

  const logout = useCallback((message) => {
    localStorage.removeItem(STORAGE_KEY);
    setToken(null);
    setSession(null);
    setNotice(typeof message === 'string' ? message : null);
  }, []);

  const login = useCallback(async (mode, username, password) => {
    const s = await api.post(`/auth/${mode === 'register' ? 'register' : 'login'}`, {
      username,
      password,
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    setToken(s.token);
    setNotice(null);
    setSession(s);
  }, []);

  // Log out when the token expires. The timer is cleared whenever the session
  // changes or the provider unmounts, so it can never fire for an old login.
  useEffect(() => {
    if (!session) return undefined;
    const timer = setTimeout(
      () => logout('Your session expired. Please log in again.'),
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session, logout]);

  // And when the server rejects the token for any other reason.
  useEffect(() => {
    setUnauthorizedHandler((message) => logout(message ?? 'Please log in again.'));
  }, [logout]);

  const value = useMemo(
    () => ({ user: session?.user ?? null, login, logout, notice }),
    [session, login, logout, notice],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
