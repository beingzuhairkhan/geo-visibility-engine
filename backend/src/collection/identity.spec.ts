import { contentHash, isNearDuplicate, normalizeSearchResultUrl, normalizeUrl, stableSignalKey } from './identity';

describe('signal identity normalization', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['empty', ''],
    ['whitespace', '   '],
    ['FTP', 'ftp://example.com/a'],
    ['javascript', 'javascript:alert(1)'],
    ['data', 'data:text/plain,hello'],
    ['credentials', 'https://user:pass@example.com/a'],
    ['invalid host', 'https://bad host/a'],
  ])('rejects unsafe or empty URL input: %s', (_name, input) => {
    expect(normalizeUrl(input)).toBeUndefined();
  });

  it.each([
    ['HTTP upgrades and normalizes host', 'http://EXAMPLE.com/a', 'https://example.com/a'],
    ['removes case-insensitive tracking keys', 'https://example.com/a?UTM_source=x&FBCLID=y&keep=1', 'https://example.com/a?keep=1'],
    ['retains non-tracking parameters', 'https://example.com/a?referral=x&source=y', 'https://example.com/a?referral=x&source=y'],
    ['sorts keys while preserving repeated values', 'https://example.com/a?z=1&a=2&a=1', 'https://example.com/a?a=2&a=1&z=1'],
    ['normalizes root path and default port', 'https://EXAMPLE.com:443/', 'https://example.com/'],
    ['collapses repeated path slashes', 'https://example.com//a///b//', 'https://example.com/a/b'],
  ])('normalizes URL edge case: %s', (_name, input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it.each([
    ['case', 'Hair Fall', 'hair fall'],
    ['whitespace', 'hair \n fall', 'hair fall'],
    ['compatibility unicode', 'Ｆｕｌｌｗｉｄｔｈ', 'fullwidth'],
    ['HTML entities', 'A&nbsp;B &amp; C', 'a b & c'],
    ['non-breaking spaces', 'A\u00a0B', 'a b'],
  ])('normalizes content hash input: %s', (_name, left, right) => {
    expect(contentHash(left)).toBe(contentHash(right));
  });

  it('uses the same hash for absent and blank fields', () => {
    expect(contentHash()).toBe(contentHash('  ', '', undefined));
  });

  it('keeps content field boundaries significant', () => {
    expect(contentHash('title', 'body')).not.toBe(contentHash('body', 'title'));
  });

  it('distinguishes content supplied in different fields', () => {
    expect(contentHash('phrase')).not.toBe(contentHash(undefined, undefined, 'phrase'));
  });

  it('uses a stable identity when all optional identifiers are absent', () => {
    expect(stableSignalKey('web')).toBe(stableSignalKey('WEB'));
  });

  it('matches substantive excerpts with small wording changes', () => {
    const original = 'Hair fall can increase after stress and illness, and a gentle routine with regular meals may support healthy growth over time.';
    const edited = 'Hair fall can increase after stress or illness, and a gentle routine with regular meals may support healthy growth over time.';
    expect(isNearDuplicate(original, edited)).toBe(true);
  });

  it('does not match short excerpts', () => {
    expect(isNearDuplicate('Use a gentle shampoo', 'Try a mild cleanser')).toBe(false);
  });

  it('does not match unrelated substantive excerpts', () => {
    expect(isNearDuplicate(
      'Choosing a daily sunscreen requires broad spectrum protection, a comfortable texture, and consistent application throughout the day.',
      'A balanced meal can include seasonal vegetables, grains, protein, and enough water to maintain a varied diet.',
    )).toBe(false);
  });

  it('ignores repeated words when calculating excerpt overlap', () => {
    const text = 'Hair fall care routine supports healthy hair growth through gentle cleansing, balanced nutrition, and regular scalp care.';
    expect(isNearDuplicate(`${text} hair hair hair hair`, text)).toBe(true);
  });

  it('removes fragments, tracking parameters, and default ports while sorting retained query keys', () => {
    expect(normalizeUrl('http://Example.com:80/a/?utm_source=x&z=2&fbclid=abc&a=1#part'))
      .toBe('https://example.com/a?a=1&z=2');
  });

  it('treats repeated tracked URLs as the same canonical URL', () => {
    expect(normalizeUrl('https://example.com/post?utm_campaign=spring'))
      .toBe(normalizeUrl('https://example.com/post'));
  });

  it('unwraps Google result redirects to the direct discussion URL', () => {
    expect(normalizeSearchResultUrl('https://www.google.com/url?q=https%3A%2F%2Fwww.reddit.com%2Fr%2Fhaircare%2Fcomments%2Fabc%2F'))
      .toBe('https://www.reddit.com/r/haircare/comments/abc');
    expect(normalizeSearchResultUrl('https://www.google.co.in/url?url=https%3A%2F%2Fwww.quora.com%2Fhair-fall'))
      .toBe('https://www.quora.com/hair-fall');
    expect(normalizeSearchResultUrl('https://www.google.com/goto?url=opaque')).toBeUndefined();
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
