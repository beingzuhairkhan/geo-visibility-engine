'use client';
import { useState } from 'react';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

function Reports() {
  const { token } = useAuth();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function generate() {
    setBusy('generate'); setMessage(''); setError('');
    try {
      const response = await fetch(`${API}/exports/generate`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      if (!response.ok) throw new Error('Reports could not be generated');
      const result = await response.json();
      setMessage(`Reports refreshed. ${result.content?.available ?? 0} content files available.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Reports could not be generated'); }
    finally { setBusy(''); }
  }

  async function download(path: 'questions' | 'share-of-voice') {
    setBusy(path); setMessage(''); setError('');
    try {
      const response = await fetch(`${API}/exports/${path}`, { headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
      if (!response.ok) throw new Error('Report download failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = path === 'questions' ? 'questions.csv' : 'share_of_voice.csv';
      anchor.click(); URL.revokeObjectURL(url);
      setMessage(`${anchor.download} downloaded.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Report download failed'); }
    finally { setBusy(''); }
  }

  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/analytics">Analytics</a><a className="active" href="/reports">Reports</a><a href="/settings">Settings</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a></nav></aside><section className="main"><header><div><p className="eyebrow">EXPORTS</p><h1>Reports</h1></div><button onClick={() => void generate()} disabled={Boolean(busy)}>{busy === 'generate' ? 'Generating…' : 'Refresh reports'}</button></header><p>Download current stored question and visibility results as CSV.</p>{error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}<div className="cards"><article><h2>Questions</h2><p>Prioritized question groups and source URLs.</p><button disabled={Boolean(busy)} onClick={() => void download('questions')}>{busy === 'questions' ? 'Preparing…' : 'Download questions CSV'}</button></article><article><h2>Share of voice</h2><p>Valid stored benchmark answers by provider and brand.</p><button disabled={Boolean(busy)} onClick={() => void download('share-of-voice')}>{busy === 'share-of-voice' ? 'Preparing…' : 'Download visibility CSV'}</button></article></div></section></main>;
}

export default function Page() { return <Protected><Reports /></Protected>; }
