import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp, setupSwagger } from './setup-app';
import { Logger } from 'nestjs-pino';

export async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));

  configureApp(app);
  setupSwagger(app);
  app.enableShutdownHooks(['SIGTERM', 'SIGINT']);

  await app.listen(process.env.PORT ?? 3000);
}

if (require.main === module) {
  void bootstrap();
}
