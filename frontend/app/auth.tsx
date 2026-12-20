'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type User = { id: string; name: string; email: string; role: string };
type AuthState = { user: User | null; token: string | null; csrfToken: string; ready: boolean; login(email: string, password: string): Promise<void>; register(name: string, email: string, password: string): Promise<void>; logout(): Promise<void> };
const Context = createContext<AuthState | null>(null);
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null); const [token, setToken] = useState<string | null>(null); const [ready, setReady] = useState(false); const [csrfToken, setCsrfToken] = useState('');
  useEffect(() => { fetch(`${API}/auth/csrf`, { credentials: 'include' }).then(async (r) => r.ok ? r.json() : null).then(async (csrfData) => { if (!csrfData?.csrfToken) return null; setCsrfToken(csrfData.csrfToken); const response = await fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': csrfData.csrfToken } }); return response.ok ? response.json() : null; }).then((data) => { if (data) { setUser(data.user); setToken(data.accessToken); setCsrfToken(data.csrfToken); } }).catch(() => undefined).finally(() => setReady(true)); }, []);
  useEffect(() => { if (!token || !csrfToken) return; const timer = window.setInterval(() => { fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': csrfToken } }).then(async (response) => { if (!response.ok) throw new Error('Session refresh failed'); return response.json(); }).then((data) => { setUser(data.user); setToken(data.accessToken); setCsrfToken(data.csrfToken); }).catch(() => { setUser(null); setToken(null); }); }, 10 * 60 * 1000); return () => window.clearInterval(timer); }, [token, csrfToken]);
  const value = useMemo<AuthState>(() => ({
    user,
    token,
    csrfToken,
    ready,
    async login(email, password) {
      const response = await fetch(`${API}/auth/login`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Login failed');
      setUser(data.user); setToken(data.accessToken); setCsrfToken(data.csrfToken);
    },
    async register(name, email, password) {
      const response = await fetch(`${API}/auth/register`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, email, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Registration failed');
      setUser(data.user); setToken(data.accessToken); setCsrfToken(data.csrfToken);
    },
    async logout() {
      await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': csrfToken } });
      setUser(null); setToken(null); setCsrfToken('');
    },
  }), [user, token, ready, csrfToken]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAuth() { const value = useContext(Context); if (!value) throw new Error('AuthProvider is missing'); return value; }
export function Protected({ children }: { children: React.ReactNode }) { const { user, ready } = useAuth(); const router = useRouter(); useEffect(() => { if (ready && !user) router.replace('/login'); }, [ready, user, router]); return ready && user ? <>{children}</> : <main className="auth-wait">Checking your session…</main>; }
