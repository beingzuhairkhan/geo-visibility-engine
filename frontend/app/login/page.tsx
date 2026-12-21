'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../auth';

export default function LoginPage() {
  const { user, ready, login } = useAuth(); const router = useRouter(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (ready && user) router.replace('/'); }, [ready, user, router]);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(''); setBusy(true); const form = new FormData(event.currentTarget); try { await login(String(form.get('email')), String(form.get('password'))); router.replace('/'); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to sign in'); } finally { setBusy(false); } }
  return <main className="login-shell"><form className="login-card" onSubmit={submit}><div className="brand">pilgrim<span> / visibility</span></div><p className="eyebrow">SECURE WORKSPACE</p><h1>Sign in</h1><p className="notice" role="note">Note: The backend runs on Render's free tier and may be asleep between visits. The first request can take a few seconds while it wakes up.</p><label>Email<input required name="email" type="email" autoComplete="username" /></label><label>Password<input required name="password" type="password" autoComplete="current-password" /></label>{error && <p className="form-error" role="alert">{error}</p>}<button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button><div className="login-links"><a href="/register">Create workspace</a></div></form></main>;
}
