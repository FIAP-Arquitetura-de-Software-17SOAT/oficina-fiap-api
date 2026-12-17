import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { MetricsService } from './metrics.service';

describe('HTTP metrics', () => {
  it('records integration failures and preserves their original error', async () => {
    const metrics = new MetricsService();
    const error = new Error('provider unavailable');
    const target = {
      send: jest
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('sent'),
    };
    const observed = metrics.instrument(target, 'smtp', ['send']);
    await expect(observed.send()).rejects.toBe(error);
    await expect(observed.send()).resolves.toBe('sent');
    const values = (await metrics.integrationCalls.get()).values;
    expect(values).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          value: 1,
          labels: {
            integration: 'smtp',
            operation: 'send',
            outcome: 'failure',
          },
        }),
        expect.objectContaining({
          value: 1,
          labels: {
            integration: 'smtp',
            operation: 'send',
            outcome: 'success',
          },
        }),
      ]),
    );
    metrics.onModuleDestroy();
  });
  it('records final error status and route template, never concrete IDs or query strings', async () => {
    const metrics = new MetricsService();
    const res = Object.assign(new EventEmitter(), { statusCode: 503 });
    metrics.middleware(
      {
        method: 'GET',
        path: '/orders/private-id',
        route: { path: '/orders/:id' },
      } as Request,
      res as unknown as Response,
      jest.fn(),
    );
    res.emit('finish');
    const output = await metrics.registry.metrics();
    expect(output).toContain('route="/orders/:id",status_code="503"');
    expect(output).not.toContain('private-id');
    metrics.onModuleDestroy();
  });
  it('bounds unknown paths and excludes probes and scraping', async () => {
    const metrics = new MetricsService();
    for (const path of ['/unknown-secret', '/metrics', '/health']) {
      const res = Object.assign(new EventEmitter(), { statusCode: 404 });
      metrics.middleware(
        { method: 'GET', path } as Request,
        res as unknown as Response,
        jest.fn(),
      );
      res.emit('finish');
    }
    const metric = await metrics.requests.get();
    expect(metric.values).toHaveLength(1);
    expect(metric.values[0]).toMatchObject({
      value: 1,
      labels: { route: 'unmatched' },
    });
    metrics.onModuleDestroy();
  });
});
