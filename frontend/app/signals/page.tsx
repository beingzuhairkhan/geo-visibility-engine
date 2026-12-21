'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, EmptyState, ErrorState, formatDate, LoadingState, PageShell, Panel, SourceLink, StatCards, StatusBadge } from '../components/ui';
import { Protected, useAuth } from '../auth';

type Signal = {
  _id: string;
  provider?: string;
  providers?: string[];
  sourcePlatform?: string;
  sourceUrl?: string;
  title?: string;
  snippet?: string;
  keyword?: string;
  processingStatus?: string;
  lastSeenAt?: string;
  lastCollectedAt?: string;
  createdAt?: string;
};

function Signals() {
  const { token } = useAuth();
  const [items, setItems] = useState<Signal[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ items?: Signal[] }>('/collection/signals?limit=100', token);
      setItems(data.items ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Signals could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => items.filter((item) => [
    item.title, item.snippet, item.keyword, item.provider, ...(item.providers ?? []), item.sourcePlatform, item.sourceUrl,
  ].some((value) => value?.toLowerCase().includes(search.trim().toLowerCase()))), [items, search]);
  const failed = filtered.filter((item) => /fail|error/i.test(item.processingStatus ?? ''));
  const healthy = filtered.filter((item) => !/fail|error/i.test(item.processingStatus ?? ''));
  const completed = items.filter((item) => item.processingStatus === 'COMPLETED').length;

  function signalTable(rows: Signal[]) {
    return <div className="table-wrap"><table><thead><tr>
      <th>Provider</th><th>Source</th><th>Title</th><th>URL</th><th>Date</th><th>Status</th>
    </tr></thead><tbody>{rows.map((item) => <tr key={item._id}>
      <td>{(item.providers?.length ? item.providers : [item.provider]).filter(Boolean).join(', ') || '—'}</td>
      <td>{item.sourcePlatform ?? '—'}</td>
      <td className="truncate" title={item.title ?? item.snippet}>{item.title ?? item.snippet ?? 'Untitled signal'}</td>
      <td><SourceLink url={item.sourceUrl} label="Open source discussion" /></td>
      <td>{formatDate(item.lastCollectedAt ?? item.lastSeenAt ?? item.createdAt)}</td>
      <td><StatusBadge value={item.processingStatus} /></td>
    </tr>)}</tbody></table></div>;
  }

  return <PageShell
    title="Signals"
    subtitle="Public search results and source discussions, with processing failures kept separate."
    eyebrow="COLLECTION"
    searchValue={search}
    searchPlaceholder="Search source, title or keyword"
    onSearchChange={setSearch}
    actionLabel="Refresh"
    actionBusy={loading}
    onAction={() => void load()}
  >
    <StatCards stats={[
      { label: 'Signals shown', value: loading ? '—' : filtered.length, detail: 'Matching collected records' },
      { label: 'Completed', value: loading ? '—' : completed, detail: 'Successfully analyzed' },
      { label: 'Failed', value: loading ? '—' : items.filter((item) => /fail|error/i.test(item.processingStatus ?? '')).length, detail: 'Need attention' },
      { label: 'Sources', value: loading ? '—' : new Set(items.map((item) => item.sourcePlatform).filter(Boolean)).size, detail: 'Observed platforms' },
    ]} />
    {error && <ErrorState message={error} onRetry={() => void load()} />}
    <Panel title="Collected signals" detail="Source URL, collection date, and analysis status for each result.">
      {loading && !items.length ? <LoadingState label="Loading signals…" />
        : healthy.length ? signalTable(healthy)
          : <EmptyState title="No signals found" detail="Try another search or run a collection query from the dashboard." />}
    </Panel>
    <Panel title="Failed signals" detail="Failed items are isolated here so they are not confused with usable signals." className="failed-panel">
      {loading && !items.length ? <LoadingState label="Checking failures…" />
        : failed.length ? signalTable(failed)
          : <EmptyState title="No failed signals" detail="There are no failed records matching this search." />}
    </Panel>
  </PageShell>;
}

export default function Page() { return <Protected><Signals /></Protected>; }
