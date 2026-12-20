import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeUrl } from '../collection/identity';
import { NormalizedSourceResult, SearchOptions } from './provider';

export type SerpSurface = 'google' | 'bing' | 'youtube' | 'amazon' | 'google_news' | 'instagram_popular';
export type TrendPoint = { date: string; timestamp?: number; query: string; interest: number | null };
type RecordValue = Record<string, unknown>;
@Injectable()
export class SerpApiProvider {
  private readonly logger = new Logger(SerpApiProvider.name);
  constructor(private config: ConfigService) {}
  async trends(query: string, dateRange = 'today 12-m'): Promise<TrendPoint[]> {
    const key = this.config.get<string>('SERPAPI_API_KEY'); if (!key) throw new ServiceUnavailableException('SerpApi is not configured');
    const params = new URLSearchParams({ engine: 'google_trends', api_key: key, q: query, data_type: 'TIMESERIES', date: dateRange, geo: 'IN' });
    const response = await fetch(`https://serpapi.com/search.json?${params}`, { signal: AbortSignal.timeout(Number(this.config.get('HTTP_TIMEOUT_MS') ?? 15000)) });
    if (!response.ok) throw new ServiceUnavailableException(`SerpApi Trends returned HTTP ${response.status}`);
    const payload = await response.json() as RecordValue;
    const trends = payload.interest_over_time as RecordValue | undefined; const timeline = trends?.timeline_data;
    if (timeline !== undefined && !Array.isArray(timeline)) throw new ServiceUnavailableException('SerpApi Trends response shape was invalid');
    return ((timeline as RecordValue[] | undefined) ?? []).flatMap((item) => {
      const values = Array.isArray(item.values) ? item.values as RecordValue[] : [];
      return values.flatMap((value) => typeof value.query === 'string' ? [{ date: typeof value.date === 'string' ? value.date : String(item.date ?? ''), timestamp: Number(value.timestamp ?? item.timestamp) || undefined, query: value.query, interest: Number.isFinite(Number(value.extracted_value ?? value.value)) ? Number(value.extracted_value ?? value.value) : null }] : []);
    });
  }
  async search(surface: SerpSurface, query: string, options: SearchOptions = {}): Promise<NormalizedSourceResult[]> {
    const key = this.config.get<string>('SERPAPI_API_KEY');
    if (!key) throw new ServiceUnavailableException('SerpApi is not configured');
    const params = new URLSearchParams({ engine: surface === 'google_news' ? 'google' : surface, api_key: key });
    const queryKey = surface === 'youtube' ? 'search_query' : surface === 'amazon' ? 'k' : surface === 'instagram_popular' ? 'keyword' : 'q';
    params.set(queryKey, query); params.set('gl', options.country ?? 'in'); params.set('hl', options.language ?? 'en');
    if (surface === 'amazon') params.set('amazon_domain', 'amazon.in');
    if (surface === 'google_news') params.set('tbm', 'nws');
    const timeoutMs = options.timeoutMs ?? Number(this.config.get('HTTP_TIMEOUT_MS') ?? 15000);
    const response = await fetch(`https://serpapi.com/search.json?${params}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 429 || response.status >= 500) throw new ServiceUnavailableException(`SerpApi transient HTTP ${response.status}`);
    if (!response.ok) { this.logger.warn(`SerpApi returned HTTP ${response.status} for ${surface}`); throw new ServiceUnavailableException(`SerpApi request rejected with HTTP ${response.status}`); }
    const payload = await response.json() as RecordValue;
    if (typeof payload.error === 'string') throw new ServiceUnavailableException(`SerpApi error: ${payload.error.slice(0, 240)}`);
    const rows = this.rows(surface, payload);
    const contentType = surface === 'amazon' ? 'commerce_search_result' : surface === 'youtube' ? 'video_search_result' : surface === 'instagram_popular' ? 'popular_indexed_post' : 'search_result';
    return rows.flatMap((row) => {
      const sourceUrl = typeof row.link === 'string' ? row.link : typeof row.url === 'string' ? row.url : undefined;
      const title = typeof row.title === 'string' ? row.title : typeof row.name === 'string' ? row.name : undefined;
      if (!sourceUrl || !title) return [];
      const canonicalUrl = normalizeUrl(sourceUrl); if (!canonicalUrl) return [];
      const host = new URL(canonicalUrl).hostname.toLowerCase();
      const sourcePlatform = surface === 'google' || surface === 'bing' || surface === 'google_news' ? host.includes('reddit.com') ? 'reddit' : host.includes('quora.com') ? 'quora' : host.includes('instagram.com') ? 'instagram' : surface === 'google_news' ? 'news' : 'web' : surface === 'instagram_popular' ? 'instagram' : surface;
      const rawDate = row.date ?? row.published_date;
      const parsedDate = typeof rawDate === 'string' ? new Date(rawDate) : undefined;
      const externalId = typeof row.asin === 'string' ? row.asin : typeof row.id === 'string' ? row.id : undefined;
      const snippet = typeof row.snippet === 'string' ? row.snippet : typeof row.description === 'string' ? row.description : typeof row.caption === 'string' ? row.caption : undefined;
      return [{ sourcePlatform, provider: 'serpapi', collectionMethod: surface, sourceUrl, canonicalUrl, externalId, title, snippet, keyword: query, contentType: contentType as NormalizedSourceResult['contentType'], publishedAt: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined, metadata: { engine: surface, position: row.position, dataNature: surface === 'amazon' ? 'product_listing' : surface === 'youtube' ? 'video_search_no_comments' : surface === 'instagram_popular' ? 'instagram_popular_results' : undefined } }];
    }).slice(0, Math.min(Math.max(options.limit ?? 10, 1), 100));
  }
  private rows(surface: SerpSurface, payload: RecordValue): RecordValue[] {
    const key = surface === 'youtube' ? 'video_results' : surface === 'google_news' ? 'news_results' : surface === 'instagram_popular' ? 'popular_results' : 'organic_results';
    const rows = payload[key];
    if (rows === undefined) return [];
    if (!Array.isArray(rows)) throw new ServiceUnavailableException(`SerpApi ${surface} result shape was invalid`);
    return rows.filter((row): row is RecordValue => Boolean(row) && typeof row === 'object' && !Array.isArray(row));
  }
}
