import { Injectable } from '@nestjs/common';
import { Gauge } from 'prom-client';
import { PrismaService } from '../../../../shared/database/prisma.service';
import { MetricsService } from '../../../../shared/infrastructure/monitoring/metrics.service';

@Injectable()
export class ServiceOrderMetricsCollector {
  constructor(prisma: PrismaService, metrics: MetricsService) {
    const daily = new Gauge({
      name: 'oficina_service_orders_daily',
      help: 'Persisted orders created per Sao Paulo calendar day (last 15 days)',
      labelNames: ['day'],
      registers: [metrics.registry],
      async collect() {
        const rows = await prisma.$queryRaw<{ day: string; count: number }[]>`
          SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(o.id)::float8 AS count
          FROM generate_series((now() AT TIME ZONE 'America/Sao_Paulo')::date - 14,
            (now() AT TIME ZONE 'America/Sao_Paulo')::date, interval '1 day') d(day)
          LEFT JOIN service_order o ON (o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date = d.day::date
          GROUP BY d.day ORDER BY d.day`;
        this.reset();
        for (const row of rows) this.set({ day: row.day }, row.count);
      },
    });
    void daily;
    new Gauge({
      name: 'oficina_service_order_stage_duration_seconds',
      help: 'Mean elapsed time in closed observed stages; finalization includes payment wait',
      labelNames: ['stage'],
      registers: [metrics.registry],
      async collect() {
        const rows = await prisma.$queryRaw<
          { stage: string; seconds: number }[]
        >`
          WITH visits AS (
            SELECT "serviceOrderId", status, "enteredAt", "exitedAt" FROM service_order_status_history
          ), durations AS (
            SELECT status::text AS stage, extract(epoch FROM ("exitedAt" - "enteredAt"))::float8 AS seconds
            FROM visits WHERE status IN ('IN_DIAGNOSIS', 'IN_PROGRESS') AND "exitedAt" IS NOT NULL
            UNION ALL
            SELECT 'FINALIZATION', extract(epoch FROM (d."enteredAt" - c."enteredAt"))::float8
            FROM visits c JOIN visits d ON c."serviceOrderId" = d."serviceOrderId"
            WHERE c.status = 'COMPLETED' AND d.status = 'DELIVERED' AND d."enteredAt" >= c."enteredAt"
          ) SELECT stage, avg(seconds)::float8 AS seconds FROM durations GROUP BY stage`;
        this.reset();
        for (const row of rows) this.set({ stage: row.stage }, row.seconds);
      },
    });
  }
}
