import { ConfigService } from '@nestjs/config';
import { SerpApiProvider } from './serpapi.provider';

describe('SerpApiProvider', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });
  it('maps Google organic results and keeps the provider distinct from the source platform', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ organic_results: [{ title: 'Hair question', link: 'https://reddit.com/r/example/post?utm_source=x', snippet: 'Public indexed snippet', position: 2 }] }) }) as jest.Mock;
    const provider = new SerpApiProvider(new ConfigService({ SERPAPI_API_KEY: 'test' }));
    const rows = await provider.search('google', 'hair fall');
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ provider: 'serpapi', sourcePlatform: 'reddit', collectionMethod: 'google', canonicalUrl: 'https://reddit.com/r/example/post', title: 'Hair question' });
  });
  it('rejects malformed result arrays instead of silently saving bad records', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ organic_results: {} }) }) as jest.Mock;
    const provider = new SerpApiProvider(new ConfigService({ SERPAPI_API_KEY: 'test' }));
    await expect(provider.search('google', 'hair fall')).rejects.toThrow('result shape was invalid');
  });
  it('fails closed when credentials are missing', async () => {
    const provider = new SerpApiProvider(new ConfigService({}));
    await expect(provider.search('bing', 'hair fall')).rejects.toThrow('not configured');
  });
  it('normalizes public Instagram profile posts with their supported source method', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ profile_results: { username: 'pilgrim', posts: [{ id: 'post-1', shortcode: 'abc123', media_captions: ['Public caption'] }] } }) }) as jest.Mock;
    const provider = new SerpApiProvider(new ConfigService({ SERPAPI_API_KEY: 'test' }));
    const rows = await provider.search('instagram_profile', 'pilgrim');
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ sourcePlatform: 'instagram', collectionMethod: 'instagram_profile', sourceUrl: 'https://www.instagram.com/p/abc123/', externalId: 'post-1', snippet: 'Public caption' });
  });
});
