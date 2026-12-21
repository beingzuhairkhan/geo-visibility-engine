import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataProvider, NormalizedSourceResult, SearchOptions } from './provider';
import { normalizeSearchResultUrl } from '../collection/identity';
import { resilientFetch, safeJson } from './resilient-fetch';

type SerperOrganic = { title?: unknown; link?: unknown; snippet?: unknown; date?: unknown; position?: unknown };
type SerperResponse = { organic?: unknown };

@Injectable()
export class SerperIndexedSearchProvider implements DataProvider {
  readonly source = 'indexed_google_search';
  readonly provider = 'serper';
  private readonly logger = new Logger(SerperIndexedSearchProvider.name);
  constructor(private readonly config: ConfigService) {}

  async search(query: string, options: SearchOptions = {}): Promise<NormalizedSourceResult[]> {
    const key = this.config.get<string>('SERPER_API_KEY');
    if (!key) throw new ServiceUnavailableException('Serper is not configured');
    const response = await resilientFetch('serper', 'https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, gl: options.country ?? 'in', hl: options.language ?? 'en', num: Math.min(Math.max(options.limit ?? 10, 1), 100) }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 15000),
    });
    if (response.status === 429) throw new ServiceUnavailableException('Serper rate limit reached');
    if (!response.ok) {
      this.logger.warn(`Serper returned HTTP ${response.status}`);
      throw new ServiceUnavailableException(`Serper request failed with HTTP ${response.status}`);
    }
    const payload = await safeJson<SerperResponse>(response);
    if (payload.organic !== undefined && !Array.isArray(payload.organic)) throw new ServiceUnavailableException('Serper organic result shape was invalid');
    return ((payload.organic as SerperOrganic[] | undefined) ?? []).flatMap((item) => {
      if (typeof item.link !== 'string' || typeof item.title !== 'string') return [];
      const canonicalUrl = normalizeSearchResultUrl(item.link);
      if (!canonicalUrl) return [];
      const host = new URL(canonicalUrl).hostname.toLowerCase();
      const requestedSite = query.match(/\bsite:([^\s]+)/i)?.[1]?.replace(/^www\./i, '').toLowerCase();
      if (requestedSite && host !== requestedSite && !host.endsWith(`.${requestedSite}`)) return [];
      const sourcePlatform = host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it' || host.endsWith('.redd.it') ? 'reddit'
        : host === 'quora.com' || host.endsWith('.quora.com') ? 'quora'
          : host === 'instagram.com' || host.endsWith('.instagram.com') ? 'instagram' : 'web';
      const date = typeof item.date === 'string' ? new Date(item.date) : undefined;
      return [{ sourcePlatform, provider: this.provider, collectionMethod: 'indexed_google_search', sourceUrl: canonicalUrl, canonicalUrl, title: item.title, snippet: typeof item.snippet === 'string' ? item.snippet : undefined, keyword: query, contentType: 'indexed_search_result' as const, publishedAt: date && !Number.isNaN(date.getTime()) ? date : undefined, metadata: { access: 'indexed_search_only', position: item.position } }];
    });
  }
}
