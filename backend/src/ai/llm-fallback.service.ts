import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resilientFetch, safeJson } from '../data-sources/resilient-fetch';

export type LlmProvider = 'groq' | 'sarvam';
export type LlmMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type LlmCompletion<T> = {
  value: T;
  provider: LlmProvider;
  model: string;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
};

type CompletionOptions = {
  temperature: number;
  responseFormat?: { type: 'json_object' };
  maxTokens?: number;
  providers?: LlmProvider[];
};

type CompletionPayload = {
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

@Injectable()
export class LlmFallbackService {
  private readonly logger = new Logger(LlmFallbackService.name);

  constructor(private readonly config: ConfigService) {}

  isConfigured(provider: LlmProvider) {
    return provider === 'groq'
      ? Boolean(this.config.get<string>('GROQ_API_KEY'))
      : Boolean(this.config.get<string>('SARVAM_API_KEY'));
  }

  model(provider: LlmProvider) {
    return provider === 'groq'
      ? this.config.get<string>('GROQ_MODEL') ?? 'llama-3.3-70b-versatile'
      : this.config.get<string>('SARVAM_MODEL') ?? 'sarvam-105b';
  }

  async complete<T>(
    task: string,
    messages: LlmMessage[],
    validate: (content: string) => T,
    options: CompletionOptions,
  ): Promise<LlmCompletion<T>> {
    const failures: string[] = [];
    for (const provider of options.providers ?? ['groq', 'sarvam']) {
      const key = provider === 'groq'
        ? this.config.get<string>('GROQ_API_KEY')
        : this.config.get<string>('SARVAM_API_KEY');
      if (!key) {
        const failure = `${provider}: API key is not configured`;
        failures.push(failure);
        this.logger.warn(`${task}: ${failure}`);
        continue;
      }

      const model = this.model(provider);
      const startedAt = Date.now();
      try {
        const headers: Record<string, string> = { 'content-type': 'application/json' };
        let url: string;
        if (provider === 'groq') {
          url = 'https://api.groq.com/openai/v1/chat/completions';
          headers.authorization = `Bearer ${key}`;
        } else {
          url = 'https://api.sarvam.ai/v1/chat/completions';
          headers.authorization = `Bearer ${key}`;
          headers['api-subscription-key'] = key;
        }

        const response = await resilientFetch(provider, url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            messages,
            temperature: options.temperature,
            ...(options.responseFormat ? { response_format: options.responseFormat } : {}),
            ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
          }),
          signal: AbortSignal.timeout(Number(this.config.get('GROQ_TIMEOUT_MS') ?? 120000)),
        });
        if (!response.ok) {
          const detail = (await response.text()).slice(0, 300);
          throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
        }

        const payload = await safeJson<CompletionPayload>(response);
        const content = payload.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || content.length > 30000) {
          throw new Error('response content was empty, invalid, or oversized');
        }
        const value = validate(content);
        return {
          value,
          provider,
          model,
          latencyMs: Date.now() - startedAt,
          promptTokens: payload.usage?.prompt_tokens,
          completionTokens: payload.usage?.completion_tokens,
        };
      } catch (error) {
        const failure = `${provider} (${model}): ${error instanceof Error ? error.message : String(error)}`;
        failures.push(failure);
        this.logger.error(`${task}: ${failure}`);
      }
    }

    throw new ServiceUnavailableException(`${task} failed on all configured providers: ${failures.join('; ')}`);
  }
}
