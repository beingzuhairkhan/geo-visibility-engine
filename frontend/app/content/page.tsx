'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, EmptyState, ErrorState, formatDate, LoadingState, MarkdownPreview, PageShell, Panel, SourceLink, StatCards, StatusBadge } from '../components/ui';
import { Protected, useAuth } from '../auth';

type Draft = {
  _id: string;
  title: string;
  contentMarkdown: string;
  contentType: string;
  status: string;
  questionGroupId: string;
  supportingSourceUrls?: string[];
  createdAt?: string;
};

function Drafts() {
  const { token } = useAuth();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<Draft[]>('/content/drafts', token);
      setDrafts(data);
      setSelectedId((current) => data.some((draft) => draft._id === current) ? current : data[0]?._id ?? '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Drafts could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  async function generateTopDrafts() {
    if (!token) return;
    setGenerating(true);
    setError('');
    setMessage('Generating source-backed drafts…');
    try {
      const result = await apiRequest<{ content?: { available?: number; required?: number; generated?: number; failures?: Array<{ error: string }> } }>('/exports/generate', token, { method: 'POST' });
      await load();
      const available = result.content?.available ?? 0;
      const required = result.content?.required ?? 3;
      const generated = result.content?.generated ?? 0;
      const failures = result.content?.failures ?? [];
      setMessage(available
        ? `Generated ${generated} Pilgrim-focused drafts; ${available} of ${required} source-backed Markdown files exported.${failures.length ? ` ${failures.length} AI call(s) failed; evidence-only outlines were used and details were logged.` : ''}`
        : failures.length
          ? `No eligible drafts were exported. AI errors were logged; check source evidence and configured Groq/Sarvam keys.`
          : 'No eligible source-backed opportunities were found; no draft was fabricated.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Draft generation failed');
      setMessage('');
    } finally {
      setGenerating(false);
    }
  }
  const filtered = useMemo(() => drafts
    .filter((draft) => `${draft.title} ${draft.contentMarkdown}`.toLowerCase().includes(search.trim().toLowerCase()))
    .slice(0, 3), [drafts, search]);
  const selected = filtered.find((draft) => draft._id === selectedId) ?? filtered[0];
  const sourceCount = drafts.reduce((sum, draft) => sum + (draft.supportingSourceUrls?.length ?? 0), 0);

  return <PageShell
    title="Drafts"
    subtitle="Review the three latest source-linked content drafts before sharing or publishing."
    eyebrow="EDITORIAL WORKSPACE"
    searchValue={search}
    searchPlaceholder="Search draft title or content"
    onSearchChange={setSearch}
    actionLabel="Generate top drafts"
    actionBusy={loading || generating}
    onAction={() => void generateTopDrafts()}
  >
    <StatCards stats={[
      { label: 'Drafts', value: loading ? '—' : filtered.length, detail: 'Latest matching drafts' },
      { label: 'Source links', value: loading ? '—' : selected?.supportingSourceUrls?.length ?? 0, detail: 'Attached to selected draft' },
      { label: 'Draft status', value: selected?.status ?? '—', detail: selected?.contentType ?? 'No draft selected' },
      { label: 'Saved drafts', value: loading ? '—' : drafts.length, detail: `${sourceCount} supporting links total` },
    ]} />
    {message && <p className="status-message" role="status">{message}</p>}
    {error && <ErrorState message={error} onRetry={() => void load()} />}
    <div className="draft-layout">
      <Panel title="Draft library" detail="Select a draft to preview its Markdown.">
        {loading && !drafts.length ? <LoadingState label="Loading drafts…" />
          : filtered.length ? <div className="draft-list">{filtered.map((draft) => <button
            type="button"
            className={`draft-choice${(selected?._id ?? selectedId) === draft._id ? ' selected' : ''}`}
            key={draft._id}
            onClick={() => setSelectedId(draft._id)}
          >
            <strong>{draft.title}</strong>
            <small>{draft.contentType} · {formatDate(draft.createdAt)}</small>
            <StatusBadge value={draft.status} />
          </button>)}</div>
            : <EmptyState title="No drafts available" detail="Generate a draft from a source-backed opportunity." />}
      </Panel>
      <Panel title={selected?.title ?? 'Markdown preview'} detail={selected ? `${selected.contentType} · ${selected.questionGroupId}` : 'A selected draft will appear here.'}>
        {loading && !drafts.length ? <LoadingState label="Loading preview…" />
          : selected ? <>
            <MarkdownPreview markdown={selected.contentMarkdown ?? ''} />
            <div className="draft-sources"><h3>Supporting threads</h3><div className="source-list">
              {(selected.supportingSourceUrls ?? []).map((url) => <SourceLink key={url} url={url} label="Open supporting thread" />)}
            </div></div>
          </> : <EmptyState title="Select a draft" detail="The Markdown preview and source links will appear here." />}
      </Panel>
    </div>
  </PageShell>;
}

export default function Page() { return <Protected><Drafts /></Protected>; }
