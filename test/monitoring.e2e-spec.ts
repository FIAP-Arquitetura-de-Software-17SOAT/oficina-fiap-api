import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/database/prisma.service';
import { configureApp } from '../src/setup-app';

describe('Monitoring HTTP boundary', () => {
  let app: INestApplication<App>;
  const previous = process.env.METRICS_TOKEN;
  beforeAll(async () => {
    process.env.METRICS_TOKEN = 'monitoring-test-token';
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: jest.fn().mockResolvedValue([]) })
      .compile();
    app = configureApp(module.createNestApplication());
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    if (previous === undefined) delete process.env.METRICS_TOKEN;
    else process.env.METRICS_TOKEN = previous;
  });
  it('protects metrics with an independent scraping token', async () => {
    const unauthorized = await request(app.getHttpServer())
      .get('/metrics')
      .expect(401);
    expect(unauthorized.body.message).toContain('METRICS_TOKEN');
    await request(app.getHttpServer())
      .get('/metrics')
      .set('Authorization', 'Bearer wrong')
      .expect(401);
    const response = await request(app.getHttpServer())
      .get('/metrics')
      .set('Authorization', 'Bearer monitoring-test-token')
      .expect(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('oficina_http_requests_total');
  });
  it('rejects requests when the scraping token is not configured', async () => {
    delete process.env.METRICS_TOKEN;
    try {
      await request(app.getHttpServer())
        .get('/metrics')
        .set('Authorization', 'Bearer monitoring-test-token')
        .expect(401);
    } finally {
      process.env.METRICS_TOKEN = 'monitoring-test-token';
    }
  });
  it('returns a validated correlation ID even for unknown routes', async () => {
    const accepted = await request(app.getHttpServer())
      .get('/unknown')
      .set('X-Request-Id', 'journey-123')
      .expect(404);
    expect(accepted.headers['x-request-id']).toBe('journey-123');
    const generated = await request(app.getHttpServer())
      .get('/unknown')
      .set('X-Request-Id', 'invalid id')
      .expect(404);
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
