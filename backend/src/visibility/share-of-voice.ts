export type BenchmarkAnswer = { valid: boolean; brandsMentioned: string[] };
export type BrandVisibility = { brand: string; answersMentioning: number; totalValidAnswers: number; shareOfVoice: number };
export function calculateShareOfVoice(answers: BenchmarkAnswer[], brands: string[]): BrandVisibility[] {
  const valid = answers.filter((answer) => answer.valid);
  const denominator = valid.length;
  return brands.map((brand) => {
    const normalized = brand.trim().toLocaleLowerCase('en');
    const answersMentioning = valid.filter((answer) => new Set(answer.brandsMentioned.map((item) => item.trim().toLocaleLowerCase('en'))).has(normalized)).length;
    return { brand, answersMentioning, totalValidAnswers: denominator, shareOfVoice: denominator ? answersMentioning / denominator * 100 : 0 };
  });
}
