'use client';
import { useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
function Sources() {
  const { token } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function load() {
    if (!token) return;
    setLoading(true); setError('');
    try {
      const response = await fetch(`${API}/sources`, { headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      if (!response.ok) throw new Error('Source status could not be loaded');
      setItems(await response.json());
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Source status could not be loaded'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [token]);
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/questions">Questions &amp; Signals</a><a className="active" href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a></nav></aside><section className="main"><header><div><p className="eyebrow">COLLECTION</p><h1>Source integrations</h1></div><button onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button></header><p>Configuration status only. A configured key does not mean an API request has succeeded.</p>{error && <p role="alert">{error}</p>}{loading ? <p role="status">Loading sources…</p> : items.length ? <div className="run-list">{items.map((source) => <article key={source.source}><h2>{source.source} · {source.provider}</h2><p>{source.capability}</p><small>Status: {source.status}</small></article>)}</div> : !error && <div className="empty">No source integrations are available.</div>}</section></main>;
}
export default function Page() { return <Protected><Sources /></Protected>; }
