'use client';

import { FormEvent, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export default function ForgotPasswordPage() {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage(''); setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`${API}/auth/forgot-password`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: String(form.get('email')) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Unable to request a reset');
      setMessage(data.message ?? 'If the account exists, reset instructions will be sent.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to request a reset'); }
    finally { setBusy(false); }
  }

  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <div className="brand">pilgrim<span> / visibility</span></div><p className="eyebrow">ACCOUNT RECOVERY</p><h1>Forgot password?</h1>
    <p>Enter your account email and we’ll send reset instructions if it exists.</p>
    <label>Email<input required name="email" type="email" autoComplete="email" /></label>
    {message && <p role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Sending…' : 'Send reset instructions'}</button><a href="/login">Back to sign in</a>
  </form></main>;
}
