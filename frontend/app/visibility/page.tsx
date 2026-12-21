'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiRequest, brandMentioned, EmptyState, ErrorState, formatDate, LoadingState, PageShell, Panel, SourceLink, StatCards, StatusBadge } from '../components/ui';
import { Protected, useAuth } from '../auth';

type Run = { runId: string; runDate: string; status: string; modelProvider?: string; model?: string; totalQuestions?: number };
type Result = {
  runId: string;
  question: string;
  model: string;
  modelProvider: string;
  valid: boolean;
  brandsMentioned?: string[];
  citations?: string[];
};
type VoiceRow = { model: string; provider: string; brand: string; mentions: number; total: number; share: number };
const BRANDS = ['Pilgrim', 'Mamaearth', 'WOW Skin Science', 'Minimalist', 'Plum', 'The Derma Co'];
const COMPETITORS = BRANDS.slice(1);

function Visibility() {
  const { token } = useAuth();
  const [runs, setRuns] = useState<Run[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [runData, resultData] = await Promise.all([
        apiRequest<Run[]>('/visibility/runs', token),
        apiRequest<Result[]>('/visibility/results', token),
      ]);
      setRuns(runData);
      setResults(resultData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Share-of-voice data could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  const latestRun = runs.find((run) => run.status === 'COMPLETED' || run.status === 'PARTIAL') ?? runs[0];
  const latestResults = useMemo(() => latestRun ? results.filter((result) => result.runId === latestRun.runId) : [], [latestRun, results]);
  const validResults = latestResults.filter((result) => result.valid);
  const pilgrimMentions = validResults.filter((answer) => brandMentioned(answer.brandsMentioned, 'Pilgrim')).length;
  const pilgrimShare = validResults.length ? pilgrimMentions / validResults.length * 100 : 0;
  const losingResults = validResults.filter((answer) => !brandMentioned(answer.brandsMentioned, 'Pilgrim')
    && COMPETITORS.some((brand) => brandMentioned(answer.brandsMentioned, brand)));
  const models = new Map<string, { provider: string; model: string; answers: Result[] }>();
  for (const result of latestResults) {
    const key = `${result.modelProvider}:${result.model}`;
    const current = models.get(key) ?? { provider: result.modelProvider, model: result.model, answers: [] };
    current.answers.push(result);
    models.set(key, current);
  }
  const tableRows: VoiceRow[] = [...models.values()].flatMap((entry) => {
    const answers = entry.answers.filter((answer) => answer.valid);
    return BRANDS.map((brand) => {
      const mentions = answers.filter((answer) => brandMentioned(answer.brandsMentioned, brand)).length;
      return {
        model: entry.model,
        provider: entry.provider,
        brand,
        mentions,
        total: answers.length,
        share: answers.length ? mentions / answers.length * 100 : 0,
      };
    });
  });
  const filteredRows = tableRows.filter((row) => `${row.provider} ${row.model} ${row.brand}`.toLowerCase().includes(search.trim().toLowerCase()));
  const chartData = BRANDS.map((brand) => {
    const answersForProvider = (provider: string) => validResults.filter((answer) => answer.modelProvider === provider);
    const groq = answersForProvider('groq');
    const sarvam = answersForProvider('sarvam');
    return {
      brand,
      Groq: groq.length ? groq.filter((answer) => brandMentioned(answer.brandsMentioned, brand)).length / groq.length * 100 : 0,
      Sarvam: sarvam.length ? sarvam.filter((answer) => brandMentioned(answer.brandsMentioned, brand)).length / sarvam.length * 100 : 0,
    };
  });
  const providersPresent = new Set(validResults.map((result) => result.modelProvider.toLowerCase()));
  const citations = [...new Set(validResults.flatMap((result) => result.citations ?? []))].slice(0, 8);

  async function runBenchmark() {
    if (!token) return;
    setBusy(true);
    setError('');
    setMessage('Submitting Groq + Sarvam benchmark…');
    try {
      const submission = await apiRequest<{ jobId: string }>('/visibility/run', token, { method: 'POST' });
      for (let attempt = 0; attempt < 90; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const job = await apiRequest<{ status: string; failedReason?: string; result?: { status?: string; validByProvider?: { groq?: number; sarvam?: number } } }>(`/visibility/jobs/${encodeURIComponent(submission.jobId)}`, token);
        if (job.status === 'failed') throw new Error(job.failedReason ?? 'Benchmark failed');
        if (job.status === 'completed') {
          setMessage(`${job.result?.status ?? 'Completed'} · Groq ${job.result?.validByProvider?.groq ?? 0} valid · Sarvam ${job.result?.validByProvider?.sarvam ?? 0} valid`);
          await load();
          return;
        }
        setMessage(`Benchmark ${job.status}…`);
      }
      setMessage('Benchmark is still running. Refresh to see the latest run.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Benchmark could not be started');
    } finally {
      setBusy(false);
    }
  }

  return <PageShell
    title="Share of Voice"
    subtitle="Brand mentions across the fixed buyer-question set, split by measured model."
    eyebrow="AI VISIBILITY"
    searchValue={search}
    searchPlaceholder="Filter model or brand"
    onSearchChange={setSearch}
    actionLabel="Run benchmark"
    actionBusy={busy}
    onAction={() => void runBenchmark()}
  >
    <p className="pilgrim-summary">Pilgrim mentioned in {pilgrimMentions} out of {validResults.length} valid answers, Share = {pilgrimShare.toFixed(1)}%.</p>
    <div className="pilgrim-focus"><div><small>PRIMARY BRAND</small><strong>Pilgrim</strong><span>Measured across the latest valid answers</span></div><b>{pilgrimShare.toFixed(1)}%</b></div>
    {message && <p className="status-message" role="status">{message}</p>}
    {error && <ErrorState message={error} onRetry={() => void load()} />}
    <StatCards stats={[
      { label: 'Latest run', value: latestRun ? formatDate(latestRun.runDate) : '—', detail: latestRun?.status ?? 'No run recorded' },
      { label: 'Valid answers', value: loading ? '—' : validResults.length, detail: `Of ${latestRun?.totalQuestions ?? 0} benchmark answers` },
      { label: 'Models measured', value: loading ? '—' : providersPresent.size, detail: [...providersPresent].join(', ') || 'No valid model data' },
      { label: 'Brands tracked', value: BRANDS.length, detail: 'Pilgrim + five competitors' },
    ]} />
    <div className="page-grid">
      <Panel title="Mention share by brand" detail={latestRun ? `Latest run · ${formatDate(latestRun.runDate, true)}` : 'Run a benchmark to measure visibility.'}>
        {loading && !latestRun ? <LoadingState label="Loading visibility…" />
          : latestResults.length ? <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="brand" tick={{ fill: 'var(--muted)', fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={48} />
                <YAxis unit="%" domain={[0, 100]} tick={{ fill: 'var(--muted)', fontSize: 10 }} />
                <Tooltip formatter={(value) => [`${Number(value).toFixed(1)}%`, 'Answer share']} />
                <Legend />
                <Bar dataKey="Groq" fill="var(--chart-a)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Sarvam" fill="var(--chart-b)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          : <EmptyState title="No valid model answers yet" detail="A missing provider key or failed run will be shown in benchmark results." />}
      </Panel>
      <Panel title="Cited sources" detail="URLs returned by the models in the latest run.">
        {loading && !latestRun ? <LoadingState /> : citations.length
          ? <div className="citation-list">{citations.map((url) => <div className="citation-row" key={url}><SourceLink url={url} label="Open cited source" /><span title={url}>{url}</span></div>)}
          </div> : <EmptyState title="No cited URLs" detail="Citations appear here when the measured answers include source links." />}
      </Panel>
    </div>
    <Panel title="Why Pilgrim is losing?" detail="Questions where a competitor appeared in a valid answer and Pilgrim did not.">
      {loading && !latestRun ? <LoadingState label="Checking competitor mentions…" />
        : losingResults.length ? <div className="pilgrim-loss-list">{losingResults.map((answer) => {
          const namedCompetitors = COMPETITORS.filter((brand) => brandMentioned(answer.brandsMentioned, brand));
          return <article className="pilgrim-loss-item" key={`${answer.modelProvider}:${answer.model}:${answer.question}`}>
            <strong>{answer.question}</strong>
            <span>{answer.modelProvider}:{answer.model} · Competitors: {namedCompetitors.join(', ')}</span>
            <div className="source-list">{(answer.citations ?? []).map((url) => <SourceLink key={url} url={url} label="Open cited source" />)}</div>
          </article>;
        })}</div>
          : <EmptyState title="No competitor-only answers" detail="No valid latest-run answers mention a tracked competitor without also mentioning Pilgrim." />}
    </Panel>
    <Panel title="Model and brand results" detail="Each model-brand pair appears once for the latest run. Share uses valid answers for that model.">
      {loading && !latestResults.length ? <LoadingState label="Loading model results…" />
        : filteredRows.length ? <div className="table-wrap"><table><thead><tr>
          <th>Model</th><th>Brand</th><th>Answers mentioning</th><th>Valid answers</th><th>Share</th>
        </tr>        </thead><tbody>{filteredRows.map((row) => <tr className={row.brand === 'Pilgrim' ? 'pilgrim-row' : undefined} key={`${row.provider}:${row.model}:${row.brand}`}>
          <td>{row.provider}:{row.model}</td><td>{row.brand}</td><td>{row.mentions}</td><td>{row.total}</td><td>{row.share.toFixed(1)}%</td>
        </tr>)}</tbody></table></div>
          : <EmptyState title="No model rows match" detail={latestResults.length ? 'Try a different search.' : 'No benchmark results are available for the latest run.'} />}
      {latestRun && (!providersPresent.has('groq') || !providersPresent.has('sarvam')) && <p className="provider-note" role="status">Both model rows require configured provider credentials. Available in this run: {[...providersPresent].join(', ') || 'none'}.</p>}
      {latestRun && <div className="run-inline"><StatusBadge value={latestRun.status} /><span>{formatDate(latestRun.runDate, true)} · {latestRun.totalQuestions ?? 0} questions</span></div>}
    </Panel>
  </PageShell>;
}

export default function Page() { return <Protected><Visibility /></Protected>; }
