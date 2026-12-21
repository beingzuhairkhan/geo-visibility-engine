import { ServiceUnavailableException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

type Circuit = { failures: number; openedUntil: number };
const circuits = new Map<string, Circuit>();
const PROVIDER_HOSTS: Record<string, string> = { serper: 'google.serper.dev', serpapi: 'serpapi.com', groq: 'api.groq.com', sarvam: 'api.sarvam.ai' };

export function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const parts = address.split('.').map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
    const value = parts.reduce((result, part) => result * 256 + part, 0);
    const blocked = [
      [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8],
      [0xa9fe0000, 16], [0xac100000, 12], [0xc0000000, 24], [0xc0000200, 24],
      [0xc0a80000, 16], [0xc6120000, 15], [0xc6336400, 24], [0xcb007100, 24],
    ];
    return value < 0xe0000000 && !blocked.some(([network, prefix]) => Math.floor(value / 2 ** (32 - prefix)) === Math.floor(network / 2 ** (32 - prefix)));
  }
  if (version !== 6) return false;
  const first = Number.parseInt(address.split(':')[0] || '0', 16);
  const second = Number.parseInt(address.split(':')[1] || '0', 16);
  return first >= 0x2000 && first <= 0x3fff
    && !(first === 0x2001 && (second <= 0x01ff || second === 0x0db8))
    && first !== 0x2002;
}

async function assertSafeProviderTarget(provider: string, input: string | URL): Promise<void> {
  let url: URL;
  try { url = new URL(input); } catch { throw new ServiceUnavailableException('Provider destination rejected by SSRF policy'); }
  const expectedHost = PROVIDER_HOSTS[provider];
  if (!expectedHost || url.protocol !== 'https:' || url.hostname.toLowerCase() !== expectedHost || url.username || url.password || url.port || isIP(url.hostname)) {
    throw new ServiceUnavailableException('Provider destination rejected by SSRF policy');
  }
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new ServiceUnavailableException('Provider destination resolved to a non-public address');
  }
}

function retryDelay(response: Response, attempt: number): number {
  const value = response.headers.get('retry-after');
  if (value) {
    const seconds = Number(value);
    if (Number.isFinite(seconds)) return Math.min(60_000, Math.max(0, seconds * 1000));
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) return Math.min(60_000, Math.max(0, timestamp - Date.now()));
  }
  return Math.min(10_000, 400 * 2 ** attempt);
}

export async function resilientFetch(provider: string, input: string | URL, init: RequestInit = {}, retries = 3): Promise<Response> {
  await assertSafeProviderTarget(provider, input);
  const state = circuits.get(provider) ?? { failures: 0, openedUntil: 0 };
  if (state.openedUntil > Date.now()) throw new ServiceUnavailableException(`${provider} circuit is open`);
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(input, { ...init, redirect: 'error' });
      if (response.ok || (response.status < 500 && response.status !== 429)) { state.failures = 0; state.openedUntil = 0; circuits.set(provider, state); return response; }
      if (attempt < retries) { const delay = retryDelay(response, attempt); await response.body?.cancel(); await new Promise((resolve) => setTimeout(resolve, delay)); continue; }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) { lastError = error; if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, Math.min(10_000, 400 * 2 ** attempt))); }
  }
  state.failures++; if (state.failures >= 5) { state.openedUntil = Date.now() + 30_000; state.failures = 0; } circuits.set(provider, state);
  throw new ServiceUnavailableException(`${provider} request failed: ${lastError instanceof Error ? lastError.message : 'network error'}`);
}

export function safeJson<T>(response: Response, maxBytes = 2_000_000): Promise<T> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new ServiceUnavailableException('Provider response exceeded size limit');
  return response.text().then((text) => {
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new ServiceUnavailableException('Provider response exceeded size limit');
    try { return JSON.parse(text) as T; } catch { throw new ServiceUnavailableException('Provider returned malformed JSON'); }
  });
}
