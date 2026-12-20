import { contentHash, normalizeUrl, stableSignalKey } from './identity';

describe('signal identity normalization', () => {
  it('removes tracking parameters and fragments while preserving meaningful parameters', () => {
    expect(normalizeUrl('HTTP://Example.com/product?id=42&utm_source=mail#details')).toBe('https://example.com/product?id=42');
  });
  it('keeps distinct product identifiers distinct', () => {
    expect(normalizeUrl('https://shop.example/p?id=1')).not.toBe(normalizeUrl('https://shop.example/p?id=2'));
  });
  it('rejects unsafe schemes and URLs containing credentials', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBeUndefined();
    expect(normalizeUrl('https://user:pass@example.com/path')).toBeUndefined();
  });
  it('hashes equivalent whitespace, entities and unicode consistently', () => {
    expect(contentHash('Hair&nbsp;care', undefined, 'A\u030A   serum')).toBe(contentHash('hair care', undefined, 'Å serum'));
  });
  it('uses platform and stable external identity for idempotent keys', () => {
    expect(stableSignalKey('reddit', 'post-1')).toBe(stableSignalKey('REDDIT', 'post-1'));
    expect(stableSignalKey('reddit', 'post-1')).not.toBe(stableSignalKey('quora', 'post-1'));
  });
});
