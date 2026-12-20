'use client';

import { FormEvent, Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export default function ActivatePage() {
  return <Suspense fallback={<main className="login-shell"><div className="login-card">Loading invitation…</div></main>}>
    <ActivateForm />
  </Suspense>;
}

function ActivateForm() {
  const search = useSearchParams();
  const [setupToken, setSetupToken] = useState(search.get('token') ?? '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== String(form.get('confirmPassword'))) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API}/auth/activate-account`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ setupToken, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Activation failed');
      setMessage('Account activated. You can now sign in.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Activation failed'); }
    finally { setBusy(false); }
  }
  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <div className="brand">pilgrim<span> / visibility</span></div>
    <p className="eyebrow">INVITATION</p><h1>Activate account</h1>
    <label>Setup token<input required minLength={32} value={setupToken} onChange={(event) => setSetupToken(event.target.value)} /></label>
    <label>Password<input required minLength={12} type="password" name="password" autoComplete="new-password" /></label>
    <label>Confirm password<input required minLength={12} type="password" name="confirmPassword" autoComplete="new-password" /></label>
    {message && <p role="status">{message} <a href="/login">Sign in</a></p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Activating…' : 'Activate account'}</button>
  </form></main>;
}
