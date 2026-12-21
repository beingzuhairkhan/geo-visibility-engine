'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../auth';

export default function RegisterPage() {
  const { user, ready, register } = useAuth();
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (ready && user) router.replace('/'); }, [ready, user, router]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== String(form.get('confirmPassword'))) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      await register(String(form.get('name')), String(form.get('email')), password);
      router.replace('/');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  }
  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <div className="brand">pilgrim<span> / visibility</span></div>
    <p className="eyebrow">NEW WORKSPACE</p><h1>Create account</h1>
    <p className="notice" role="note">Note: The backend runs on Render's free tier and may be asleep between visits. The first request can take a few seconds while it wakes up.</p>
    <label>Name<input required minLength={2} name="name" autoComplete="name" /></label>
    <label>Email<input required type="email" name="email" autoComplete="email" /></label>
    <label>Password<input required minLength={12} type="password" name="password" autoComplete="new-password" /></label>
    <label>Confirm password<input required minLength={12} type="password" name="confirmPassword" autoComplete="new-password" /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Creating…' : 'Create personal workspace'}</button>
    <a href="/login">Already have an account? Sign in</a>
  </form></main>;
}
