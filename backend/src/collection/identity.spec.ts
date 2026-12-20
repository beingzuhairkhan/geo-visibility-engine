import { contentHash, normalizeUrl, stableSignalKey } from './identity';

describe('signal identity normalization', () => {
  it('removes fragments, tracking parameters, and default ports while sorting retained query keys', () => {
    expect(normalizeUrl('http://Example.com:80/a/?utm_source=x&z=2&fbclid=abc&a=1#part'))
      .toBe('https://example.com/a?a=1&z=2');
  });

  it('treats repeated tracked URLs as the same canonical URL', () => {
    expect(normalizeUrl('https://example.com/post?utm_campaign=spring'))
      .toBe(normalizeUrl('https://example.com/post'));
  });

  it('rejects unsafe schemes and embedded credentials', () => {
    expect(normalizeUrl('file:///etc/passwd')).toBeUndefined();
    expect(normalizeUrl('https://user:password@example.com/post')).toBeUndefined();
  });

  it('normalizes unicode and whitespace before hashing content', () => {
    expect(contentHash('  Hair\u00a0Fall ', undefined, 'Question'))
      .toBe(contentHash('hair fall', undefined, 'question'));
  });

  it('uses provider external ids as stable source-scoped identity', () => {
    expect(stableSignalKey('reddit', 'abc')).toBe(stableSignalKey('REDDIT', 'abc'));
    expect(stableSignalKey('reddit', 'abc')).not.toBe(stableSignalKey('quora', 'abc'));
  });

  it('falls back from external id to canonical URL and then to content fingerprint', () => {
    expect(stableSignalKey('web', undefined, 'https://example.com/a?utm_source=x'))
      .toBe(stableSignalKey('web', undefined, 'https://example.com/a'));
    expect(stableSignalKey('web', undefined, undefined, 'fingerprint'))
      .toBe(stableSignalKey('web', undefined, undefined, 'fingerprint'));
  });
});
