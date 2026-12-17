import { Logger } from '@nestjs/common';
import { LoggerPort } from '../../application/logger.port';
import { MetricsService } from '../monitoring/metrics.service';

/** Implementa `LoggerPort` com o Logger do Nest (que o nestjs-pino intercepta). */
export class NestLoggerAdapter extends LoggerPort {
  private readonly logger: Logger;

  constructor(
    context: string,
    private readonly metrics?: MetricsService,
  ) {
    super();
    this.logger = new Logger(context);
  }

  error(details: Record<string, unknown>, message: string): void {
    this.metrics?.integrationCalls.inc({
      integration: 'notification',
      operation: 'processing',
      outcome: 'failure',
    });
    this.logger.error(details, message);
  }
}
