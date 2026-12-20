import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isPublicAddress } from '../data-sources/resilient-fetch';

export type CitationVerification = {
  url: string;
  status: 'VERIFIED' | 'UNVERIFIED';
  httpStatus?: number;
  checkedAt: Date;
  reason?: string;
};

export async function verifyCitation(url: string): Promise<CitationVerification> {
  const checkedAt = new Date();
  const unverified = (reason: string, httpStatus?: number): CitationVerification => ({ url, status: 'UNVERIFIED', checkedAt, reason, httpStatus });
  let parsed: URL;
  try { parsed = new URL(url); } catch { return unverified('invalid_url'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || isIP(parsed.hostname)) return unverified('unsafe_url');
  try {
    const addresses = await lookup(parsed.hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) return unverified('non_public_address');
    const response = await fetch(parsed, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return unverified('http_unavailable', response.status);
    return { url, status: 'VERIFIED', httpStatus: response.status, checkedAt };
  } catch (error) {
    return unverified(error instanceof Error ? error.message.slice(0, 200) : 'verification_failed');
  }
}
