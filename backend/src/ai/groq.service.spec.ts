import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { GroqService } from './groq.service';
import { LlmFallbackService } from './llm-fallback.service';

describe('GroqService signal validation', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });
  it('validates and returns structured JSON from the configured model', async () => {
    const value = { questions: ['How do I choose a shampoo for hair fall?'], topic: 'hair care', subtopic: 'shampoo', brands: [], products: [], sentiment: 'neutral', painPoints: ['Concern about breakage'], purchaseIntent: 0.2, informationalIntent: 0.8 };
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] })));
    const config = new ConfigService({ GROQ_API_KEY: 'test-key', GROQ_MODEL: 'model-x' });
    const service = new GroqService(new LlmFallbackService(config));
    const result = await service.analyzeSignal({ title: 'Hair fall shampoo question', snippet: 'How do I choose a shampoo for hair fall?' });
    expect(result.model).toBe('model-x'); expect(result.provider).toBe('groq'); expect(result.analysis.questions).toEqual(value.questions);
  });
  it('rejects malformed JSON instead of marking invalid analysis complete', async () => {
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: '{invalid' } }] })));
    const config = new ConfigService({ GROQ_API_KEY: 'test-key' });
    const service = new GroqService(new LlmFallbackService(config));
    await expect(service.analyzeSignal({ snippet: 'text' })).rejects.toThrow('invalid JSON');
  });
  it('requires source evidence before drafting', async () => {
    const config = new ConfigService({ GROQ_API_KEY: 'test-key' });
    const service = new GroqService(new LlmFallbackService(config));
    await expect(service.generateDraft({ question: 'A valid question?', painPoints: [], supportingUrls: [], title: 'Guide', format: 'guide' })).rejects.toThrow('requires source evidence');
  });
  it('rejects medical claims regardless of whether the claim verb precedes the hair term', async () => {
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '# Hair-fall draft\n\nHair fall was reduced by this serum.\n\n[Source](https://reddit.com/r/haircare/comments/abc)' } }],
    })));
    const config = new ConfigService({ GROQ_API_KEY: 'test-key' });
    const service = new GroqService(new LlmFallbackService(config));
    await expect(service.generateDraft({
      question: 'What should I ask about hair fall?',
      painPoints: [],
      supportingUrls: ['https://reddit.com/r/haircare/comments/abc'],
      title: 'Hair-fall questions',
      format: 'faq',
    })).rejects.toThrow('medical-claims review');
  });
});
