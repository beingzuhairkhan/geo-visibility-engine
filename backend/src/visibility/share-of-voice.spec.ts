import { calculateShareOfVoice, normalizeBrandName } from './share-of-voice';

describe('share of voice', () => {
  it('normalizes brand name variants without counting duplicate names twice', () => {
    expect(normalizeBrandName('TheDermaCo')).toBe('the derma co');
    expect(normalizeBrandName('WOW Skin Science')).toBe('wow skin science');
    const result = calculateShareOfVoice([
      { valid: true, brandsMentioned: ['TheDermaCo', 'The Derma Co', 'WOW Skin'] },
    ], ['The Derma Co', 'WOW Skin Science']);
    expect(result[0].answersMentioning).toBe(1);
    expect(result[1].answersMentioning).toBe(1);
  });
  it.each([
    ['trims configured brand names', ' Pilgrim ', [['pilgrim']], 1],
    ['trims and folds answer brand names', 'Pilgrim', [[' PILGRIM ']], 1],
    ['does not count empty valid answers as mentions', 'Pilgrim', [[]], 0],
    ['retains duplicate configured brand rows', 'Pilgrim', [['Pilgrim']], 1],
    ['ignores case-mismatched whitespace-only brands', 'Pilgrim', [['   ']], 0],
  ])('handles brand edge case: %s', (_name, brand, mentions, count) => {
    const result = calculateShareOfVoice(
      (mentions as string[][]).map((brandsMentioned) => ({ valid: true, brandsMentioned })),
      [brand as string],
    );
    expect(result[0].answersMentioning).toBe(count);
  });

  it('counts each brand at most once per valid answer and ignores invalid answers', () => {
    const result = calculateShareOfVoice([
      { valid: true, brandsMentioned: ['Pilgrim', 'Pilgrim', 'plum'] },
      { valid: true, brandsMentioned: ['PILGRIM'] },
      { valid: false, brandsMentioned: ['Plum'] },
    ], ['Pilgrim', 'Plum']);
    expect(result).toEqual([
      { brand: 'Pilgrim', answersMentioning: 2, totalValidAnswers: 2, shareOfVoice: 100 },
      { brand: 'Plum', answersMentioning: 1, totalValidAnswers: 2, shareOfVoice: 50 },
    ]);
  });

  it('returns zero shares when no valid benchmark answer exists', () => {
    expect(calculateShareOfVoice([{ valid: false, brandsMentioned: ['Pilgrim'] }], ['Pilgrim']))
      .toEqual([{ brand: 'Pilgrim', answersMentioning: 0, totalValidAnswers: 0, shareOfVoice: 0 }]);
  });

  it('returns zero rows when no brands are configured', () => {
    expect(calculateShareOfVoice([{ valid: true, brandsMentioned: [] }], [])).toEqual([]);
  });
});
