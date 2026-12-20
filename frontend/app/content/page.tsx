'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
function Content() {
  const { token, user } = useAuth();
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [busy, setBusy] = useState('');
  const headers = { authorization: `Bearer ${token}` };
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try {
      const [a, b] = await Promise.all([
        fetch(`${API}/content/opportunities`, { headers, credentials: 'include' }),
        fetch(`${API}/content/drafts`, { headers, credentials: 'include' }),
      ]);
      if (!a.ok || !b.ok) throw new Error('Content data could not be loaded');
      setOpportunities(await a.json()); setDrafts(await b.json());
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Content data could not be loaded'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  async function generate(groupId: string, question: string) {
    setBusy(groupId); setMessage('Generating evidence-based draft…'); setError('');
    try {
      const response = await fetch(`${API}/content/generate`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ questionGroupId: groupId, title: question.slice(0, 180), format: 'article' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Generation failed');
      setMessage('Draft saved.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Generation failed'); }
    finally { setBusy(''); }
  }
  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setBusy(editing._id); setError('');
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`${API}/content/drafts/${editing._id}`, { method: 'PATCH', headers: { ...headers, 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ title: String(form.get('title')), contentMarkdown: String(form.get('contentMarkdown')), status: String(form.get('status')) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Draft update failed');
      setEditing(null); setMessage('Draft updated.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Draft update failed'); }
    finally { setBusy(''); }
  }
  async function approve(id: string) {
    setBusy(id); setError('');
    try {
      const response = await fetch(`${API}/content/drafts/${id}/approve`, { method: 'POST', headers, credentials: 'include' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Approval failed');
      setMessage('Draft approved.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Approval failed'); }
    finally { setBusy(''); }
  }
  const canEdit = user?.role === 'SUPER_ADMIN' || user?.role === 'OWNER' || user?.role === 'ADMIN' || user?.role === 'MEMBER';
  const canApprove = user?.role === 'SUPER_ADMIN' || user?.role === 'OWNER' || user?.role === 'ADMIN';
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a className="active" href="/content">Content</a></nav></aside><section className="main"><header><div><p className="eyebrow">EVIDENCE-LED EDITORIAL</p><h1>Content opportunities</h1></div><button onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button></header>{message && <p role="status">{message}</p>}{error && <p role="alert" className="form-error">{error}</p>}<h2>From collected question groups</h2>{loading && !opportunities.length ? <p role="status">Loading opportunities…</p> : opportunities.length ? opportunities.map((o) => <article key={o.groupId}><h3>{o.canonicalQuestion}</h3><p>{o.mentions} unique signals · {o.category} · sources {o.exampleUrls?.length ?? 0}</p><p>Verified product pages: {(o.relevantVerifiedProducts ?? []).map((product: any) => <a key={product.url} href={product.url} target="_blank" rel="noreferrer">{product.name} </a>)}</p>{canEdit && <button disabled={busy === o.groupId} onClick={() => void generate(o.groupId, o.canonicalQuestion)}>{busy === o.groupId ? 'Generating…' : 'Generate draft'}</button>}</article>) : !loading && !error && <div className="empty">No evidence-backed opportunities are available yet.</div>}<h2>Drafts</h2>{drafts.length ? drafts.map((d) => <article key={d._id}><h3>{d.title}</h3><p>{d.status} · {d.contentType}</p>{editing?._id === d._id ? <form className="editor-form" onSubmit={saveDraft}><label>Title<input name="title" defaultValue={d.title} maxLength={240} /></label><label>Markdown<textarea name="contentMarkdown" defaultValue={d.contentMarkdown} rows={14} maxLength={30000} /></label><label>Status<select name="status" defaultValue={d.status}>{['DRAFT','IN_REVIEW','APPROVED','REJECTED','PUBLISHED'].map((status) => <option key={status}>{status}</option>)}</select></label><div className="actions"><button disabled={busy === d._id}>{busy === d._id ? 'Saving…' : 'Save draft'}</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div></form> : <><pre>{d.contentMarkdown}</pre><p>Sources: {(d.supportingSourceUrls ?? []).map((url: string) => <a key={url} href={url} target="_blank" rel="noreferrer">source </a>)}</p>{canEdit && <div className="actions"><button onClick={() => setEditing(d)}>Edit</button><button onClick={() => void generate(d.questionGroupId, d.title)}>Regenerate</button></div>}{canApprove && d.status !== 'APPROVED' && d.status !== 'PUBLISHED' && <button disabled={busy === d._id} onClick={() => void approve(d._id)}>{busy === d._id ? 'Approving…' : 'Approve'}</button>}</>} </article>) : !loading && !error && <div className="empty">No drafts have been generated.</div>}</section></main>;
}
export default function Page() { return <Protected><Content /></Protected>; }
