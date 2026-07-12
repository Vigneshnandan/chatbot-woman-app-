import { Module } from '@nestjs/common';
import { AuditLogModule } from '../../infra/audit/audit-log.module';
import { MetricsModule } from '../../infra/metrics/metrics.module';
import { RedisModule } from '../../infra/redis/redis.module';
import { CyclesModule } from '../cycles/cycles.module';
import { MoodSleepModule } from '../mood-sleep/mood-sleep.module';
import { WaterModule } from '../water/water.module';
import { ChatbotController } from './chatbot.controller';
import { ChatbotService } from './chatbot.service';
import { ChatbotGateway } from './chatbot.gateway';
import { LlmClientService } from './llm/llm-client.service';
import { PromptBuilderService } from './prompt/prompt-builder.service';
import { SafetyFilterService } from './safety/safety-filter.service';
import { ChatbotToolsService } from './tools/chatbot-tools.service';
import { ContextBuilderService } from './context/context-builder.service';
import { KnowledgeRetrievalService } from './knowledge/knowledge-retrieval.service';

@Module({
  imports: [AuditLogModule, MetricsModule, RedisModule, WaterModule, MoodSleepModule, CyclesModule],
  controllers: [ChatbotController],
  providers: [
    ChatbotService,
    ChatbotGateway,
    PromptBuilderService,
    SafetyFilterService,
    LlmClientService,
    ChatbotToolsService,
    ContextBuilderService,
    KnowledgeRetrievalService,
  ],
  exports: [ChatbotService],
})
export class ChatbotModule {}
