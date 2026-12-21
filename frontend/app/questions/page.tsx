'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, EmptyState, ErrorState, formatDate, LoadingState, PageShell, Panel, SourceLink, StatCards } from '../components/ui';
import { Protected, useAuth } from '../auth';

type QuestionGroup = {
  groupId: string;
  canonicalQuestion: string;
  mentions: number;
  priorityScore?: number;
  latestDate?: string;
  exampleUrls?: string[];
  sourcePlatforms?: string[];
};

function Questions() {
  const { token } = useAuth();
  const [items, setItems] = useState<QuestionGroup[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ items?: QuestionGroup[] }>('/questions?limit=30', token);
      setItems(data.items ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Question groups could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => items.filter((item) => item.canonicalQuestion.toLowerCase().includes(search.trim().toLowerCase())), [items, search]);
  const mentions = items.reduce((sum, item) => sum + (item.mentions ?? 0), 0);
  const topPriority = items.reduce((max, item) => Math.max(max, item.priorityScore ?? 0), 0);
  const latest = items.reduce<string | undefined>((value, item) => !value || (item.latestDate && item.latestDate > value) ? item.latestDate : value, undefined);

  return <PageShell
    title="Questions & Groups"
    subtitle="Distinct, source-backed hair-care questions ranked by mentions and recency."
    eyebrow="QUESTION INTELLIGENCE"
    searchValue={search}
    searchPlaceholder="Search question groups"
    onSearchChange={setSearch}
    actionLabel="Refresh"
    actionBusy={loading}
    onAction={() => void load()}
  >
    <StatCards stats={[
      { label: 'Groups', value: loading ? '—' : items.length, detail: 'Up to 30 ranked groups' },
      { label: 'Mentions', value: loading ? '—' : mentions, detail: 'Unique source signals' },
      { label: 'Top priority', value: loading ? '—' : topPriority.toFixed(1), detail: 'Frequency + recency score' },
      { label: 'Latest signal', value: loading ? '—' : formatDate(latest), detail: 'Most recent group activity' },
    ]} />
    {error && <ErrorState message={error} onRetry={() => void load()} />}
    <Panel title="Question groups" detail={`${filtered.length} of ${items.length} groups in the current result set`}>
      {loading && !items.length ? <LoadingState label="Loading question groups…" />
        : filtered.length ? <div className="table-wrap"><table><thead><tr>
          <th>Question</th><th>Mentions</th><th>Priority</th><th>Latest date</th><th>Source</th>
        </tr></thead><tbody>{filtered.map((item) => <tr key={item.groupId}>
          <td className="truncate" title={item.canonicalQuestion}>{item.canonicalQuestion}</td>
          <td>{item.mentions}</td>
          <td>{Number(item.priorityScore ?? 0).toFixed(1)}</td>
          <td>{formatDate(item.latestDate)}</td>
          <td><div className="source-list">{(item.exampleUrls ?? []).slice(0, 3).map((url) => <SourceLink key={url} url={url} label="Open source discussion" />)}</div></td>
        </tr>)}</tbody></table></div>
          : <EmptyState title="No question groups found" detail="Collect and analyze public discussions to create validated groups." />}
    </Panel>
  </PageShell>;
}

export default function Page() { return <Protected><Questions /></Protected>; }
