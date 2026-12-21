'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Protected, useAuth } from './auth';
import { apiRequest, brandMentioned, EmptyState, ErrorState, formatDate, LoadingState, PageShell, Panel, SourceLink, StatCards, StatusBadge } from './components/ui';

type Overview = { signals?: number; newSignalsThisWeek?: number; questionGroups?: number; openContentDrafts?: number };
type Group = { groupId: string; canonicalQuestion: string; mentions: number; priorityScore?: number; latestDate?: string; exampleUrls?: string[] };
type Run = { runId: string; status: string; benchmarkSetVersion?: string; startedAt?: string; runDate?: string; newRecords?: number; duplicateRecords?: number; totalQuestions?: number };
type Result = { runId: string; modelProvider: string; model: string; valid: boolean; brandsMentioned?: string[] };
type Draft = { _id: string; status: string };
type Opportunity = { groupId: string };

const COMPETITORS = ['Mamaearth', 'WOW Skin Science', 'Minimalist', 'Plum', 'The Derma Co'];

function Dashboard() {
  const { token, user, logout } = useAuth();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [questionGroupCount, setQuestionGroupCount] = useState<number | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftCount, setDraftCount] = useState<number | null>(null);
  const [collectionRuns, setCollectionRuns] = useState<Run[]>([]);
  const [visibilityRuns, setVisibilityRuns] = useState<Run[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [search, setSearch] = useState('hair fall shampoo India');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [overviewResult, collectionResult, visibilityResult, resultResult, groupsResult, opportunityResult, draftsResult] = await Promise.allSettled([
        apiRequest<Overview>('/analytics/overview', token),
        apiRequest<{ items?: Run[] }>('/collection/runs?limit=5', token),
        apiRequest<Run[]>('/visibility/runs', token),
        apiRequest<Result[]>('/visibility/results', token),
        apiRequest<{ items?: Group[]; total?: number }>('/questions?limit=30', token),
        apiRequest<Opportunity[]>('/content/opportunities', token),
        apiRequest<Draft[]>('/content/drafts', token),
      ]);
      if (overviewResult.status === 'rejected') throw overviewResult.reason;
      setOverview(overviewResult.value);
      const unavailable: string[] = [];
      if (collectionResult.status === 'fulfilled') setCollectionRuns(collectionResult.value.items ?? []);
      else { setCollectionRuns([]); unavailable.push('collection history'); }
      if (visibilityResult.status === 'fulfilled') setVisibilityRuns(visibilityResult.value);
      else { setVisibilityRuns([]); unavailable.push('visibility runs'); }
      if (resultResult.status === 'fulfilled') setResults(resultResult.value);
      else { setResults([]); unavailable.push('visibility results'); }
      if (groupsResult.status === 'fulfilled') {
        setGroups(groupsResult.value.items ?? []);
        setQuestionGroupCount(groupsResult.value.total ?? groupsResult.value.items?.length ?? 0);
      } else { setGroups([]); setQuestionGroupCount(null); unavailable.push('question groups'); }
      if (opportunityResult.status === 'fulfilled') setOpportunities(opportunityResult.value);
      else { setOpportunities([]); unavailable.push('opportunities'); }
      if (draftsResult.status === 'fulfilled') {
        setDrafts(draftsResult.value);
        setDraftCount(draftsResult.value.length);
      } else { setDrafts([]); setDraftCount(null); unavailable.push('drafts'); }
      if (unavailable.length) setError(`Overview counts loaded; some detail panels are unavailable: ${unavailable.join(', ')}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Dashboard data could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const latestRun = visibilityRuns.find((run) => run.status === 'COMPLETED' || run.status === 'PARTIAL') ?? visibilityRuns[0];
  const latestRunResults = latestRun ? results.filter((result) => result.runId === latestRun.runId) : [];
  const latestAnswers = latestRunResults.filter((result) => result.valid);
  const pilgrimShare = latestAnswers.length
    ? latestAnswers.filter((answer) => brandMentioned(answer.brandsMentioned, 'Pilgrim')).length / latestAnswers.length * 100
    : 0;
  const voice = useMemo(() => COMPETITORS.map((brand) => ({
    brand,
    mentions: latestAnswers.filter((answer) => brandMentioned(answer.brandsMentioned, brand)).length,
    share: latestAnswers.length ? latestAnswers.filter((answer) => brandMentioned(answer.brandsMentioned, brand)).length / latestAnswers.length * 100 : 0,
  })), [latestAnswers]);
  const chartData = [{ brand: 'Pilgrim', share: pilgrimShare }, ...voice.map(({ brand, share }) => ({ brand, share }))];
  const filteredGroups = groups.filter((group) => group.canonicalQuestion.toLowerCase().includes(search.trim().toLowerCase()));
  const latestCollection = collectionRuns[0];

  async function runCollection() {
    if (!token || !search.trim()) return;
    setBusy(true);
    setError('');
    setMessage('Submitting source collection…');
    try {
      const query = search.trim().startsWith('site:') ? search.trim() : `site:reddit.com ${search.trim()}`;
      const job = await apiRequest<{ jobId?: string | null; runId: string; status: string }>('/collection/run', token, {
        method: 'POST',
        body: { queries: [query], sources: ['serper', 'serpapi'] },
      });
      if (!job.jobId || job.status === 'unavailable') {
        setMessage('Collection was not queued because Redis is unavailable. Try again when Redis reconnects.');
        return;
      }
      setMessage(`Collection queued · ${job.runId}`);
      for (let attempt = 0; attempt < 45; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const state = await apiRequest<{ status: string; failedReason?: string }>(`/collection/jobs/${encodeURIComponent(job.jobId)}`, token);
        if (state.status === 'completed') {
          setMessage('Collection completed.');
          await load();
          return;
        }
        if (state.status === 'failed') throw new Error(state.failedReason ?? 'Collection failed');
      }
      setMessage('Collection is still running. Refresh to see the latest status.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Collection could not be started');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setError('');
    try {
      await logout();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Logout failed; your session is still active');
    }
  }

  return <PageShell
    title="Dashboard"
    subtitle="A current view of public hair-care signals and Pilgrim’s AI answer visibility."
    eyebrow="GEO / AEO MONITOR"
    searchValue={search}
    searchPlaceholder="Search groups or enter a collection query"
    onSearchChange={setSearch}
    actionLabel="Run collection"
    actionBusy={busy}
    actionDisabled={!search.trim()}
    onAction={() => void runCollection()}
  >
    <div className="dashboard-user-row">
      <span>{user?.name} · {user?.role?.replaceAll('_', ' ')}</span>
      <button className="quiet" onClick={() => void signOut()}>Sign out</button>
    </div>
    {message && <p className="status-message" role="status">{message}</p>}
    {error && <ErrorState message={error} onRetry={() => void load()} />}
    <StatCards stats={[
      { label: 'Signals', value: overview?.signals ?? '—', detail: 'Completed unique source discussions' },
      { label: 'Question groups', value: questionGroupCount ?? overview?.questionGroups ?? '—', detail: 'Validated, distinct hair-care questions' },
      { label: 'Opportunities', value: loading ? '—' : opportunities.length, detail: 'Source-backed content ideas' },
      { label: 'Drafts', value: loading ? '—' : draftCount ?? overview?.openContentDrafts ?? 0, detail: 'Saved content drafts' },
    ]} />
    <div className="page-grid dashboard-grid">
      <Panel title="Share of voice" detail={latestRun ? `Latest run · ${formatDate(latestRun.runDate, true)}` : 'No completed visibility run yet.'}>
        {loading && !visibilityRuns.length ? <LoadingState label="Loading benchmark results…" /> : latestRunResults.length
          ? <div className="pilgrim-voice">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="brand" tick={{ fill: 'var(--muted)', fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={48} />
                  <YAxis unit="%" domain={[0, 100]} tick={{ fill: 'var(--muted)', fontSize: 10 }} />
                  <Tooltip formatter={(value) => [`${Number(value).toFixed(1)}%`, 'Valid answers mentioning brand']} />
                  <Bar dataKey="share" name="Share of voice" radius={[4, 4, 0, 0]}>
                    {chartData.map((entry, index) => <Cell key={entry.brand} fill={index === 0 ? 'var(--chart-a)' : 'var(--chart-b)'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="pilgrim-competitors">{voice.map((entry) => <div className="pilgrim-competitor" key={entry.brand}><span>{entry.brand}</span><strong>{entry.mentions}</strong><small>{entry.share.toFixed(1)}%</small></div>)}</div>
            {!latestAnswers.length && <p className="provider-note">Latest run has no valid answers yet; chart values are zero, not estimated.</p>}
          </div>
          : <EmptyState title="No valid answers to chart" detail="Run a visibility benchmark to populate brand mentions." />}
      </Panel>
      <Panel title="Latest run status" detail="Most recent visibility benchmark and source collection.">
        {loading && !visibilityRuns.length && !collectionRuns.length ? <LoadingState /> : <>
          <div className="run-status-list">
            <div className="run-status-row"><div><strong>Visibility benchmark</strong><small>{latestRun ? formatDate(latestRun.runDate, true) : 'No run recorded'}</small></div><StatusBadge value={latestRun?.status ?? 'No run'} /></div>
            <div className="run-status-row"><div><strong>Signal collection</strong><small>{latestCollection ? formatDate(latestCollection.startedAt, true) : 'No run recorded'}</small></div><StatusBadge value={latestCollection?.status ?? 'No run'} /></div>
          </div>
          {latestCollection && <p className="run-count-note">{latestCollection.newRecords ?? 0} new signals · {latestCollection.duplicateRecords ?? 0} duplicates</p>}
        </>}
      </Panel>
    </div>
    <Panel title="Top question groups" detail="Search-filtered groups ranked using current source evidence.">
      {loading && !groups.length ? <LoadingState label="Loading question groups…" /> : filteredGroups.length
        ? <div className="table-wrap"><table><thead><tr><th>Question</th><th>Mentions</th><th>Priority</th><th>Latest</th><th>Source</th></tr></thead><tbody>
          {filteredGroups.slice(0, 8).map((group) => <tr key={group.groupId}>
            <td className="truncate" title={group.canonicalQuestion}>{group.canonicalQuestion}</td><td>{group.mentions}</td><td>{Number(group.priorityScore ?? 0).toFixed(1)}</td><td>{formatDate(group.latestDate)}</td><td><SourceLink url={group.exampleUrls?.[0]} label="Open source discussion" /></td>
          </tr>)}
        </tbody></table></div>
        : <EmptyState title="No matching question groups" detail="Collect and analyze public discussions to see real questions here." />}
    </Panel>
  </PageShell>;
}

export default function Home() { return <Protected><Dashboard /></Protected>; }
