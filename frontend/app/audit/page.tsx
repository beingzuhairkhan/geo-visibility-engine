'use client';

import { useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

type AuditEntry = { _id: string; actorId?: string; action: string; targetId?: string; metadata?: Record<string, unknown>; createdAt: string };
type AuditPage = { items: AuditEntry[]; total: number; page: number; limit: number };

function AuditViewer() {
  const { token } = useAuth();
  const [result, setResult] = useState<AuditPage | null>(null);
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError('');
    try {
      const query = new URLSearchParams({ page: String(page), limit: '25' });
      if (action.trim()) query.set('action', action.trim());
      const response = await fetch(`${API}/audit-logs?${query}`, { headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      if (!response.ok) throw new Error(response.status === 403 ? 'Your role cannot view audit logs.' : 'Could not load audit logs.');
      setResult(await response.json());
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load audit logs.'); }
    finally { setBusy(false); }
  }, [token, page, action]);
  useEffect(() => { void load(); }, [load]);
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a><a href="/users">User Management</a><a className="active" href="/audit">Audit log</a></nav></aside><section className="main"><header><div><p className="eyebrow">SECURITY</p><h1>Audit log</h1></div><button onClick={() => void load()} disabled={busy}>{busy ? 'Loading…' : 'Refresh'}</button></header><form onSubmit={(event) => { event.preventDefault(); setPage(1); void load(); }}><label>Filter by action <input value={action} onChange={(event) => setAction(event.target.value)} placeholder="auth.password_changed" /></label><button type="submit">Filter</button></form>{error && <p role="alert" className="form-error">{error}</p>}{!busy && !error && result?.items.length === 0 && <p>No audit events match this filter.</p>}<div aria-live="polite">{result?.items.map((item) => <article key={item._id}><strong>{item.action}</strong><p>Actor: {item.actorId ?? 'system'}{item.targetId ? ` · Target: ${item.targetId}` : ''}</p><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>{item.metadata && Object.keys(item.metadata).length > 0 && <pre>{JSON.stringify(item.metadata, null, 2)}</pre>}</article>)}</div>{result && <footer><span>{result.total} events</span><button disabled={page <= 1 || busy} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {result.page}</span><button disabled={page * result.limit >= result.total || busy} onClick={() => setPage((value) => value + 1)}>Next</button></footer>}</section></main>;
}

export default function Page() { return <Protected><AuditViewer /></Protected>; }
