'use client';
import { useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type Job = { jobId: string; name: string; status: string; progress: number | { percent?: number } | null; attemptsMade: number; failedReason?: string; timestamp: number };
function Jobs() {
  const { token } = useAuth();
  const [state, setState] = useState('active');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Job[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!token) return;
    setError(''); setLoading(true);
    try {
      const response = await fetch(`${API}/jobs?page=${page}&limit=25&state=${encodeURIComponent(state)}`, { headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? 'Jobs could not be loaded');
      setItems(body.items ?? []);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Jobs could not be loaded'); }
    finally { setLoading(false); }
  }, [token, state, page]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const timer = window.setInterval(() => void load(), 5000); return () => window.clearInterval(timer); }, [load]);
  async function action(id: string, operation: 'retry' | 'cancel' | 'resume') {
    setBusy(id); setError('');
    try {
      const response = await fetch(`${API}/jobs/${encodeURIComponent(id)}/${operation}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? `Could not ${operation} job`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : `Could not ${operation} job`); }
    finally { setBusy(''); }
  }
  const progress = (value: Job['progress']) => typeof value === 'number' ? value : value?.percent ?? 0;
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/analytics">Analytics</a><a href="/reports">Reports</a><a href="/settings">Settings</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/jobs">Collection jobs</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a><a href="/catalog">Catalog</a><a href="/users">Users</a></nav></aside><section className="main"><header><div><p className="eyebrow">PIPELINE OPERATIONS</p><h1>Collection jobs</h1></div><button onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button></header><label>Job state <select value={state} onChange={(event) => { setState(event.target.value); setPage(1); }}>{['active', 'waiting', 'completed', 'failed', 'delayed', 'paused'].map((value) => <option key={value}>{value}</option>)}</select></label>{error && <p role="alert">{error}</p>}{loading && <p role="status">Loading jobs…</p>}{items.length ? <div className="run-list">{items.map((job) => <article key={job.jobId}><h2>{job.name} · {job.status}</h2><p>Job {job.jobId} · attempt {job.attemptsMade} · progress {progress(job.progress)}%</p>{job.failedReason && <p role="alert">{job.failedReason}</p>}<div className="actions">{job.status === 'failed' && <button disabled={busy === job.jobId} onClick={() => void action(job.jobId, 'retry')}>Retry</button>}{job.status === 'active' && <button disabled={busy === job.jobId} onClick={() => void action(job.jobId, 'cancel')}>Cancel</button>}{['failed', 'completed'].includes(job.status) && <button disabled={busy === job.jobId} onClick={() => void action(job.jobId, 'resume')}>Resume</button>}</div></article>)}</div> : !error && !loading && <div className="empty">No jobs in this state.</div>}<div className="actions"><button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page}</span><button disabled={items.length < 25} onClick={() => setPage((value) => value + 1)}>Next</button></div></section></main>;
}
export default function Page() { return <Protected><Jobs /></Protected>; }
