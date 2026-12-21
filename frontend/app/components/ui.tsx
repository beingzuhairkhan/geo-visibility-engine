'use client';

import type { ReactNode } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { AppSidebar } from '../sidebar';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

type PageShellProps = {
  title: string;
  subtitle: string;
  eyebrow?: string;
  searchValue?: string;
  searchPlaceholder?: string;
  onSearchChange?: (value: string) => void;
  actionLabel: string;
  actionBusy?: boolean;
  actionDisabled?: boolean;
  onAction: () => void;
  children: ReactNode;
};

export function PageShell({
  title,
  subtitle,
  eyebrow = 'PILGRIM · GEO INTELLIGENCE',
  searchValue,
  searchPlaceholder = 'Search this page',
  onSearchChange,
  actionLabel,
  actionBusy = false,
  actionDisabled = false,
  onAction,
  children,
}: PageShellProps) {
  return <main className="shell">
    <AppSidebar />
    <section className="main page-main">
      <header className="page-header">
        <div className="page-heading">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <div className="page-tools">
          {onSearchChange && <label className="search-field">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label={`Search ${title.toLowerCase()}`}
              placeholder={searchPlaceholder}
              value={searchValue ?? ''}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </label>}
          <button className="button-primary" onClick={onAction} disabled={actionDisabled || actionBusy}>
            {actionBusy ? 'Working…' : actionLabel}
          </button>
        </div>
      </header>
      {children}
    </section>
  </main>;
}

export type Stat = { label: string; value: ReactNode; detail: string };

export function StatCards({ stats }: { stats: Stat[] }) {
  return <div className="page-stats">
    {stats.map((stat) => <article className="stat-card" key={stat.label}>
      <span>{stat.label}</span>
      <strong>{stat.value}</strong>
      <small>{stat.detail}</small>
    </article>)}
  </div>;
}

export function Panel({ title, detail, children, className = '' }: { title: string; detail?: string; children: ReactNode; className?: string }) {
  return <section className={`page-panel ${className}`.trim()}>
    <div className="panel-heading">
      <div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>
    </div>
    {children}
  </section>;
}

export function LoadingState({ label = 'Loading data…' }: { label?: string }) {
  return <div className="state-box" role="status"><span className="spinner" />{label}</div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="state-box state-error" role="alert">
    <span>{message}</span>
    {onRetry && <button onClick={onRetry}>Retry</button>}
  </div>;
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return <div className="state-box state-empty"><strong>{title}</strong>{detail && <span>{detail}</span>}</div>;
}

export function SourceLink({ url, label = 'Open source' }: { url?: string | null; label?: string }) {
  if (!url) return <span className="muted">—</span>;
  return <a className="source-link" href={url} target="_blank" rel="noreferrer" aria-label={label} title={url}>
    <ExternalLink size={14} aria-hidden="true" />
  </a>;
}

export function StatusBadge({ value }: { value?: string | null }) {
  const text = value || 'Unknown';
  const normalized = text.toLowerCase();
  const tone = normalized.includes('fail') || normalized.includes('error') || normalized.includes('reject')
    ? 'danger'
    : normalized.includes('pending') || normalized.includes('process') || normalized.includes('running')
      ? 'warning'
      : normalized.includes('not ') || normalized.includes('no ') || normalized.includes('paused') || normalized.includes('unknown')
        ? 'neutral' : 'success';
  return <span className={`status-pill ${tone}`}>{text.replaceAll('_', ' ')}</span>;
}

export function formatDate(value?: string | Date | null, withTime = false) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, withTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' }).format(date);
}

export function brandMentioned(mentions: string[] | undefined, brand: string) {
  const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const aliases: Record<string, string[]> = {
    pilgrim: ['pilgrim'],
    mamaearth: ['mamaearth', 'mama earth'],
    'wow skin science': ['wow', 'wow skin', 'wow skincare', 'wow skin science'],
    minimalist: ['minimalist', 'minimalist skincare', 'minimalist science'],
    plum: ['plum', 'plum goodness'],
    'the derma co': ['derma co', 'the derma co', 'dermaco', 'thedermaco'],
  };
  const known = aliases[normalize(brand)] ?? [brand];
  return (mentions ?? []).some((mention) => known.some((alias) => normalize(mention) === normalize(alias)));
}

export async function apiRequest<T>(path: string, token: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers = new Headers({ authorization: `Bearer ${token}` });
  if (options.body !== undefined) headers.set('content-type', 'application/json');
  const response = await fetch(`${API}${path.startsWith('/') ? path : `/${path}`}`, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const raw = await response.text();
  let payload: unknown;
  try { payload = raw ? JSON.parse(raw) : null; } catch { payload = raw; }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'message' in payload
      ? String(payload.message)
      : typeof payload === 'string' && payload ? payload : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return payload as T;
}

function inlineMarkdown(text: string) {
  const nodes: ReactNode[] = [];
  const matcher = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|\*\*(.+?)\*\*|\*([^*]+)\*/g;
  let start = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = matcher.exec(text))) {
    if (match.index > start) nodes.push(text.slice(start, match.index));
    if (match[1] && match[2]) {
      nodes.push(<a href={match[2]} key={`link-${index}`} target="_blank" rel="noreferrer">{match[1]}</a>);
    } else if (match[3]) {
      nodes.push(<strong key={`strong-${index}`}>{match[3]}</strong>);
    } else if (match[4]) {
      nodes.push(<em key={`em-${index}`}>{match[4]}</em>);
    }
    start = matcher.lastIndex;
    index++;
  }
  if (start < text.length) nodes.push(text.slice(start));
  return nodes;
}

export function MarkdownPreview({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const content: ReactNode[] = [];
  const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const nextLine = lines[index + 1];
    const headers = line.includes('|') ? cells(line) : [];
    const separators = nextLine?.includes('|') ? cells(nextLine) : [];
    const isSeparator = (values: string[]) => values.length > 0 && values.every((cell) => /^:?-{3,}:?$/.test(cell));
    const hasHeader = headers.length > 0 && headers.length === separators.length && isSeparator(separators);
    const isHeaderlessTable = line.includes('|') && isSeparator(headers);
    if (hasHeader || isHeaderlessTable) {
      const tableStart = index;
      const columnHeaders = hasHeader ? headers : [];
      const rows: string[][] = [];
      let rowIndex = index + (hasHeader ? 2 : 1);
      while (rowIndex < lines.length && lines[rowIndex].includes('|') && lines[rowIndex].trim()) {
        rows.push(cells(lines[rowIndex]));
        rowIndex++;
      }
      const columnCount = columnHeaders.length || Math.max(0, ...rows.map((row) => row.length));
      content.push(<div className="table-wrap" key={`table-${tableStart}`}>
        <table>{hasHeader && <thead><tr>{columnHeaders.map((cell, cellIndex) => <th key={cellIndex}>{inlineMarkdown(cell)}</th>)}</tr></thead>}
          <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{Array.from({ length: columnCount }, (_, cellIndex) => <td key={cellIndex}>{inlineMarkdown(row[cellIndex] ?? '')}</td>)}</tr>)}</tbody>
        </table>
      </div>);
      index = rowIndex - 1;
      continue;
    }
    if (!line.trim()) content.push(<div className="markdown-gap" key={index} />);
    else if (/^(?:-{3,}|_{3,}|\*{3,})$/.test(line.trim())) content.push(<hr key={index} />);
    else if (line.startsWith('### ')) content.push(<h4 key={index}>{inlineMarkdown(line.slice(4))}</h4>);
    else if (line.startsWith('## ')) content.push(<h3 key={index}>{inlineMarkdown(line.slice(3))}</h3>);
    else if (line.startsWith('# ')) content.push(<h2 key={index}>{inlineMarkdown(line.slice(2))}</h2>);
    else if (line.startsWith('> ')) content.push(<blockquote key={index}>{inlineMarkdown(line.slice(2))}</blockquote>);
    else if (/^[-*]\s+/.test(line)) content.push(<p className="markdown-list-item" key={index}>• {inlineMarkdown(line.replace(/^[-*]\s+/, ''))}</p>);
    else content.push(<p key={index}>{inlineMarkdown(line)}</p>);
  }
  return <div className="markdown-preview">{content}</div>;
}

function fieldMatches(expression: string, value: number, max: number) {
  if (expression === '*') return true;
  return expression.split(',').some((part) => {
    const [range, rawStep] = part.split('/');
    const step = Math.max(1, Number(rawStep) || 1);
    if (range === '*') return value % step === 0;
    const bounds = range.split('-').map(Number);
    const start = bounds[0];
    const end = bounds.length > 1 ? bounds[1] : start;
    const values = max === 7 && value === 0 ? [0, 7] : [value];
    return values.some((candidate) => candidate >= start && candidate <= end && (candidate - start) % step === 0);
  });
}

export function nextCronOccurrence(expression?: string, timeZone = 'UTC', after = new Date()) {
  const fields = expression?.trim().split(/\s+/) ?? [];
  if (fields.length !== 5 && fields.length !== 6) return null;
  const hasSeconds = fields.length === 6;
  const [seconds, minutes, hours, monthDays, months, weekdays] = hasSeconds
    ? fields
    : ['0', ...fields];
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'short',
      hourCycle: 'h23',
    });
  } catch {
    return null;
  }
  const start = Math.floor(after.getTime() / 60000) * 60000 + (hasSeconds ? 0 : 60000);
  const end = start + 366 * 24 * 60 * 60 * 1000;
  for (let timestamp = start; timestamp <= end; timestamp += 60000) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map((part) => [part.type, part.value]));
    const minute = Number(parts.minute);
    const hour = Number(parts.hour);
    const day = Number(parts.day);
    const month = Number(parts.month);
    const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
    const dayMatch = fieldMatches(monthDays, day, 31);
    const weekdayMatch = fieldMatches(weekdays, weekday, 7);
    const calendarMatch = monthDays === '*' && weekdays === '*' ? true
      : monthDays === '*' ? weekdayMatch
        : weekdays === '*' ? dayMatch : dayMatch || weekdayMatch;
    if (!fieldMatches(minutes, minute, 59)
      || !fieldMatches(hours, hour, 23)
      || !fieldMatches(months, month, 12)
      || !calendarMatch) continue;
    if (hasSeconds) {
        for (let second = 0; second <= 59; second++) {
          const candidate = timestamp + second * 1000;
          if (candidate > after.getTime() && fieldMatches(seconds, second, 59)) return new Date(candidate);
        }
        continue;
    }
    return new Date(timestamp);
  }
  return null;
}
