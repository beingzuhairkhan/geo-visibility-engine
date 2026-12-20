import { createHash } from 'node:crypto';

export const NORMALIZATION_VERSION = 2;
const TRACKING_KEYS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'ref_src']);

export function normalizeUrl(input?: string | null): string | undefined {
  if (!input?.trim()) return undefined;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    if (!url.hostname || url.username || url.password) return undefined;
    url.hash = '';
    url.hostname = url.hostname.toLowerCase();
    if (url.protocol === 'http:') url.protocol = 'https:';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || TRACKING_KEYS.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
    return url.toString();
  } catch { return undefined; }
}

export function contentHash(title?: string, content?: string, snippet?: string): string {
  const fields: Array<[string, string | undefined]> = [['title', title], ['content', content], ['snippet', snippet]];
  const text = fields
    .flatMap(([field, value]) => value?.trim()
      ? [`${field}:${value.normalize('NFKC').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en')}`]
      : [])
    .join('\n');
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function isNearDuplicate(left?: string, right?: string, threshold = 0.88): boolean {
  const tokens = (value?: string) => new Set(
    (value ?? '').normalize('NFKC').toLocaleLowerCase('en').match(/[\p{L}\p{N}]{3,}/gu) ?? [],
  );
  const leftTokens = tokens(left);
  const rightTokens = tokens(right);
  if (leftTokens.size < 15 || rightTokens.size < 15) return false;
  let intersection = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) intersection++;
  return intersection / (leftTokens.size + rightTokens.size - intersection) >= threshold;
}

export function stableSignalKey(sourcePlatform: string, externalId?: string, canonicalUrl?: string, contentFingerprint?: string): string {
  const identity = externalId?.trim() || normalizeUrl(canonicalUrl) || canonicalUrl?.trim() || contentFingerprint || 'missing-identity';
  return createHash('sha256').update(`${sourcePlatform.toLowerCase()}\n${identity}`).digest('hex');
}
