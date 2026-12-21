export type BenchmarkAnswer = { valid: boolean; brandsMentioned: string[] };
export type BrandVisibility = { brand: string; answersMentioning: number; totalValidAnswers: number; shareOfVoice: number };
export function normalizeBrandName(value: string) {
  const normalized = value.normalize('NFKC').toLocaleLowerCase('en').replace(/[^a-z0-9]+/g, ' ').trim();
  if (/^mama\s*earth$/.test(normalized)) return 'mamaearth';
  if (/^(the\s*)?derma(co| co)$/.test(normalized) || normalized === 'the dermaco') return 'the derma co';
  if (/^minimalist(?: skincare| science)?$/.test(normalized)) return 'minimalist';
  if (/^wow(?: skin(?: science|care)?| skincare)?$/.test(normalized)) return 'wow skin science';
  if (/^plum(?: goodness)?$/.test(normalized)) return 'plum';
  return normalized;
}
export function calculateShareOfVoice(answers: BenchmarkAnswer[], brands: string[]): BrandVisibility[] {
  const valid = answers.filter((answer) => answer.valid);
  const denominator = valid.length;
  return brands.map((brand) => {
    const normalized = normalizeBrandName(brand);
    const answersMentioning = valid.filter((answer) => new Set(answer.brandsMentioned.map(normalizeBrandName)).has(normalized)).length;
    return { brand, answersMentioning, totalValidAnswers: denominator, shareOfVoice: denominator ? answersMentioning / denominator * 100 : 0 };
  });
}
