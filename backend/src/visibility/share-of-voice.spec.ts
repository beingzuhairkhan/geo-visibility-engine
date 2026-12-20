import { calculateShareOfVoice } from './share-of-voice';
describe('calculateShareOfVoice', () => {
  it('counts each brand at most once per valid answer and excludes failed answers', () => {
    const results = calculateShareOfVoice([{ valid: true, brandsMentioned: ['Pilgrim', 'Pilgrim'] }, { valid: false, brandsMentioned: [] }, { valid: true, brandsMentioned: ['Minimalist'] }], ['Pilgrim', 'Minimalist']);
    expect(results).toEqual([{ brand: 'Pilgrim', answersMentioning: 1, totalValidAnswers: 2, shareOfVoice: 50 }, { brand: 'Minimalist', answersMentioning: 1, totalValidAnswers: 2, shareOfVoice: 50 }]);
  });
  it('does not treat failed answers as negative mentions', () => { expect(calculateShareOfVoice([{ valid: false, brandsMentioned: [] }], ['Pilgrim'])).toEqual([{ brand: 'Pilgrim', answersMentioning: 0, totalValidAnswers: 0, shareOfVoice: 0 }]); });
});
