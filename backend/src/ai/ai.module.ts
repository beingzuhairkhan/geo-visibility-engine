import { Module } from '@nestjs/common';
import { LlmFallbackService } from './llm-fallback.service';
import { GroqService } from './groq.service';

@Module({
  providers: [LlmFallbackService, GroqService],
  exports: [LlmFallbackService, GroqService],
})
export class AiModule {}
