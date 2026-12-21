import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { SerperIndexedSearchProvider } from './serper.provider';

describe('SerperIndexedSearchProvider', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('keeps only direct links for a site-restricted query', async () => {
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      organic: [
        { title: 'Wrapped result', link: 'https://www.google.com/goto?url=encoded' },
        { title: 'Reddit question', link: 'https://www.reddit.com/r/haircare/comments/abc/question/' },
        { title: 'Other site', link: 'https://example.com/question' },
      ],
    })));

    const provider = new SerperIndexedSearchProvider(new ConfigService({ SERPER_API_KEY: 'test' }));
    const results = await provider.search('site:reddit.com hair fall question');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      sourcePlatform: 'reddit',
      sourceUrl: 'https://www.reddit.com/r/haircare/comments/abc/question',
    });
  });

  it('unwraps Google result links to the original Reddit thread URL', async () => {
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      organic: [{
        title: 'Reddit hair-fall question',
        link: 'https://www.google.com/url?q=https%3A%2F%2Fwww.reddit.com%2Fr%2Fhaircare%2Fcomments%2Fabc%2Fquestion%2F',
      }],
    })));
    const provider = new SerperIndexedSearchProvider(new ConfigService({ SERPER_API_KEY: 'test' }));
    await expect(provider.search('site:reddit.com hair fall question')).resolves.toMatchObject([
      {
        sourcePlatform: 'reddit',
        sourceUrl: 'https://www.reddit.com/r/haircare/comments/abc/question',
        canonicalUrl: 'https://www.reddit.com/r/haircare/comments/abc/question',
      },
    ]);
  });
});
