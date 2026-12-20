import { calculateShareOfVoice } from './share-of-voice';

describe('share of voice', () => {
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
