import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from 'prom-client';
import type { Request, Response, NextFunction } from 'express';

@Injectable()
export class MetricsService implements OnModuleDestroy {
  readonly registry = new Registry();
  readonly integrationCalls = new Counter({
    name: 'oficina_integration_calls_total',
    help: 'External integration outcomes',
    labelNames: ['integration', 'operation', 'outcome'],
    registers: [this.registry],
  });
  readonly processingFailures = new Counter({
    name: 'oficina_service_order_processing_failures_total',
    help: 'Technical failures on service order workflow HTTP operations',
    labelNames: ['route'],
    registers: [this.registry],
  });
  readonly requests = new Counter({
    name: 'oficina_http_requests_total',
    help: 'Completed HTTP requests',
    labelNames: ['method', 'route', 'status_code'],
    registers: [this.registry],
  });
  readonly duration = new Histogram({
    name: 'oficina_http_request_duration_seconds',
    help: 'HTTP response duration',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry, prefix: 'oficina_' });
  }

  readonly middleware = (req: Request, res: Response, next: NextFunction) => {
    const started = process.hrtime.bigint();
    res.once('finish', () => {
      if (
        [
          '/metrics',
          '/health',
          '/live',
          '/api/v1/health',
          '/api/v1/live',
        ].includes(req.path)
      )
        return;
      const route = (req.route as { path?: string } | undefined)?.path;
      const labels = {
        method: req.method,
        route: typeof route === 'string' ? route : 'unmatched',
        status_code: String(res.statusCode),
      };
      this.requests.inc(labels);
      if (
        res.statusCode >= 500 &&
        /service-orders|billings|payments|parts-dispatch/.test(labels.route)
      ) {
        this.processingFailures.inc({ route: labels.route });
      }
      this.duration.observe(
        labels,
        Number(process.hrtime.bigint() - started) / 1e9,
      );
    });
    next();
  };

  instrument<T extends object>(
    target: T,
    integration: string,
    operations: string[],
  ): T {
    for (const operation of operations) {
      for (const outcome of ['success', 'failure']) {
        this.integrationCalls.inc({ integration, operation, outcome }, 0);
      }
    }
    return new Proxy(target, {
      get: (object, property) => {
        const value: unknown = Reflect.get(object, property);
        if (typeof value !== 'function') return value;
        if (!operations.includes(String(property)))
          return value.bind(object) as unknown;
        return async (...args: unknown[]) => {
          try {
            const result: unknown = await Reflect.apply(value, object, args);
            this.integrationCalls.inc({
              integration,
              operation: String(property),
              outcome: 'success',
            });
            return result;
          } catch (error) {
            this.integrationCalls.inc({
              integration,
              operation: String(property),
              outcome: 'failure',
            });
            throw error;
          }
        };
      },
    });
  }

  onModuleDestroy() {
    this.registry.clear();
  }
}
