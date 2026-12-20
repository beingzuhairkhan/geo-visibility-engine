'use client';
import { useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type Health = { checkedAt: string; meaning: string; providers: Record<string, 'configured' | 'not_configured'> };

function Settings() {
  const { token } = useAuth();
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`${API}/data-sources/health`, { headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? 'Integration settings could not be loaded');
      setHealth(body);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Integration settings could not be loaded'); }
    finally { setBusy(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/analytics">Analytics</a><a href="/reports">Reports</a><a className="active" href="/settings">Settings</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a></nav></aside><section className="main"><header><div><p className="eyebrow">CONFIGURATION</p><h1>Settings</h1></div><button onClick={() => void load()} disabled={busy}>{busy ? 'Checking…' : 'Refresh status'}</button></header><p>Credential presence only; this does not verify provider API access.</p>{error && <p role="alert">{error}</p>}{busy && !health && <p role="status">Loading integration status…</p>}{health && <><div className="cards">{Object.entries(health.providers).map(([name, status]) => <article key={name}><label>{name}</label><strong>{status === 'configured' ? 'Configured' : 'Not configured'}</strong></article>)}</div><small>Last checked {new Date(health.checkedAt).toLocaleString()} · {health.meaning}</small></>}{!busy && !error && !health && <div className="empty">No integration status available.</div>}</section></main>;
}

export default function Page() { return <Protected><Settings /></Protected>; }
