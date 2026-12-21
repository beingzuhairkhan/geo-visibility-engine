import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { LlmFallbackService } from './llm-fallback.service';

describe('LlmFallbackService', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('uses Groq first and retries the task with Sarvam after a Groq failure', async () => {
    const fetch = jest.fn<typeof global.fetch>()
      .mockResolvedValueOnce(new Response('invalid request', { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { content: 'sarvam response' } }],
      })));
    global.fetch = fetch;
    const service = new LlmFallbackService(new ConfigService({
      GROQ_API_KEY: 'groq-test-key',
      SARVAM_API_KEY: 'sarvam-test-key',
      GROQ_MODEL: 'groq-test-model',
      SARVAM_MODEL: 'sarvam-test-model',
    }));

    const result = await service.complete('draft', [], (content) => content, { temperature: 0 });

    expect(result).toMatchObject({ provider: 'sarvam', model: 'sarvam-test-model', value: 'sarvam response' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][0]).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(fetch.mock.calls[1][0]).toBe('https://api.sarvam.ai/v1/chat/completions');
  });
});
