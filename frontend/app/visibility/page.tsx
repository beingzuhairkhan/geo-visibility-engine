'use client';

import { useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

type JobState = { jobId: string; status: string; failedReason?: string; result?: { status?: string; validAnswers?: number } };

function Visibility() {
  const { token } = useAuth();
  const [runs, setRuns] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const headers = { authorization: `Bearer ${token}` };

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try {
    const [runResponse, resultResponse] = await Promise.all([
      fetch(`${API}/visibility/runs`, { headers, credentials: 'include' }),
      fetch(`${API}/visibility/results`, { headers, credentials: 'include' }),
    ]);
      if (!runResponse.ok || !resultResponse.ok) throw new Error('Visibility data could not be loaded');
      setRuns(await runResponse.json());
      setResults(await resultResponse.json());
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Visibility data could not be loaded'); }
    finally { setLoading(false); }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  async function run() {
    setBusy(true);
    setMessage('Submitting Groq benchmark…');
    try {
      const response = await fetch(`${API}/visibility/run`, { method: 'POST', headers, credentials: 'include' });
      const submission = await response.json();
      if (!response.ok) throw new Error(submission.message ?? 'Benchmark submission failed');

      let state: JobState | undefined;
      for (let attempt = 0; attempt < 90; attempt++) {
        const statusResponse = await fetch(`${API}/visibility/jobs/${encodeURIComponent(submission.jobId)}`, { headers, credentials: 'include' });
        const status = await statusResponse.json();
        if (!statusResponse.ok) throw new Error(status.message ?? 'Could not read benchmark status');
        state = status as JobState;
        if (state.status === 'completed' || state.status === 'failed') break;
        setMessage(`Benchmark ${state.status}…`);
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }

      if (!state || !['completed', 'failed'].includes(state.status)) throw new Error('Benchmark is still running. Check the run history shortly.');
      if (state.status === 'failed') throw new Error(state.failedReason ?? 'Benchmark failed');
      const result = state.result;
      setMessage(`${result?.status ?? 'Completed'}: ${result?.validAnswers ?? 0} valid Groq answers`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Benchmark failed');
    } finally {
      setBusy(false);
    }
  }

  return <main className="shell">
    <aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav>
      <a href="/">Overview</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a className="active" href="/visibility">AI Visibility</a><a href="/content">Content</a>
    </nav></aside>
    <section className="main">
      <header><div><p className="eyebrow">BENCHMARKS</p><h1>AI Visibility</h1></div><div className="actions"><button disabled={loading} onClick={() => void load()}>{loading ? 'Loading…' : 'Refresh'}</button><button disabled={busy} onClick={() => void run()}>{busy ? 'Running…' : 'Run Groq benchmark'}</button></div></header>
      {error && <p role="alert" className="form-error">{error}</p>}
      <p>Results come from the configured Groq model only. They do not represent ChatGPT, Gemini, Perplexity or Google AI Overviews.</p>
      <p>URL reachability is checked securely. This does not verify that a source supports the answer's claims.</p>
      {message && <p role="status">{message}</p>}
      <h2>Benchmark history</h2>
      {runs.length ? runs.map((item) => <article key={item.runId}><b>{item.status}</b> · {item.modelProvider}:{item.model} · {new Date(item.runDate).toLocaleString()} · {item.totalQuestions} questions</article>) : <div className="empty">No benchmark runs.</div>}
      <h2>Latest answers and citations</h2>
      {results.length ? results.slice(0, 50).map((item) => <article key={`${item.runId}-${item.questionId}`}>
        <h3>{item.question}</h3><p>{item.valid ? item.generatedAnswer : `Invalid answer: ${item.error ?? 'unavailable'}`}</p>
        <p>Brands: {(item.brandsMentioned ?? []).join(', ') || 'None detected'}</p>
        <p>Citation URL status: {item.citationStatus === 'VERIFIED' ? 'All URLs reachable' : 'Unverified'}</p>
        {(item.citations ?? []).map((url: string) => {
          const verification = item.citationVerifications?.find((entry: { url: string }) => entry.url === url);
          return <p key={url}><a href={url} target="_blank" rel="noreferrer">{url}</a> · {verification?.status ?? 'UNVERIFIED'}{verification?.httpStatus ? ` (${verification.httpStatus})` : ''}</p>;
        })}
      </article>) : <div className="empty">No answers yet.</div>}
    </section>
  </main>;
}

export default function Page() { return <Protected><Visibility /></Protected>; }
