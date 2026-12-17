const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { MetricsService } = require('../../dist/src/shared/infrastructure/monitoring/metrics.service');
const { ServiceOrderMetricsCollector } = require('../../dist/src/modules/service-order/infrastructure/persistence/service-order-metrics.collector');

test('transactional audit and actual business collector SQL on isolated PostgreSQL (PGlite)', async () => {
  const db = new PGlite();
  const metrics = new MetricsService();
  const id = '00000000-0000-4000-8000-000000000001';
  try {
    await db.exec(`CREATE TYPE "ServiceOrderStatus" AS ENUM ('RECEIVED','IN_DIAGNOSIS','AWAITING_APPROVAL','AWAITING_PARTS','IN_PROGRESS','COMPLETED','AWAITING_PAYMENT','DELIVERED','CANCELLED');
      CREATE TABLE service_order (id uuid PRIMARY KEY, status "ServiceOrderStatus", "createdAt" timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'));
      INSERT INTO service_order (id,status) VALUES ('${id}','RECEIVED');`);
    await db.exec(readFileSync(join(__dirname, '../../prisma/migrations/20261208120000_service_order_status_history/migration.sql'), 'utf8'));
    assert.equal((await db.query('SELECT * FROM service_order_status_history')).rows.length, 1);
    await db.exec(`UPDATE service_order SET status='RECEIVED' WHERE id='${id}';`);
    assert.equal((await db.query('SELECT * FROM service_order_status_history')).rows.length, 1);
    await db.exec(`BEGIN; UPDATE service_order SET status='IN_DIAGNOSIS' WHERE id='${id}'; ROLLBACK;`);
    assert.equal((await db.query('SELECT * FROM service_order_status_history')).rows.length, 1);
    for (const status of ['IN_DIAGNOSIS', 'IN_PROGRESS', 'COMPLETED', 'AWAITING_PAYMENT', 'DELIVERED']) {
      await db.exec(`UPDATE service_order SET status='${status}' WHERE id='${id}'`);
    }
    const history = (await db.query('SELECT * FROM service_order_status_history ORDER BY id')).rows;
    assert.equal(history.length, 6);
    assert.equal(history.filter(row => row.exitedAt === null).length, 1);
    for (let i = 0; i < history.length - 1; i++) {
      assert.equal(history[i].exitedAt.getTime(), history[i + 1].enteredAt.getTime());
    }
    // Use deterministic elapsed times, independent of the speed of this machine.
    await db.exec(`WITH times AS (
      SELECT id, timestamp with time zone '2026-12-08 00:00:00+00' +
        CASE status
          WHEN 'RECEIVED' THEN interval '0 seconds'
          WHEN 'IN_DIAGNOSIS' THEN interval '60 seconds'
          WHEN 'IN_PROGRESS' THEN interval '120 seconds'
          WHEN 'COMPLETED' THEN interval '240 seconds'
          WHEN 'AWAITING_PAYMENT' THEN interval '300 seconds'
          WHEN 'DELIVERED' THEN interval '540 seconds'
        END AS entered FROM service_order_status_history
    ), intervals AS (
      SELECT id, entered, lead(entered) OVER (ORDER BY entered) AS exited FROM times
    ) UPDATE service_order_status_history h SET "enteredAt" = i.entered, "exitedAt" = i.exited
      FROM intervals i WHERE h.id = i.id;`);
    new ServiceOrderMetricsCollector({
      $queryRaw: async (strings) => (await db.query(strings.join(''))).rows,
    }, metrics);
    let output = await metrics.registry.metrics();
    assert.match(output, /oficina_service_orders_daily\{day="\d{4}-\d{2}-\d{2}"\} 1/);
    for (const stage of ['IN_DIAGNOSIS', 'IN_PROGRESS', 'FINALIZATION']) {
      assert.match(output, new RegExp(`oficina_service_order_stage_duration_seconds\\{stage="${stage}"\\} [0-9]`));
    }
    const stages = await metrics.registry.getSingleMetric('oficina_service_order_stage_duration_seconds').get();
    assert.deepEqual(Object.fromEntries(stages.values.map(row => [row.labels.stage, row.value])), {
      IN_DIAGNOSIS: 60, IN_PROGRESS: 120, FINALIZATION: 300,
    });
    // A second scrape must not add another order or accumulate a duration twice.
    const daily = await metrics.registry.getSingleMetric('oficina_service_orders_daily').get();
    assert.equal(daily.values.reduce((sum, row) => sum + row.value, 0), 1);
    assert.equal(daily.values.length, 15);
    // Sao Paulo midnight is 03:00 UTC: one second earlier belongs to yesterday.
    await db.exec(`INSERT INTO service_order (id,status,"createdAt") VALUES (
      '00000000-0000-4000-8000-000000000002','RECEIVED',
      (((now() AT TIME ZONE 'America/Sao_Paulo')::date::timestamp AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC') - interval '1 second'
    )`);
    const date = (await db.query(`SELECT to_char((now() AT TIME ZONE 'America/Sao_Paulo')::date - 1, 'YYYY-MM-DD') AS day`)).rows[0].day;
    await metrics.registry.metrics();
    const withYesterday = await metrics.registry.getSingleMetric('oficina_service_orders_daily').get();
    assert.equal(withYesterday.values.find(row => row.labels.day === date).value, 1);
    assert.equal(withYesterday.values.reduce((sum, row) => sum + row.value, 0), 2);
    output = await metrics.registry.metrics();
    assert.ok(!output.includes(id));
  } finally {
    metrics.onModuleDestroy();
    await db.close();
  }
});
