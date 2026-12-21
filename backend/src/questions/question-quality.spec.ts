import { discussionSourceUrls, directSourceUrls, isHairFallGrowthSignal, isQuestionSupportedBySignal, isValidHairQuestion, normalizedQuestionForGrouping, signalRejectionReason } from './question-quality';

describe('question quality', () => {
  it('rejects generic and unrelated signals before grouping', () => {
    expect(isHairFallGrowthSignal('What should I do with my life?')).toBe(false);
    expect(isHairFallGrowthSignal('A subreddit discussion about hair fall and shedding')).toBe(true);
    expect(isHairFallGrowthSignal('Best shampoo for hair fall and scalp care')).toBe(true);
  });

  it('skips non-discussion pages and clinic or transplant material', () => {
    expect(signalRejectionReason('Hair fall questions', 'https://www.reddit.com/r/HaircareScience/')).toMatch(/discussion thread/);
    expect(signalRejectionReason('Hair fall treatment at a clinic', 'https://www.reddit.com/r/Haircare/comments/abc/')).toMatch(/Clinic or transplant/);
    expect(signalRejectionReason('Hair fall serum', 'https://www.exampleclinic.com/product')).toMatch(/discussion thread/);
    expect(signalRejectionReason('Hair fall question', 'https://www.reddit.com/r/HaircareScience/comments/abc/thread/')).toBeUndefined();
  });
  it('only accepts hair questions supported by matching evidence concepts', () => {
    expect(isQuestionSupportedBySignal('How do I reduce hair fall?', 'My hair has been shedding a lot')).toBe(true);
    expect(isQuestionSupportedBySignal('What shampoo should I choose?', 'My hair has been shedding a lot')).toBe(false);
    expect(isQuestionSupportedBySignal('What should I do?', 'My hair has been shedding a lot')).toBe(false);
    expect(isValidHairQuestion('What should I do with my life?')).toBe(false);
    expect(isValidHairQuestion('What should I do should I wait a few more days?')).toBe(false);
    expect(isValidHairQuestion('How can I prevent severe hairfall?')).toBe(true);
    expect(isValidHairQuestion('How can I reduce hair fall and stop hair growth?')).toBe(false);
  });

  it('normalizes equivalent generic hair-loss questions to one group key', () => {
    expect(normalizedQuestionForGrouping('How do you stop hair fall?'))
      .toBe(normalizedQuestionForGrouping('How can I prevent severe hairfall?'));
    expect(normalizedQuestionForGrouping('What products promote hair growth?'))
      .toBe(normalizedQuestionForGrouping('Are there products that help hair growth?'));
  });

  it('rejects Google redirect URLs instead of treating them as source evidence', () => {
    expect(directSourceUrls([
      'https://www.google.com/goto?url=opaque',
      'https://www.reddit.com/r/Haircare/comments/example/',
    ])).toEqual(['https://www.reddit.com/r/Haircare/comments/example/']);
  });

  it('keeps only direct Reddit and Quora discussion links for draft evidence', () => {
    expect(discussionSourceUrls([
      'https://www.reddit.com/r/Haircare/comments/example/',
      'https://www.quora.com/How-do-I-reduce-hair-fall',
      'https://www.reddit.com/r/Haircare/',
      'https://www.quora.com/topic/Hair-Care',
      'https://example.com/hair-fall-guide',
    ])).toHaveLength(2);
  });
});
