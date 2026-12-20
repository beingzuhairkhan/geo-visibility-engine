export interface SearchOptions { limit?: number; country?: string; language?: string; timeoutMs?: number }
export interface NormalizedSourceResult {
  sourcePlatform: string;
  provider: string;
  collectionMethod: string;
  sourceUrl: string;
  canonicalUrl: string;
  externalId?: string;
  title?: string;
  snippet?: string;
  keyword: string;
  contentType: 'indexed_search_result';
  publishedAt?: Date;
  metadata: Record<string, unknown>;
}
export interface DataProvider {
  readonly source: string;
  readonly provider: string;
  search(query: string, options?: SearchOptions): Promise<NormalizedSourceResult[]>;
}
