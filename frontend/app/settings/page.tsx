'use client';
import { useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type Health = { checkedAt: string; meaning: string; providers: Record<string, 'configured' | 'not_configured'> };
type Schedule = { task: 'collection' | 'analysis' | 'visibility' | 'export'; cronExpression: string; timeZone: string; enabled: boolean };

function Settings() {
  const { token, user } = useAuth();
  const [health, setHealth] = useState<Health | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [scheduleBusy, setScheduleBusy] = useState('');
  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError('');
    try {
      const headers = { authorization: `Bearer ${token}` };
      const [healthResponse, scheduleResponse] = await Promise.all([
        fetch(`${API}/data-sources/health`, { headers, credentials: 'include' }),
        fetch(`${API}/schedules`, { headers, credentials: 'include' }),
      ]);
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
  const canManageSchedules = user?.role === 'SUPER_ADMIN' || user?.role === 'OWNER' || user?.role === 'ADMIN';
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/analytics">Analytics</a><a href="/reports">Reports</a><a className="active" href="/settings">Settings</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a></nav></aside><section className="main"><header><div><p className="eyebrow">CONFIGURATION</p><h1>Settings</h1></div><button onClick={() => void load()} disabled={busy}>{busy ? 'Checking…' : 'Refresh status'}</button></header><p>Credential presence only; this does not verify provider API access.</p>{error && <p role="alert">{error}</p>}{busy && !health && <p role="status">Loading integration status…</p>}{health && <><div className="cards">{Object.entries(health.providers).map(([name, status]) => <article key={name}><label>{name}</label><strong>{status === 'configured' ? 'Configured' : 'Not configured'}</strong></article>)}</div><small>Last checked {new Date(health.checkedAt).toLocaleString()} · {health.meaning}</small></>}{!busy && !error && !health && <div className="empty">No integration status available.</div>}<h2>Schedules</h2>{!schedules.length && !busy && <div className="empty">No schedules configured.</div>}{schedules.map((schedule) => <article className="panel" key={schedule.task}><h3>{schedule.task}</h3><div className="actions"><label>Cron expression<input value={schedule.cronExpression} disabled={!canManageSchedules} onChange={(event) => setSchedules((items) => items.map((item) => item.task === schedule.task ? { ...item, cronExpression: event.target.value } : item))} /></label><label>Time zone<input value={schedule.timeZone} disabled={!canManageSchedules} onChange={(event) => setSchedules((items) => items.map((item) => item.task === schedule.task ? { ...item, timeZone: event.target.value } : item))} /></label><label><input type="checkbox" checked={schedule.enabled} disabled={!canManageSchedules} onChange={(event) => setSchedules((items) => items.map((item) => item.task === schedule.task ? { ...item, enabled: event.target.checked } : item))} /> Enabled</label>{canManageSchedules && <><button disabled={Boolean(scheduleBusy)} onClick={() => void save(schedule)}>{scheduleBusy === schedule.task ? 'Saving…' : 'Save schedule'}</button><button disabled={Boolean(scheduleBusy)} onClick={() => void runNow(schedule.task)}>Run now</button></>}</div></article>)}</section></main>;
}

export default function Page() { return <Protected><Settings /></Protected>; }
