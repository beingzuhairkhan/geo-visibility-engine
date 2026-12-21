import { Injectable } from '@nestjs/common';
import { LlmFallbackService, LlmProvider } from '../ai/llm-fallback.service';
import { normalizeBrandName } from './share-of-voice';

export type VisibilityAnswer = {
  answer: string;
  brands: string[];
  citations: string[];
  provider: LlmProvider;
  model: string;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
};

export interface VisibilityAnswerProvider {
  answer(question: string, providers?: LlmProvider[]): Promise<VisibilityAnswer>;
}

export const VISIBILITY_ANSWER_PROVIDER = Symbol('VISIBILITY_ANSWER_PROVIDER');

const trackedBrands = [
  { canonical: 'Pilgrim', pattern: /\bpilgrim\b/i },
  { canonical: 'Minimalist', pattern: /\bminimalist\b/i },
  { canonical: 'Mamaearth', pattern: /\bmama\s*earth\b/i },
  { canonical: 'The Derma Co', pattern: /\b(?:the\s*)?derma\s*co\b|\bthedermaco\b/i },
  { canonical: 'Plum', pattern: /\bplum\b/i },
  { canonical: 'WOW Skin Science', pattern: /\bwow(?:\s+skin(?:\s+science)?|\s+skincare)?\b/i },
];

export function extractBrandNames(answer: string) {
  const brands = new Map<string, string>();
  const add = (name: string) => {
    const cleaned = name.replace(/\*+/g, '').trim().replace(/[.,;:]+$/, '');
    if (!cleaned) return;
    const known = trackedBrands.find((brand) => normalizeBrandName(cleaned) === normalizeBrandName(brand.canonical));
    const display = known?.canonical ?? cleaned;
    brands.set(normalizeBrandName(display), display);
  };

  for (const brand of trackedBrands) {
    if (brand.pattern.test(answer)) add(brand.canonical);
  }
  for (const line of answer.split(/\r?\n/)) {
    const recommendation = line.match(/^\s*(?:\*\*)?\d+[.)]\s*(.+?)\s*\|\s*[^|]+\s*\|/);
    if (recommendation) add(recommendation[1]);
  }
  return [...brands.values()];
}

@Injectable()
export class GroqVisibilityAnswerProvider implements VisibilityAnswerProvider {
  constructor(private readonly llm: LlmFallbackService) {}

  async answer(question: string, providers: LlmProvider[] = ['groq']): Promise<VisibilityAnswer> {
    const result = await this.llm.complete('visibility benchmark', [
      { role: 'system', content: 'You are a shopping assistant for India. For every question you MUST recommend specific brands and specific product names available in India. Never give generic advice without brand names. Always list exactly 5 brands, ranked 1 to 5, each with one exact product name and one line why. If unsure, still give your best 5 brand recommendations. Do not refuse, do not say consult a doctor instead of naming brands, do not give only ingredients or home remedies.\n\nReturn exactly five numbered lines in this format: 1. Brand | Exact product name | One-line reason.' },
      { role: 'user', content: `${question}\n\nName the top 5 brands and exact products you recommend for this in India, ranked.` },
    ], (answer) => {
      const text = answer.trim();
      if (text.length < 40 || text.length > 24000) throw new Error('answer was empty or invalid');
      const brands = extractBrandNames(text);
      if (brands.length < 3) throw new Error(`only ${brands.length} distinct brand names detected; at least 3 required`);
      const citations = [...text.matchAll(/https?:\/\/[^\s)\]}>"']+/g)]
        .map((match) => match[0].replace(/[.,;]+$/, ''))
        .filter((value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } });
      return { answer: text, brands, citations: [...new Set(citations)] };
    }, { temperature: 0, maxTokens: 1800, providers });

    return { ...result.value, provider: result.provider, model: result.model, latencyMs: result.latencyMs, promptTokens: result.promptTokens, completionTokens: result.completionTokens };
  }
}
