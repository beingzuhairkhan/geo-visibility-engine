'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type User = { id: string; name: string; email: string; role: string };
type SavedSession = { user: User; accessToken: string; expiresAt: number };
type AuthState = { user: User | null; token: string | null; csrfToken: string; ready: boolean; login(email: string, password: string): Promise<void>; register(name: string, email: string, password: string): Promise<void>; logout(): Promise<void> };
const Context = createContext<AuthState | null>(null);
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
const SESSION_KEY = 'pilgrim.auth.session';

function readSession(): SavedSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as SavedSession | null;
    return session && session.expiresAt > Date.now() + 5000 ? session : null;
  } catch { return null; }
}
function saveSession(user: User, accessToken: string) {
  try {
    const payload = JSON.parse(atob(accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const session = { user, accessToken, expiresAt: Number(payload.exp) * 1000 } satisfies SavedSession;
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  } catch { localStorage.removeItem(SESSION_KEY); return null; }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');

  const accept = useCallback((data: { user: User; accessToken: string; csrfToken?: string }) => {
    setUser(data.user); setToken(data.accessToken);
    if (data.csrfToken) setCsrfToken(data.csrfToken);
    saveSession(data.user, data.accessToken);
  }, []);

  useEffect(() => {
    let active = true;
    const cached = readSession();
    if (cached) { setUser(cached.user); setToken(cached.accessToken); }
    (async () => {
      try {
        const csrfResponse = await fetch(`${API}/auth/csrf`, { credentials: 'include' });
        const csrfData = csrfResponse.ok ? await csrfResponse.json() : null;
        if (csrfData?.csrfToken) {
          if (active) setCsrfToken(csrfData.csrfToken);
          const response = await fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': csrfData.csrfToken } });
          if (response.ok && active) accept(await response.json());
          else if (!cached && active) { setUser(null); setToken(null); }
        } else if (!cached && active) { setUser(null); setToken(null); }
      } catch {
        if (!cached && active) { setUser(null); setToken(null); }
      } finally { if (active) setReady(true); }
    })();
    const syncTab = (event: StorageEvent) => {
      if (event.key !== SESSION_KEY) return;
      const next = readSession(); setUser(next?.user ?? null); setToken(next?.accessToken ?? null);
    };
    window.addEventListener('storage', syncTab);
    return () => { active = false; window.removeEventListener('storage', syncTab); };
  }, [accept]);

  useEffect(() => {
    if (!token || !csrfToken) return;
    const refresh = async () => {
      try {
        const response = await fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': csrfToken } });
        if (!response.ok) { if (!readSession()) { setUser(null); setToken(null); localStorage.removeItem(SESSION_KEY); } return; }
        accept(await response.json());
      } catch { if (!readSession()) { setUser(null); setToken(null); localStorage.removeItem(SESSION_KEY); } }
    };
    const timer = window.setInterval(() => void refresh(), 5 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [token, csrfToken, accept]);

  const value = useMemo<AuthState>(() => ({
    user, token, csrfToken, ready,
    async login(email, password) {
      const response = await fetch(`${API}/auth/login`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Login failed'); accept(data);
    },
    async register(name, email, password) {
      const response = await fetch(`${API}/auth/register`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, email, password }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Registration failed'); accept(data);
    },
    async logout() {
      let csrf = csrfToken;
      if (!csrf) {
        const csrfResponse = await fetch(`${API}/auth/csrf`, { credentials: 'include' });
        const csrfData = csrfResponse.ok ? await csrfResponse.json() : null;
        if (!csrfData?.csrfToken) throw new Error('Could not prepare secure logout; your session is still active');
        csrf = csrfData.csrfToken;
        setCsrfToken(csrf);
      }
      const response = await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': csrf } });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.message ?? 'Logout failed; your session is still active');
      }
      setUser(null); setToken(null); setCsrfToken(''); localStorage.removeItem(SESSION_KEY);
    },
  }), [user, token, csrfToken, ready, accept]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAuth() { const value = useContext(Context); if (!value) throw new Error('AuthProvider is missing'); return value; }
export function Protected({ children }: { children: React.ReactNode }) { const { user, ready } = useAuth(); const router = useRouter(); useEffect(() => { if (ready && !user) router.replace('/login'); }, [ready, user, router]); return ready && user ? <>{children}</> : <main className="auth-wait"><span className="spinner" />Checking your session…</main>; }
