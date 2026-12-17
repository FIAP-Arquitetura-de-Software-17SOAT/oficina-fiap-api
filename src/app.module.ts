import { Module, RequestMethod } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { ClientModule } from './modules/client/client.module';
import { PurchaseOrderModule } from './modules/purchase-order/purchase-order.module';
import { BudgetModule } from './modules/budget/budget.module';
import { BillingModule } from './modules/billing/billing.module';
import { ServiceCatalogModule } from './modules/service-catalog/service-catalog.module';
import { ServiceOrderModule } from './modules/service-order/service-order.module';
import { VehicleModule } from './modules/vehicle/vehicle.module';
import { AuthModule } from './modules/auth/auth.module';
import { StockModule } from './modules/stock/stock.module';
import { NotificationModule } from './modules/notification/notification.module';
import { PartsDispatchModule } from './modules/parts-dispatch/parts-dispatch.module';
import { PrismaModule } from './shared/database/prisma.module';
import { JwtAuthGuard } from './shared/http/auth/jwt-auth.guard';
import { RolesGuard } from './shared/http/auth/roles.guard';
import { MonitoringModule } from './shared/infrastructure/monitoring/monitoring.module';
import { resolveRequestId } from './shared/infrastructure/logging/request-id';
@Module({
  imports: [
    MonitoringModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const level = config.get<string>('LOG_LEVEL') ?? 'info';

        return {
          pinoHttp: {
            level,
            // Correlaciona logs com o API Gateway e a Lambda: reaproveita o
            // x-request-id recebido e o devolve na resposta.
            genReqId: resolveRequestId,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'res.headers.set-cookie',
              ],
              censor: '[REDACTED]',
            },
            // `LOG_LEVEL=silent` (os testes e2e) nao precisa de pino-pretty, e
            // cada transport sobe uma worker thread que fica viva ate o fim do
            // processo - custo puro numa suite que nao imprime nada.
            transport:
              level !== 'silent' &&
              config.get<string>('NODE_ENV') !== 'production'
                ? { target: 'pino-pretty' }
                : undefined,
          },
          exclude: [
            { method: RequestMethod.GET, path: 'health' },
            { method: RequestMethod.GET, path: 'live' },
            { method: RequestMethod.GET, path: 'api/v1/health' },
            { method: RequestMethod.GET, path: 'api/v1/live' },
          ],
          forRoutes: [{ method: RequestMethod.ALL, path: '{*path}' }],
        };
      },
    }),
    PrismaModule,
    AuthModule,
    StockModule,
    NotificationModule,
    ClientModule,
    PurchaseOrderModule,
    BudgetModule,
    BillingModule,
    ServiceCatalogModule,
    ServiceOrderModule,
    VehicleModule,
    PartsDispatchModule,
  ],
  controllers: [AppController],
  // Autenticação por padrão em toda a API: o PDF exige JWT nas rotas
  // administrativas, e proteger só o que lembramos de anotar é o caminho para
  // esquecer uma. Quem fica de fora se declara com @Public().
  // useExisting, e não useClass: assim os guards continuam resolvíveis pelos
  // próprios tokens, e os testes conseguem sobrescrevê-los com overrideGuard.
  providers: [
    JwtAuthGuard,
    RolesGuard,
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
  ],
})
export class AppModule {}
