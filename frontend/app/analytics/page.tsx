'use client';
import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type Source = { _id: string; count: number; provider?: string; latest?: string };
type Answer = { brandsMentioned: string[]; model: string; modelProvider: string; createdAt: string };
type Trend = { keyword: string; term: string; points: Array<{ date: string; interest: number }>; change: number; percentChange: number | null };
function Analytics() {
  const { token } = useAuth();
  const [sources, setSources] = useState<Source[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [trends, setTrends] = useState<Trend[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError('');
    try {
      const headers = { authorization: `Bearer ${token}` };
      const [sourceResponse, answerResponse, trendResponse] = await Promise.all([
        fetch(`${API}/analytics/sources`, { headers, credentials: 'include' }),
        fetch(`${API}/analytics/visibility`, { headers, credentials: 'include' }),
        fetch(`${API}/analytics/trends`, { headers, credentials: 'include' }),
      ]);
      const [sourceBody, answerBody, trendBody] = await Promise.all([sourceResponse.json(), answerResponse.json(), trendResponse.json()]);
      if (!sourceResponse.ok || !answerResponse.ok || !trendResponse.ok) throw new Error('Analytics could not be loaded');
      setSources(sourceBody); setAnswers(answerBody); setTrends(trendBody);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Analytics could not be loaded'); }
    finally { setBusy(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  const counts = new Map<string, number>();
  for (const answer of answers) for (const brand of new Set(answer.brandsMentioned ?? [])) counts.set(brand, (counts.get(brand) ?? 0) + 1);
  const voice = [...counts].map(([brand, answersMentioning]) => ({ brand, answersMentioning })).sort((a, b) => b.answersMentioning - a.answersMentioning);
  const providers = [...new Set(answers.map((answer) => answer.modelProvider))].sort();
  const filteredAnswers = answers.filter((answer) => (provider === 'all' || answer.modelProvider === provider)
    && (!from || answer.createdAt.slice(0, 10) >= from)
    && (!to || answer.createdAt.slice(0, 10) <= to));
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/analytics">Analytics</a><a href="/reports">Reports</a><a href="/settings">Settings</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/jobs">Collection jobs</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a><a href="/catalog">Catalog</a><a href="/users">Users</a><a href="/audit">Audit log</a></nav></aside><section className="main"><header><div><p className="eyebrow">MEASUREMENT</p><h1>Analytics</h1></div><button onClick={() => void load()} disabled={busy}>{busy ? 'Loading…' : 'Refresh'}</button></header>{error && <p role="alert">{error}</p>}{busy && !sources.length && !answers.length && !trends.length && <p role="status">Loading analytics…</p>}<div className="panels"><article><h2>Collected signals by source</h2>{sources.length ? <div style={{ width: '100%', height: 320 }}><ResponsiveContainer><BarChart data={sources}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="_id" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="var(--chart-a)" /></BarChart></ResponsiveContainer></div> : !error && !busy && <div className="empty">No collected source data yet.</div>}</article><article><h2>Brand mentions in stored AI answers</h2><p>Counts use valid stored benchmark answers. Results represent the configured provider/model only.</p>{voice.length ? <div style={{ width: '100%', height: 320 }}><ResponsiveContainer><BarChart data={voice}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="brand" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="answersMentioning" fill="var(--chart-b)" /></BarChart></ResponsiveContainer></div> : !error && !busy && <div className="empty">No valid benchmark answers yet.</div>}</article><article><h2>Google Trends growth</h2><p>Change in stored search-interest index; this is not search volume or discussion growth.</p>{trends.length ? <div style={{ width: '100%', height: 320 }}><ResponsiveContainer><BarChart data={trends.slice(0, 20)}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="term" /><YAxis /><Tooltip /><Bar dataKey="change" fill="var(--chart-c)" /></BarChart></ResponsiveContainer></div> : !error && !busy && <div className="empty">No persisted Trends time series yet.</div>}</article></div><h2>Recent measured answers</h2><div className="actions"><label>Provider <select value={provider} onChange={(event) => setProvider(event.target.value)}><option value="all">All providers</option>{providers.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><label>From <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>To <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label></div>{filteredAnswers.length ? <div className="run-list">{filteredAnswers.slice(0, 100).map((item, index) => <article key={`${item.modelProvider}:${item.model}:${item.createdAt}:${index}`}><b>{item.modelProvider}:{item.model}</b><p>{(item.brandsMentioned ?? []).join(', ') || 'No tracked brand mentioned'}</p><small>{new Date(item.createdAt).toLocaleString()}</small></article>)}</div> : !error && !busy && <div className="empty">No benchmark answers match these filters.</div>}</section></main>;
}
export default function Page() { return <Protected><Analytics /></Protected>; }
