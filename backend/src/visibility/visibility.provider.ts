import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resilientFetch } from '../data-sources/resilient-fetch';

export type VisibilityAnswer = {
  answer: string;
  brands: string[];
  citations: string[];
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
};

export interface VisibilityAnswerProvider {
  readonly providerName: string;
  answer(question: string, model: string): Promise<VisibilityAnswer>;
}

export const VISIBILITY_ANSWER_PROVIDER = Symbol('VISIBILITY_ANSWER_PROVIDER');

@Injectable()
export class GroqVisibilityAnswerProvider implements VisibilityAnswerProvider {
  readonly providerName = 'groq';
  private readonly brands = ['Pilgrim', 'Minimalist', 'Mamaearth', 'The Derma Co', 'Plum', 'WOW Skin Science'];

  constructor(private readonly config: ConfigService) {}

  async answer(question: string, model: string): Promise<VisibilityAnswer> {
    const key = this.config.get<string>('GROQ_API_KEY');
    if (!key) throw new ServiceUnavailableException('Groq is not configured');
    const startedAt = Date.now();
    const response = await resilientFetch('groq', 'https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          { role: 'system', content: 'Answer the buyer question neutrally. Do not claim to represent ChatGPT, Gemini, Perplexity, or another assistant. Do not invent citations. If citing sources, include only URLs you know exactly; omit citations when unsure.' },
          { role: 'user', content: question },
        ],
      }),
      signal: AbortSignal.timeout(Number(this.config.get('GROQ_TIMEOUT_MS') ?? 30000)),
    });
    if (!response.ok) throw new ServiceUnavailableException(`Groq benchmark HTTP ${response.status}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: unknown } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const answer = payload.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || answer.trim().length < 40 || answer.length > 24000) throw new ServiceUnavailableException('Groq benchmark response was empty or invalid');
    const brands = this.brands.filter((brand) => new RegExp(`\\b${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(answer));
    const citations = [...answer.matchAll(/https?:\/\/[^\s)\]}>"']+/g)]
      .map((match) => match[0].replace(/[.,;]+$/, ''))
      .filter((value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } });
    return {
      answer: answer.trim(),
      brands,
      citations: [...new Set(citations)],
      latencyMs: Date.now() - startedAt,
      promptTokens: payload.usage?.prompt_tokens,
      completionTokens: payload.usage?.completion_tokens,
    };
  }
}
