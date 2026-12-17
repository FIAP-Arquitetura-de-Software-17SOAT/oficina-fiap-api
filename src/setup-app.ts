import {
  INestApplication,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Express, NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { DomainExceptionFilter } from './shared/http/filters/domain-exception.filter';
import { ApplicationExceptionFilter } from './shared/http/filters/application-exception.filter';
import { MetricsService } from './shared/infrastructure/monitoring/metrics.service';

export const API_PREFIX = 'api/v1';

export function configureApp(app: INestApplication): INestApplication {
  const httpInstance = app.getHttpAdapter().getInstance() as Express;
  httpInstance.disable('x-powered-by');
  app.use(
    (req: Request & { id?: string }, res: Response, next: NextFunction) => {
      const supplied = req.headers['x-request-id'];
      req.id =
        typeof supplied === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(supplied)
          ? supplied
          : randomUUID();
      res.setHeader('X-Request-Id', req.id);
      next();
    },
  );
  app.use(app.get(MetricsService).middleware);

  app.enableCors({
    origin: ['http://localhost:5173'],
  });

  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });

  app.setGlobalPrefix(API_PREFIX, {
    exclude: [
      'health',
      'live',
      'metrics',
      `${API_PREFIX}/health`,
      `${API_PREFIX}/live`,
    ].map((path) => ({ path, method: RequestMethod.GET })),
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(
    new DomainExceptionFilter(),
    new ApplicationExceptionFilter(),
  );

  return app;
}

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Oficina FIAP API')
    .setDescription('API de gestão da oficina')
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Access token returned by POST /api/v1/auth/login',
    })
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description:
          'Dedicated METRICS_TOKEN configured on the API, used only by GET /metrics. Enter the token without the Bearer prefix. Login JWTs are not accepted.',
      },
      'metrics-token',
    )
    .build();

  SwaggerModule.setup(`${API_PREFIX}/docs`, app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
