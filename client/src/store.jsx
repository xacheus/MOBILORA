/* MOVENTRA global state: auth session, selected location, toasts. */
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from './api.js';

const AuthCtx = createContext(null);
const LocCtx = createContext(null);
const ToastCtx = createContext(null);   // push(msg, kind)
const ToastListCtx = createContext([]); // [{id,msg,kind}]

export function AppProviders({ children }) {
  const [session, setSession] = useState({ user: null, profiles: [], admin: false, subscription: null, loading: true });
  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState(() => localStorage.getItem('mobilora_loc') || '1');
  const [toasts, setToasts] = useState([]);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get('/api/auth/me');
      // Defaults first so a null/HTML body can never leave the session
      // shapeless (which would crash consumers reading user/profiles/admin).
      setSession({ user: null, profiles: [], admin: false, subscription: null, ...(data || {}), loading: false });
      return data;
    } catch {
      setSession({ user: null, profiles: [], admin: false, subscription: null, loading: false });
      return null;
    }
  }, []);

  const toast = useCallback((msg, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    api.get('/api/locations').then((d) => setLocations(Array.isArray(d?.locations) ? d.locations : [])).catch(() => {});
  }, []);
  useEffect(() => { localStorage.setItem('mobilora_loc', String(locationId)); }, [locationId]);

  const login = async (email, password) => {
    const d = await api.post('/api/auth/login', { email, password });
    await refresh();
    return d.user;
  };
  const register = async (body) => {
    const d = await api.post('/api/auth/register', body);
    await refresh();
    return d.user;
  };
  const logout = async () => {
    await api.post('/api/auth/logout').catch(() => {});
    setSession({ user: null, profiles: [], admin: false, subscription: null, loading: false });
  };

  return (
    <AuthCtx.Provider value={{ ...session, refresh, login, register, logout }}>
      <LocCtx.Provider value={{ locations, locationId, setLocationId }}>
        <ToastCtx.Provider value={toast}>
          <ToastListCtx.Provider value={toasts}>{children}</ToastListCtx.Provider>
        </ToastCtx.Provider>
      </LocCtx.Provider>
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
export const useLoc = () => useContext(LocCtx);
export const useToast = () => useContext(ToastCtx);

export function ToastHost() {
  const toasts = useContext(ToastListCtx);
  return (
    <div className="toast-host" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>
      ))}
    </div>
  );
}