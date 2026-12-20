'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from './auth';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type Run = { runId: string; status: string; startedAt: string; newRecords: number; duplicateRecords: number };
type Overview = { signals: number; newSignalsThisWeek: number; questionGroups: number; openContentDrafts: number };
function Dashboard() {
  const { user, token, logout } = useAuth();
  const [overview, setOverview] = useState<Overview | null>(null); const [runs, setRuns] = useState<Run[]>([]);
  const [query, setQuery] = useState('hair fall shampoo India'); const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const [loadingError, setLoadingError] = useState('');
  const headers = { authorization: `Bearer ${token}` };
  const load = useCallback(async () => {
    if (!token) return;
    setLoadingError('');
    try {
      const [summary, history] = await Promise.all([fetch(`${API}/analytics/overview`, { headers, credentials: 'include' }), fetch(`${API}/collection/runs?limit=5`, { headers, credentials: 'include' })]);
      if (!summary.ok || !history.ok) throw new Error('Dashboard data could not be loaded');
      const [summaryBody, historyBody] = await Promise.all([summary.json(), history.json()]);
      setOverview(summaryBody); setRuns(historyBody.items ?? []);
    } catch (error) { setLoadingError(error instanceof Error ? error.message : 'Dashboard data could not be loaded'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  async function collect(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch(`${API}/collection/run`, { method: 'POST', credentials: 'include', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ queries: query.split('\n').map((q) => q.trim()).filter(Boolean) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Collection could not be queued'); setMessage(`Collection queued · ${data.runId}`);
      for (let i = 0; i < 30; i++) { await new Promise((resolve) => setTimeout(resolve, 2000)); const state = await fetch(`${API}/collection/jobs/${data.jobId}`, { headers, credentials: 'include' }); if (!state.ok) break; const job = await state.json(); if (job.status === 'completed' || job.status === 'failed') { setMessage(job.status === 'completed' ? 'Collection completed.' : `Collection failed: ${job.failedReason ?? 'provider error'}`); await load(); break; } }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Collection request failed'); } finally { setBusy(false); }
  }
  const cards: Array<[string, string, string]> = [['Unique signals', overview ? overview.signals.toLocaleString() : '—', 'Persisted source results'], ['New this week', overview ? String(overview.newSignalsThisWeek) : '—', 'First seen in the last 7 days'], ['Question groups', overview ? String(overview.questionGroups) : '—', 'AI extracted question groups'], ['Open content drafts', overview ? String(overview.openContentDrafts) : '—', 'Draft and review status']];
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a className="active" href="/">Overview</a><a href="/analytics">Analytics</a><a href="/reports">Reports</a><a href="/settings">Settings</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/jobs">Collection jobs</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a><a href="/catalog">Catalog</a><a href="#collection">Collection</a><a href="#runs">Collection runs</a><a href="/users">User Management</a><a href="/audit">Audit log</a></nav><small>Indexed results do not represent complete platform discussions.</small></aside><section className="main"><header><div><p className="eyebrow">GEO / AEO MONITOR</p><h1>Overview</h1></div><div className="profile"><span>{user?.name} · {user?.role}</span><button className="quiet" onClick={() => void logout()}>Sign out</button></div></header>{loadingError && <p role="alert">{loadingError}<button onClick={() => void load()}>Retry</button></p>}{!overview && !loadingError && <p role="status">Loading dashboard…</p>}<div className="cards">{cards.map(([label, value, detail]) => <article key={label}><label>{label}</label><strong>{value}</strong><small>{detail}</small></article>)}</div><div className="panels"><article id="collection"><h2>Collect indexed search results</h2><p>Serper uses Google indexed search. Provide one query per line; source URLs are retained.</p><form className="collect-form" onSubmit={collect}><textarea aria-label="Search queries" value={query} onChange={(event) => setQuery(event.target.value)} rows={3} maxLength={4000} /><button disabled={busy || !query.trim()}>{busy ? 'Collecting…' : 'Run collection'}</button></form>{message && <p className="result-message" role="status">{message}</p>}</article><article id="runs"><h2>Recent collection runs</h2>{runs.length ? <div className="run-list">{runs.map((run) => <div className="run-row" key={run.runId}><div><b>{run.status}</b><small>{new Date(run.startedAt).toLocaleString()}</small></div><span>{run.newRecords} new · {run.duplicateRecords} repeated</span></div>)}</div> : !loadingError && overview && <div className="empty">No collection runs yet.</div>}</article></div><footer>Signed in as {user?.email}</footer></section></main>;
}
export default function Home() { return <Protected><Dashboard /></Protected>; }
