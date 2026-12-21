import { Injectable } from '@nestjs/common';
import { LlmFallbackService, LlmProvider } from '../ai/llm-fallback.service';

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

@Injectable()
export class GroqVisibilityAnswerProvider implements VisibilityAnswerProvider {
  private readonly brands = ['Pilgrim', 'Minimalist', 'Mamaearth', 'The Derma Co', 'Plum', 'WOW Skin Science'];

  constructor(private readonly llm: LlmFallbackService) {}

  async answer(question: string, providers: LlmProvider[] = ['groq', 'sarvam']): Promise<VisibilityAnswer> {
    const result = await this.llm.complete('visibility benchmark', [
      { role: 'system', content: 'Answer the buyer question neutrally. Do not claim to represent ChatGPT, Gemini, Perplexity, or another assistant. Do not invent citations. Include only exact URLs you know; omit citations when unsure.' },
      { role: 'user', content: question },
    ], (answer) => {
      const text = answer.trim();
      if (text.length < 40 || text.length > 24000) throw new Error('answer was empty or invalid');
      const brands = this.brands.filter((brand) => new RegExp(`\\b${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
      const citations = [...text.matchAll(/https?:\/\/[^\s)\]}>"']+/g)]
        .map((match) => match[0].replace(/[.,;]+$/, ''))
        .filter((value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } });
      return { answer: text, brands, citations: [...new Set(citations)] };
    }, { temperature: 0, maxTokens: 1800, providers });

    return { ...result.value, provider: result.provider, model: result.model, latencyMs: result.latencyMs, promptTokens: result.promptTokens, completionTokens: result.completionTokens };
  }
}
