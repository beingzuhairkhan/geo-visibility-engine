import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeSearchResultUrl } from '../collection/identity';
import { NormalizedSourceResult, SearchOptions } from './provider';
import { resilientFetch, safeJson } from './resilient-fetch';

export type SerpSurface = 'google' | 'bing' | 'youtube' | 'amazon' | 'google_news' | 'instagram_popular' | 'instagram_profile';
export type TrendPoint = { date: string; timestamp?: number; query: string; interest: number | null };
type RecordValue = Record<string, unknown>;
@Injectable()
export class SerpApiProvider {
  private readonly logger = new Logger(SerpApiProvider.name);
  constructor(private config: ConfigService) {}
  async trends(query: string, dateRange = 'today 12-m'): Promise<TrendPoint[]> {
    const key = this.config.get<string>('SERPAPI_API_KEY'); if (!key) throw new ServiceUnavailableException('SerpApi is not configured');
    const params = new URLSearchParams({ engine: 'google_trends', api_key: key, q: query, data_type: 'TIMESERIES', date: dateRange, geo: 'IN' });
    const response = await resilientFetch('serpapi', `https://serpapi.com/search.json?${params}`, { signal: AbortSignal.timeout(Number(this.config.get('HTTP_TIMEOUT_MS') ?? 15000)) });
    if (!response.ok) throw new ServiceUnavailableException(`SerpApi Trends returned HTTP ${response.status}`);
    const payload = await safeJson<RecordValue>(response);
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
    const queryKey = surface === 'youtube' ? 'search_query' : surface === 'amazon' ? 'k' : surface === 'instagram_popular' ? 'keyword' : surface === 'instagram_profile' ? 'profile_id' : 'q';
    if (surface === 'instagram_profile' && !/^[A-Za-z0-9._]{1,30}$/.test(query)) throw new ServiceUnavailableException('Instagram profile search requires a public username');
    params.set(queryKey, query); if (surface !== 'instagram_profile') { params.set('gl', options.country ?? 'in'); params.set('hl', options.language ?? 'en'); }
    if (surface === 'amazon') params.set('amazon_domain', 'amazon.in');
    if (surface === 'google_news') params.set('tbm', 'nws');
    const timeoutMs = options.timeoutMs ?? Number(this.config.get('HTTP_TIMEOUT_MS') ?? 15000);
    let response: Response;
    try {
      response = await resilientFetch('serpapi', `https://serpapi.com/search.json?${params}`, { signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`SerpApi request failed for ${surface} query "${query}": ${detail}`);
      throw error;
    }
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      this.logger.error(`SerpApi HTTP ${response.status} for ${surface} query "${query}": ${detail}`);
      if (response.status === 429 || response.status >= 500) throw new ServiceUnavailableException(`SerpApi transient HTTP ${response.status}: ${detail}`);
      throw new ServiceUnavailableException(`SerpApi request rejected with HTTP ${response.status}: ${detail}`);
    }
    const payload = await safeJson<RecordValue>(response);
    if (typeof payload.error === 'string') throw new ServiceUnavailableException(`SerpApi error: ${payload.error.slice(0, 240)}`);
    const rows = this.rows(surface, payload);
    const contentType = surface === 'amazon' ? 'commerce_search_result' : surface === 'youtube' ? 'video_search_result' : surface.startsWith('instagram_') ? 'public_instagram_result' : 'search_result';
    const results = rows.flatMap((row) => {
      const shortcode = typeof row.shortcode === 'string' ? row.shortcode : undefined;
      const owner = row.owner && typeof row.owner === 'object' ? row.owner as RecordValue : undefined;
      const username = typeof owner?.username === 'string' ? owner.username : query;
      const sourceUrl = typeof row.link === 'string' ? row.link : typeof row.url === 'string' ? row.url : shortcode ? `https://www.instagram.com/p/${shortcode}/` : surface === 'instagram_profile' ? `https://www.instagram.com/${username}/` : undefined;
      const title = typeof row.title === 'string' ? row.title : typeof row.name === 'string' ? row.name : typeof row.full_name === 'string' ? row.full_name : surface.startsWith('instagram_') ? `${username} public Instagram post` : undefined;
      if (!sourceUrl || !title) return [];
      const canonicalUrl = normalizeSearchResultUrl(sourceUrl); if (!canonicalUrl) return [];
      const host = new URL(canonicalUrl).hostname.toLowerCase();
      if (host === 'google.com' || host.endsWith('.google.com')) return [];
      const sourcePlatform = surface === 'google' || surface === 'bing' || surface === 'google_news'
        ? host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it' || host.endsWith('.redd.it') ? 'reddit'
          : host === 'quora.com' || host.endsWith('.quora.com') ? 'quora'
            : host === 'instagram.com' || host.endsWith('.instagram.com') ? 'instagram'
              : surface === 'google_news' ? 'news' : 'web'
        : surface.startsWith('instagram_') ? 'instagram' : surface;
      const rawDate = row.date ?? row.published_date;
      const parsedDate = typeof rawDate === 'string' ? new Date(rawDate) : undefined;
      const externalId = typeof row.asin === 'string' ? row.asin : typeof row.id === 'string' ? row.id : shortcode;
      const captions = Array.isArray(row.media_captions) ? row.media_captions.filter((value): value is string => typeof value === 'string').join(' ') : undefined;
      const snippet = typeof row.snippet === 'string' ? row.snippet : typeof row.description === 'string' ? row.description : typeof row.caption === 'string' ? row.caption : captions;
      const sourceUrlWithPostSlash = shortcode ? canonicalUrl.replace(/\/?$/, '/') : canonicalUrl;
      return [{ sourcePlatform, provider: 'serpapi', collectionMethod: surface, sourceUrl: sourceUrlWithPostSlash, canonicalUrl: sourceUrlWithPostSlash, externalId, title, snippet, keyword: query, contentType: contentType as NormalizedSourceResult['contentType'], publishedAt: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined, metadata: { engine: surface, position: row.position, dataNature: surface === 'amazon' ? 'product_listing' : surface === 'youtube' ? 'video_search_no_comments' : surface === 'instagram_popular' ? 'instagram_popular_results' : surface === 'instagram_profile' ? 'public_profile_posts_first_page' : undefined } }];
    }).slice(0, Math.min(Math.max(options.limit ?? 10, 1), 100));
    this.logger.log(`SerpApi ${surface} query "${query}" returned ${rows.length} raw and ${results.length} normalized results`);
    return results;
  }
  private rows(surface: SerpSurface, payload: RecordValue): RecordValue[] {
    if (surface === 'instagram_profile') {
      const profile = payload.profile_results;
      if (profile === undefined) return [];
      if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new ServiceUnavailableException('SerpApi Instagram profile response was invalid');
      const posts = (profile as RecordValue).posts;
      if (posts === undefined) return [];
      if (!Array.isArray(posts)) throw new ServiceUnavailableException('SerpApi Instagram profile posts were invalid');
      return posts.filter((row): row is RecordValue => Boolean(row) && typeof row === 'object' && !Array.isArray(row));
    }
    const key = surface === 'youtube' ? 'video_results' : surface === 'google_news' ? 'news_results' : surface === 'instagram_popular' ? 'popular_results' : 'organic_results';
    const rows = payload[key];
    if (rows === undefined) return [];
    if (!Array.isArray(rows)) throw new ServiceUnavailableException(`SerpApi ${surface} result shape was invalid`);
    return rows.filter((row): row is RecordValue => Boolean(row) && typeof row === 'object' && !Array.isArray(row));
  }
}
