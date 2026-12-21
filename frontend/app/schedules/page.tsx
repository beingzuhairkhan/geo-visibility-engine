'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, EmptyState, ErrorState, formatDate, LoadingState, nextCronOccurrence, PageShell, Panel, StatCards, StatusBadge } from '../components/ui';
import { Protected, useAuth } from '../auth';

type Schedule = {
  task: string;
  cronExpression: string;
  timeZone?: string;
  enabled: boolean;
  lastRunAt?: string;
  lastRun?: string;
  nextRunAt?: string;
};
type CollectionRun = { startedAt?: string; runDate?: string; status: string };
type VisibilityRun = { runDate?: string; status: string };

function listValue<T>(value: T[] | { items?: T[] }) {
  return Array.isArray(value) ? value : value.items ?? [];
}

function Schedules() {
  const { token } = useAuth();
  const [rows, setRows] = useState<Schedule[]>([]);
  const [collectionRuns, setCollectionRuns] = useState<CollectionRun[]>([]);
  const [visibilityRuns, setVisibilityRuns] = useState<VisibilityRun[]>([]);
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
      const [scheduleData, collectionData, visibilityData] = await Promise.all([
        apiRequest<Schedule[] | { items?: Schedule[] }>('/schedules', token),
        apiRequest<{ items?: CollectionRun[] }>('/collection/runs?limit=20', token),
        apiRequest<VisibilityRun[]>('/visibility/runs', token),
      ]);
      setRows(listValue(scheduleData));
      setCollectionRuns(collectionData.items ?? []);
      setVisibilityRuns(visibilityData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Schedules could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => rows.filter((row) => row.task.toLowerCase().includes(search.trim().toLowerCase())), [rows, search]);
  const enabledCount = rows.filter((row) => row.enabled).length;
  const upcoming = rows.filter((row) => row.enabled).map((row) => row.nextRunAt
    ? new Date(row.nextRunAt)
    : nextCronOccurrence(row.cronExpression, row.timeZone)).filter((date): date is Date => Boolean(date && Number.isFinite(date.getTime()))).sort((a, b) => a.getTime() - b.getTime())[0];

  function lastRun(row: Schedule) {
    if (row.lastRunAt || row.lastRun) return row.lastRunAt ?? row.lastRun;
    const task = row.task.toLowerCase();
    if (task.includes('collection')) return collectionRuns[0]?.startedAt ?? collectionRuns[0]?.runDate;
    if (task.includes('visibility') || task.includes('benchmark')) return visibilityRuns[0]?.runDate;
    return undefined;
  }

  async function runNow(task: string) {
    if (!token) return;
    setBusy(task);
    setError('');
    setMessage(`Starting ${task}…`);
    try {
      const result = await apiRequest<{ jobId?: string | null; runId?: string; status?: string; queued?: boolean; skipped?: number }>(`/schedules/${encodeURIComponent(task)}/run`, token, { method: 'POST' });
      setMessage(result.status === 'unavailable'
        ? `${task} was not queued because Redis is unavailable. Try again when Redis reconnects.`
        : `${task} started${result.runId ? ` · ${result.runId}` : result.jobId ? ` · ${result.jobId}` : ''}${result.skipped ? ` · ${result.skipped} pending jobs skipped` : ''}.`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `${task} could not be started`);
    } finally {
      setBusy('');
    }
  }

  return <PageShell
    title="Schedules"
    subtitle="Recurring collection and measurement jobs, with run history and next execution time."
    eyebrow="AUTOMATION"
    searchValue={search}
    searchPlaceholder="Search scheduled tasks"
    onSearchChange={setSearch}
    actionLabel="Refresh"
    actionBusy={loading}
    onAction={() => void load()}
  >
    {message && <p className="status-message" role="status">{message}</p>}
    <StatCards stats={[
      { label: 'Scheduled tasks', value: loading ? '—' : rows.length, detail: 'Configured jobs' },
      { label: 'Enabled', value: loading ? '—' : enabledCount, detail: 'Cron jobs active' },
      { label: 'Next run', value: loading ? '—' : upcoming ? formatDate(upcoming, true) : '—', detail: 'Next enabled schedule' },
      { label: 'Recent runs', value: loading ? '—' : collectionRuns.length + visibilityRuns.length, detail: 'Collection + visibility history' },
    ]} />
    {error && <ErrorState message={error} onRetry={() => void load()} />}
    <Panel title="Scheduled jobs" detail="Run any task now or review its latest and next execution.">
      {loading && !rows.length ? <LoadingState label="Loading schedules…" />
        : filtered.length ? <div className="table-wrap"><table><thead><tr>
          <th>Task</th><th>Cron time</th><th>Timezone</th><th>Last run</th><th>Next run</th><th>Status</th><th>Action</th>
        </tr></thead><tbody>{filtered.map((row) => {
          const nextValue = row.nextRunAt ? new Date(row.nextRunAt) : nextCronOccurrence(row.cronExpression, row.timeZone);
          const next = nextValue && Number.isFinite(nextValue.getTime()) ? nextValue : null;
          const last = lastRun(row);
          return <tr key={row.task}>
            <td>{row.task.replaceAll('_', ' ')}</td>
            <td>{row.cronExpression}</td>
            <td>{row.timeZone ?? 'UTC'}</td>
            <td>{last ? formatDate(last, true) : 'No run recorded'}</td>
            <td>{row.enabled && next ? formatDate(next, true) : '—'}</td>
            <td><StatusBadge value={row.enabled ? 'Enabled' : 'Paused'} /></td>
            <td><button className="row-action" disabled={busy === row.task || !row.enabled} onClick={() => void runNow(row.task)}>{busy === row.task ? 'Starting…' : 'Run now'}</button></td>
          </tr>;
        })}</tbody></table></div>
          : <EmptyState title="No schedules found" detail="There are no enabled tasks matching this search." />}
    </Panel>
  </PageShell>;
}

export default function Page() { return <Protected><Schedules /></Protected>; }
