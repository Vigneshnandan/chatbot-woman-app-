import { Global, Module } from '@nestjs/common';
import { MetricsController } from './metrics.controller';
import { MetricsMiddleware } from './metrics.middleware';
import { MetricsService } from './metrics.service';

/**
 * Global so `MetricsMiddleware` and every future module can inject
 * `MetricsService` without re-importing this module. The middleware itself
 * is applied globally from `AppModule.configure()`, alongside
 * `RequestIdMiddleware`.
 */
@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService, MetricsMiddleware],
  exports: [MetricsService, MetricsMiddleware],
})
export class MetricsModule {}
