'use client';

import { FormEvent, Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="login-shell"><div className="login-card">Loading password reset…</div></main>}>
    <ResetPasswordForm />
  </Suspense>;
}

function ResetPasswordForm() {
  const search = useSearchParams();
  const token = search.get('token') ?? '';
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== String(form.get('confirmPassword'))) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API}/auth/reset-password`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'This reset link is invalid or expired');
      setMessage('Password updated. You can now sign in.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to reset password'); }
    finally { setBusy(false); }
  }

  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <div className="brand">pilgrim<span> / visibility</span></div><p className="eyebrow">ACCOUNT RECOVERY</p><h1>Set a new password</h1>
    {!token && <p className="form-error" role="alert">The reset link is missing its token. Request a new one.</p>}
    <label>New password<input required minLength={12} name="password" type="password" autoComplete="new-password" /></label>
    <label>Confirm password<input required minLength={12} name="confirmPassword" type="password" autoComplete="new-password" /></label>
    {message && <p role="status">{message} <a href="/login">Sign in</a></p>}{error && <p className="form-error" role="alert">{error}</p>}
    <button disabled={busy || !token}>{busy ? 'Updating…' : 'Update password'}</button><a href="/forgot-password">Request another link</a>
  </form></main>;
}
