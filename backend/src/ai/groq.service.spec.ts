import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { GroqService } from './groq.service';

describe('GroqService signal validation', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });
  it('validates and returns structured JSON from the configured model', async () => {
    const value = { questions: ['How do I choose a shampoo for hair fall?'], topic: 'hair care', subtopic: 'shampoo', brands: [], products: [], sentiment: 'neutral', painPoints: ['Concern about breakage'], purchaseIntent: 0.2, informationalIntent: 0.8 };
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] })));
    const service = new GroqService(new ConfigService({ GROQ_API_KEY: 'test-key', GROQ_MODEL: 'model-x' }));
    const result = await service.analyzeSignal({ title: 'Question', snippet: 'Public snippet' });
    expect(result.model).toBe('model-x'); expect(result.analysis.questions).toEqual(value.questions);
  });
  it('rejects malformed JSON instead of marking invalid analysis complete', async () => {
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: '{invalid' } }] })));
    const service = new GroqService(new ConfigService({ GROQ_API_KEY: 'test-key' }));
    await expect(service.analyzeSignal({ snippet: 'text' })).rejects.toThrow('invalid JSON');
  });
  it('requires source evidence before drafting', async () => {
    const service = new GroqService(new ConfigService({ GROQ_API_KEY: 'test-key' }));
    await expect(service.generateDraft({ question: 'A valid question?', painPoints: [], supportingUrls: [], title: 'Guide', format: 'guide' })).rejects.toThrow('requires source evidence');
  });
});
