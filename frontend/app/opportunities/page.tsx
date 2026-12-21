'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, EmptyState, ErrorState, LoadingState, PageShell, Panel, SourceLink, StatCards, StatusBadge } from '../components/ui';
import { Protected, useAuth } from '../auth';

type Opportunity = {
  groupId: string;
  canonicalQuestion: string;
  mentions: number;
  priorityScore?: number;
  latestDate?: string;
  exampleUrls?: string[];
  supportingUrls?: string[];
};
type Draft = { _id: string; questionGroupId: string; status: string };

function Opportunities() {
  const { token } = useAuth();
  const [rows, setRows] = useState<Opportunity[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [opportunities, savedDrafts] = await Promise.all([
        apiRequest<Opportunity[]>('/content/opportunities', token),
        apiRequest<Draft[]>('/content/drafts', token),
      ]);
      setRows(opportunities);
      setDrafts(savedDrafts);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Opportunities could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  const topRows = useMemo(() => rows
    .filter((row) => row.canonicalQuestion.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((left, right) => (right.priorityScore ?? 0) - (left.priorityScore ?? 0))
    .slice(0, 3), [rows, search]);
  const drafted = new Set(drafts.map((draft) => draft.questionGroupId));
  const totalMentions = topRows.reduce((sum, row) => sum + row.mentions, 0);

  async function generate(row: Opportunity) {
    if (!token) return;
    setBusy(row.groupId);
    setError('');
    setMessage(`Generating a source-linked draft for “${row.canonicalQuestion}”…`);
    try {
      await apiRequest('/content/generate', token, {
        method: 'POST',
        body: { questionGroupId: row.groupId, title: row.canonicalQuestion.slice(0, 180), format: 'faq' },
      });
      setMessage('Draft saved.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Draft generation failed');
    } finally {
      setBusy('');
    }
  }

  return <PageShell
    title="Opportunities"
    subtitle="The highest-priority questions with direct discussion evidence and draft coverage."
    eyebrow="CONTENT PLANNING"
    searchValue={search}
    searchPlaceholder="Search opportunities"
    onSearchChange={setSearch}
    actionLabel="Refresh"
    actionBusy={loading}
    onAction={() => void load()}
  >
    <StatCards stats={[
      { label: 'Top groups', value: loading ? '—' : topRows.length, detail: 'Highest current priority' },
      { label: 'Mentions', value: loading ? '—' : totalMentions, detail: 'Across the shown groups' },
      { label: 'Drafted', value: loading ? '—' : topRows.filter((row) => drafted.has(row.groupId)).length, detail: 'Existing drafts' },
      { label: 'Source-backed', value: loading ? '—' : topRows.filter((row) => (row.supportingUrls ?? row.exampleUrls ?? []).length > 0).length, detail: 'Groups with thread links' },
    ]} />
    {message && <p className="status-message" role="status">{message}</p>}
    {error && <ErrorState message={error} onRetry={() => void load()} />}
    <Panel title="Top content opportunities" detail="Suggestions are ranked from distinct mentions and recent source activity.">
      {loading && !rows.length ? <LoadingState label="Loading opportunities…" />
        : topRows.length ? <div className="table-wrap"><table><thead><tr>
          <th>Question</th><th>Mentions</th><th>Priority</th><th>Draft</th><th>Source thread</th><th>Action</th>
        </tr></thead><tbody>{topRows.map((row) => {
          const hasDraft = drafted.has(row.groupId);
          const sources = row.supportingUrls ?? row.exampleUrls ?? [];
          return <tr key={row.groupId}>
            <td className="truncate" title={row.canonicalQuestion}>{row.canonicalQuestion}</td>
            <td>{row.mentions}</td><td>{Number(row.priorityScore ?? 0).toFixed(1)}</td>
            <td><StatusBadge value={hasDraft ? 'Draft ready' : 'Not drafted'} /></td>
            <td><div className="source-list">{sources.slice(0, 3).map((url) => <SourceLink key={url} url={url} label="Open source discussion" />)}</div></td>
            <td><button className="row-action" disabled={busy === row.groupId || hasDraft} onClick={() => void generate(row)}>{busy === row.groupId ? 'Generating…' : hasDraft ? 'Draft ready' : 'Create draft'}</button></td>
          </tr>;
        })}</tbody></table></div>
          : <EmptyState title="No source-backed opportunities" detail="Signals need valid question groups and direct discussion URLs before they can become opportunities." />}
    </Panel>
  </PageShell>;
}

export default function Page() { return <Protected><Opportunities /></Protected>; }
