import { ServiceUnavailableException } from '@nestjs/common';

type Circuit = { failures: number; openedUntil: number };
const circuits = new Map<string, Circuit>();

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
