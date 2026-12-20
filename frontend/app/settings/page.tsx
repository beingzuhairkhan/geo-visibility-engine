'use client';
import { useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';
import { FormEvent } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type Health = { checkedAt: string; meaning: string; providers: Record<string, 'configured' | 'not_configured'> };
type Schedule = { task: 'collection' | 'analysis' | 'visibility' | 'export'; cronExpression: string; timeZone: string; enabled: boolean };

function Settings() {
  const { token, csrfToken, user } = useAuth();
  const [health, setHealth] = useState<Health | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [scheduleBusy, setScheduleBusy] = useState('');
  const [sessions, setSessions] = useState<any[]>([]);
  const [accountMessage, setAccountMessage] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);
  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError('');
    try {
      const headers = { authorization: `Bearer ${token}` };
      const [healthResponse, scheduleResponse] = await Promise.all([
        fetch(`${API}/data-sources/health`, { headers, credentials: 'include' }),
        fetch(`${API}/schedules`, { headers, credentials: 'include' }),
      ]);
      const sessionResponse = await fetch(`${API}/auth/sessions`, { headers, credentials: 'include' });
      if (sessionResponse.ok) setSessions(await sessionResponse.json());
      const [healthBody, scheduleBody] = await Promise.all([healthResponse.json(), scheduleResponse.json()]);
      if (!healthResponse.ok) throw new Error(healthBody.message ?? 'Integration status could not be loaded');
      if (!scheduleResponse.ok) throw new Error(scheduleBody.message ?? 'Schedules could not be loaded');
      setHealth(healthBody); setSchedules(scheduleBody);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Settings could not be loaded'); }
    finally { setBusy(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  async function save(schedule: Schedule) {
    setScheduleBusy(schedule.task); setError('');
    try {
      const response = await fetch(`${API}/schedules/${schedule.task}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ cronExpression: schedule.cronExpression, timeZone: schedule.timeZone, enabled: schedule.enabled }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? 'Schedule could not be saved');
      setSchedules((items) => items.map((item) => item.task === schedule.task ? body : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Schedule could not be saved'); }
    finally { setScheduleBusy(''); }
  }
  async function runNow(task: Schedule['task']) {
    setScheduleBusy(task); setError('');
    try {
      const response = await fetch(`${API}/schedules/${task}/run`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? 'Scheduled task could not be run');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Scheduled task could not be run'); }
    finally { setScheduleBusy(''); }
  }
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountBusy(true); setAccountMessage('');
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get('currentPassword'));
    const newPassword = String(form.get('newPassword'));
    const confirmPassword = String(form.get('confirmPassword'));
    if (newPassword !== confirmPassword) { setError('Passwords do not match'); setAccountBusy(false); return; }
    try {
      const response = await fetch(`${API}/auth/change-password`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-csrf-token': csrfToken }, credentials: 'include', body: JSON.stringify({ currentPassword, newPassword }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? 'Password change failed');
      setAccountMessage('Password changed. Existing sessions were revoked.');
      event.currentTarget.reset();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Password change failed'); }
    finally { setAccountBusy(false); }
  }
  async function revokeSession(id: string) {
    setAccountBusy(true); setAccountMessage('');
    try {
      const response = await fetch(`${API}/auth/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-csrf-token': csrfToken }, credentials: 'include' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? 'Session could not be revoked');
      setAccountMessage('Session revoked.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Session could not be revoked'); }
    finally { setAccountBusy(false); }
  }
  async function logoutAll() {
    setAccountBusy(true); setAccountMessage('');
    try {
      const response = await fetch(`${API}/auth/logout-all`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-csrf-token': csrfToken }, credentials: 'include' });
      if (!response.ok) throw new Error('Could not revoke all sessions');
      setAccountMessage('All sessions revoked.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not revoke all sessions'); }
    finally { setAccountBusy(false); }
  }
  const canManageSchedules = user?.role === 'SUPER_ADMIN' || user?.role === 'OWNER' || user?.role === 'ADMIN';
  return <main className="shell">
    <aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/analytics">Analytics</a><a href="/reports">Reports</a><a className="active" href="/settings">Settings</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a></nav></aside>
    <section className="main"><header><div><p className="eyebrow">CONFIGURATION</p><h1>Settings</h1></div><button onClick={() => void load()} disabled={busy}>{busy ? 'Checking…' : 'Refresh status'}</button></header>
      <p>Credential presence only; this does not verify provider API access.</p>{error && <p role="alert">{error}</p>}{accountMessage && <p role="status">{accountMessage}</p>}
      {busy && !health && <p role="status">Loading integration status…</p>}
      {health && <><div className="cards">{Object.entries(health.providers).map(([name, status]) => <article key={name}><label>{name}</label><strong>{status === 'configured' ? 'Configured' : 'Not configured'}</strong></article>)}</div><small>Last checked {new Date(health.checkedAt).toLocaleString()} · {health.meaning}</small></>}
      {!busy && !error && !health && <div className="empty">No integration status available.</div>}
      <h2>Account security</h2>
      <form className="account-form" onSubmit={changePassword}>
        <label>Current password<input required minLength={1} type="password" name="currentPassword" autoComplete="current-password" /></label>
        <label>New password<input required minLength={12} type="password" name="newPassword" autoComplete="new-password" /></label>
        <label>Confirm password<input required minLength={12} type="password" name="confirmPassword" autoComplete="new-password" /></label>
        <button disabled={accountBusy}>{accountBusy ? 'Updating…' : 'Change password'}</button>
      </form>
      <h3>Active sessions</h3><div className="run-list">{sessions.map((session) => <article key={session._id} className="session-row"><span>{session.revoked ? 'Revoked' : 'Active'} · expires {new Date(session.expiresAt).toLocaleString()}</span>{!session.revoked && <button disabled={accountBusy} onClick={() => void revokeSession(session._id)}>Revoke</button>}</article>)}</div>
      <button className="danger" disabled={accountBusy} onClick={() => void logoutAll}>Revoke all sessions</button>
      <h2>Schedules</h2>{!schedules.length && !busy && <div className="empty">No schedules configured.</div>}
      {schedules.map((schedule) => <article className="panel" key={schedule.task}><h3>{schedule.task}</h3><div className="actions"><label>Cron expression<input value={schedule.cronExpression} disabled={!canManageSchedules} onChange={(event) => setSchedules((items) => items.map((item) => item.task === schedule.task ? { ...item, cronExpression: event.target.value } : item))} /></label><label>Time zone<input value={schedule.timeZone} disabled={!canManageSchedules} onChange={(event) => setSchedules((items) => items.map((item) => item.task === schedule.task ? { ...item, timeZone: event.target.value } : item))} /></label><label><input type="checkbox" checked={schedule.enabled} disabled={!canManageSchedules} onChange={(event) => setSchedules((items) => items.map((item) => item.task === schedule.task ? { ...item, enabled: event.target.checked } : item))} /> Enabled</label>{canManageSchedules && <><button disabled={Boolean(scheduleBusy)} onClick={() => void save(schedule)}>{scheduleBusy === schedule.task ? 'Saving…' : 'Save schedule'}</button><button disabled={Boolean(scheduleBusy)} onClick={() => void runNow(schedule.task)}>Run now</button></>}</div></article>)}
    </section>
  </main>;
}

export default function Page() { return <Protected><Settings /></Protected>; }
