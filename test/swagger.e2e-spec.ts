import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import { App } from 'supertest/types';
import { listenOnLoopback } from './listen-on-loopback';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/database/prisma.service';
import { configureApp, setupSwagger } from '../src/setup-app';
import { ServiceOrderStatus } from '../src/modules/service-order/domain/enums/service-order-status.enum';
import { AuthTestModule } from './auth-test.controller';
import { allowAuthenticated } from './allow-authenticated';

/**
 * O Swagger é entregável do Tech Challenge. Estes testes falham se alguém
 * adicionar um endpoint sem documentar ou mudar o contrato sem atualizar o DTO.
 */
describe('Swagger', () => {
  let app: INestApplication<App>;
  let http: App;
  let document: OpenAPIObject;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await allowAuthenticated(
      Test.createTestingModule({
        imports: [AppModule, AuthTestModule],
      })
        .overrideProvider(PrismaService)
        .useValue({}),
    ).compile();

    app = configureApp(
      moduleFixture.createNestApplication(),
    ) as INestApplication<App>;
    setupSwagger(app);
    await app.init();
    http = await listenOnLoopback(app);

    document = (await request(http).get('/api/v1/docs-json').expect(200))
      .body as OpenAPIObject;
  });

  afterAll(async () => {
    await app.close();
  });

  it('documents a separate scraping credential for metrics', () => {
    expect(document.paths['/metrics'].get?.security).toEqual([
      { 'metrics-token': [] },
    ]);
    expect(document.components?.securitySchemes?.['metrics-token']).toEqual(
      expect.objectContaining({ type: 'http', scheme: 'bearer' }),
    );
    expect(document.paths['/api/v1/clients'].get?.security).toEqual([
      { bearer: [] },
    ]);
  });

  it('documenta as rotas de cliente e veículo sob o prefixo da API', () => {
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/clients',
        '/api/v1/clients/{id}',
        '/api/v1/vehicles',
        '/api/v1/vehicles/{id}',
      ]),
    );
  });

  it.each([['clients'], ['vehicles']])(
    'documenta todos os verbos do CRUD de %s',
    (recurso) => {
      expect(Object.keys(document.paths[`/api/v1/${recurso}`])).toEqual(
        expect.arrayContaining(['post', 'get']),
      );
      expect(Object.keys(document.paths[`/api/v1/${recurso}/{id}`])).toEqual(
        expect.arrayContaining(['get', 'patch', 'delete']),
      );
    },
  );

  it('documenta o CRUD do catálogo de serviços', () => {
    const collection = document.paths['/api/v1/services'];
    const item = document.paths['/api/v1/services/{id}'];

    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining(['/api/v1/services', '/api/v1/services/{id}']),
    );
    expect(Object.keys(collection)).toEqual(
      expect.arrayContaining(['post', 'get']),
    );
    expect(Object.keys(item)).toEqual(
      expect.arrayContaining(['get', 'patch', 'delete']),
    );
    expect(
      (
        document.components?.schemas?.ServiceResponseDto as {
          properties?: Record<string, unknown>;
        }
      )?.properties,
    ).toEqual(
      expect.objectContaining({
        id: expect.anything(),
        name: expect.anything(),
        description: expect.anything(),
        price: expect.anything(),
      }),
    );
  });

  it('documents protected stock CRUD routes and their schemas', () => {
    const collection = document.paths['/api/v1/parts'];
    const item = document.paths['/api/v1/parts/{id}'];

    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining(['/api/v1/parts', '/api/v1/parts/{id}']),
    );
    expect(Object.keys(collection)).toEqual(
      expect.arrayContaining(['post', 'get']),
    );
    expect(Object.keys(item)).toEqual(
      expect.arrayContaining(['get', 'patch', 'delete']),
    );
    expect(document.components?.schemas).toEqual(
      expect.objectContaining({
        CreatePartDto: expect.any(Object),
        UpdatePartDto: expect.any(Object),
        PartResponseDto: expect.any(Object),
      }),
    );

    for (const operation of [
      collection.post!,
      collection.get!,
      item.get!,
      item.patch!,
      item.delete!,
    ]) {
      expect(operation.summary).toBeTruthy();
      expect(operation.security).toEqual([{ bearer: [] }]);
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining(['401', '403']),
      );
    }

    expect(Object.keys(collection.post!.responses)).toEqual(
      expect.arrayContaining(['201', '400', '409']),
    );
    expect(Object.keys(item.get!.responses)).toEqual(
      expect.arrayContaining(['200', '400', '404']),
    );
    expect(Object.keys(item.patch!.responses)).toEqual(
      expect.arrayContaining(['200', '400', '404', '409']),
    );
    expect(Object.keys(item.delete!.responses)).toEqual(
      expect.arrayContaining(['204', '400', '404']),
    );
  });

  it('expõe os schemas de request e response', () => {
    expect(Object.keys(document.components?.schemas ?? {})).toEqual(
      expect.arrayContaining([
        'CreateClientDto',
        'UpdateClientDto',
        'ClientResponseDto',
        'CreateVehicleDto',
        'UpdateVehicleDto',
        'VehicleResponseDto',
        'LoginDto',
        'RefreshTokenDto',
        'TokenPairDto',
      ]),
    );
  });

  it('VehicleResponseDto declara os Value Objects como primitivos', () => {
    const schema = document.components?.schemas?.['VehicleResponseDto'] as {
      properties: Record<string, { type?: string; format?: string }>;
    };

    expect(schema.properties.plate.type).toBe('string');
    expect(schema.properties.year.type).toBe('number');
    expect(schema.properties.clientId.format).toBe('uuid');
  });

  it.each([
    ['UpdateVehicleDto', 'plate'],
    ['UpdateVehicleDto', 'clientId'],
  ])('%s não permite alterar %s', (schemaName, prop) => {
    const schema = document.components?.schemas?.[schemaName] as {
      properties: Record<string, unknown>;
    };

    expect(schema.properties).not.toHaveProperty(prop);
  });

  it('a listagem de veículos documenta o filtro por cliente', () => {
    const parameters = document.paths['/api/v1/vehicles'].get?.parameters ?? [];

    expect(parameters.map((p) => (p as { name: string }).name)).toContain(
      'clientId',
    );
  });

  it('a listagem de orçamentos documenta o filtro por ordem de serviço', () => {
    const parameters = document.paths['/api/v1/budgets'].get?.parameters ?? [];

    expect(parameters.map((p) => (p as { name: string }).name)).toContain(
      'serviceOrderId',
    );
  });

  it('não expõe mais a sub-rota de orçamentos por ordem de serviço', () => {
    // O recorte por OS é query string, como em veículos e cobranças. A sub-rota
    // `/budgets/service-orders/{serviceOrderId}` convivia com `/budgets/{id}` e
    // só não colidia por ordem de declaração.
    expect(document.paths).not.toHaveProperty(
      '/api/v1/budgets/service-orders/{serviceOrderId}',
    );
  });

  it('documenta as rotas e respostas de autenticação', () => {
    const login = document.paths['/api/v1/auth/login'].post!;
    const refresh = document.paths['/api/v1/auth/refresh'].post!;
    const logout = document.paths['/api/v1/auth/logout'].post!;

    expect(Object.keys(login.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401']),
    );
    expect(Object.keys(refresh.responses)).toEqual(
      expect.arrayContaining(['201', '400', '401']),
    );
    expect(Object.keys(logout.responses)).toEqual(
      expect.arrayContaining(['204', '400', '401']),
    );
  });

  it('declara o esquema bearer e o aplica apenas a rotas protegidas', () => {
    expect(document.components?.securitySchemes?.bearer).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });
    expect(
      document.paths['/api/v1/test-auth/authenticated'].get!.security,
    ).toEqual([{ bearer: [] }]);
    expect(document.paths['/api/v1/test-auth/admin'].get!.security).toEqual([
      { bearer: [] },
    ]);
    // A proteção virou o padrão: as rotas administrativas declaram bearer, e só
    // health e autenticação ficam sem.
    expect(document.paths['/api/v1/clients'].get!.security).toEqual([
      { bearer: [] },
    ]);
    expect(document.paths['/api/v1/service-orders'].get!.security).toEqual([
      { bearer: [] },
    ]);
    expect(document.paths['/api/v1/billings'].post!.security).toEqual([
      { bearer: [] },
    ]);
    expect(
      document.paths['/api/v1/billings/{id}/renew-payment-link'].post!.security,
    ).toEqual([{ bearer: [] }]);
    expect(
      document.paths['/api/v1/billings/stripe/webhook'].post!.security,
    ).toBeUndefined();
    // O retorno do checkout chega pelo navegador do cliente, sem token: elas
    // não confiam na URL, releem o pagamento no gateway.
    expect(
      document.paths['/api/v1/payment/success'].get!.security,
    ).toBeUndefined();
    expect(
      document.paths['/api/v1/payment/cancel'].get!.security,
    ).toBeUndefined();
    expect(document.paths['/api/v1/auth/login'].post!.security).toBeUndefined();
    expect(document.paths['/api/v1/health'].get!.security).toBeUndefined();
  });

  it('documenta 401 e 403 nas rotas protegidas conforme aplicável', () => {
    const authenticated =
      document.paths['/api/v1/test-auth/authenticated'].get!;
    const admin = document.paths['/api/v1/test-auth/admin'].get!;

    expect(Object.keys(authenticated.responses)).toEqual(
      expect.arrayContaining(['200', '401']),
    );
    expect(Object.keys(admin.responses)).toEqual(
      expect.arrayContaining(['200', '401', '403']),
    );
  });

  it('ClientResponseDto declara todos os campos como primitivos', () => {
    const schema = document.components?.schemas?.['ClientResponseDto'] as {
      properties: Record<string, { type?: string; format?: string }>;
      required: string[];
    };

    expect(schema.properties.document.type).toBe('string');
    expect(schema.properties.email.type).toBe('string');
    expect(schema.properties.id.format).toBe('uuid');
    expect(schema.required).toEqual(
      expect.arrayContaining([
        'id',
        'name',
        'document',
        'email',
        'phone',
        'createdAt',
        'updatedAt',
      ]),
    );
  });

  it('UpdateClientDto não permite alterar o documento', () => {
    const schema = document.components?.schemas?.['UpdateClientDto'] as {
      properties: Record<string, unknown>;
    };

    expect(schema.properties).not.toHaveProperty('document');
  });

  it('cada operação tem summary e respostas de erro documentadas', () => {
    const post = document.paths['/api/v1/clients'].post!;

    expect(post.summary).toBeTruthy();
    expect(Object.keys(post.responses)).toEqual(
      expect.arrayContaining(['201', '400', '409']),
    );
  });

  it('documenta conflitos nas operacoes mutaveis de budget', () => {
    const budgetPaths = [
      ['/api/v1/budgets', 'post'],
      ['/api/v1/budgets/{id}/items', 'post'],
      ['/api/v1/budgets/{id}/items/{itemId}', 'delete'],
      ['/api/v1/budgets/{id}/send', 'post'],
      ['/api/v1/budgets/{id}/accept', 'post'],
      ['/api/v1/budgets/{id}/refuse', 'post'],
    ] as const;

    for (const [path, method] of budgetPaths) {
      expect(document.paths[path][method]!.responses).toHaveProperty('409');
    }
  });

  it('documents billing routes including payment-link renewal', () => {
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/billings',
        '/api/v1/billings/{id}',
        '/api/v1/billings/{id}/expire',
        '/api/v1/billings/{id}/renew-payment-link',
        '/api/v1/billings/{id}/deliver-service-order',
        '/api/v1/billings/stripe/webhook',
      ]),
    );

    const renew =
      document.paths['/api/v1/billings/{id}/renew-payment-link'].post!;

    expect(renew.summary).toBe('Renova link de pagamento vencido com multa');
    expect(Object.keys(renew.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '404', '409']),
    );
  });

  it('documents notification operations and the retry success response', () => {
    expect(document.paths['/api/v1/notifications']).toBeDefined();
    expect(
      document.paths['/api/v1/notifications/{id}/retry'].post!.responses,
    ).toHaveProperty('200');
  });

  it('serve a UI e o JSON em /api/v1/docs', async () => {
    await request(http)
      .get('/api/v1/docs')
      .expect('Content-Type', /html/)
      .expect(200);
    expect(document.paths['/api/v1/health']).toBeDefined();
  });

  it('documenta as rotas de ordem de serviço sob o prefixo da API', () => {
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/service-orders',
        '/api/v1/service-orders/{id}',
        '/api/v1/service-orders/metrics/average-execution-time',
        '/api/v1/service-orders/clients/{clientId}',
        '/api/v1/service-orders/{id}/assign',
        '/api/v1/service-orders/{id}/complete',
        '/api/v1/service-orders/{id}/cancel',
      ]),
    );
  });

  it('não expõe as transições que as políticas disparam', () => {
    // await-parts e start-progress são chamados pelo aceite do orçamento e pelo
    // despacho de estoque; expor como rota abriria um caminho paralelo ao fluxo.
    // start-diagnosis saiu porque assign faz a mesma transição e liga o timer.
    for (const removed of [
      'start-diagnosis',
      'await-approval',
      'await-parts',
      'start-progress',
    ]) {
      expect(
        document.paths[`/api/v1/service-orders/{id}/${removed}`],
      ).toBeUndefined();
    }
  });

  it('documenta todos os verbos das rotas de ordem de serviço', () => {
    expect(Object.keys(document.paths['/api/v1/service-orders'])).toEqual(
      expect.arrayContaining(['post', 'get']),
    );
    expect(Object.keys(document.paths['/api/v1/service-orders/{id}'])).toEqual(
      expect.arrayContaining(['get']),
    );

    for (const action of ['assign', 'complete', 'cancel']) {
      expect(
        Object.keys(document.paths[`/api/v1/service-orders/{id}/${action}`]),
      ).toEqual(expect.arrayContaining(['patch']));
    }

    expect(
      Object.keys(
        document.paths['/api/v1/service-orders/metrics/average-execution-time'],
      ),
    ).toEqual(expect.arrayContaining(['get']));
  });

  it('uses ASCII-only Swagger operation metadata for service orders', () => {
    const serviceOrderOperations = Object.entries(document.paths)
      .filter(([path]) => path.startsWith('/api/v1/service-orders'))
      .flatMap(([, pathItem]) =>
        Object.values(pathItem ?? {}).filter(
          (
            operation,
          ): operation is { summary?: string; description?: string } =>
            typeof operation === 'object' && operation !== null,
        ),
      );

    for (const operation of serviceOrderOperations) {
      const metadata: string = `${operation.summary ?? ''}${operation.description ?? ''}`;

      const isAscii = [...metadata].every(
        (character) => character.charCodeAt(0) <= 0x7f,
      );

      expect(isAscii).toBe(true);
    }
  });

  it('expõe os schemas de request e response da ordem de serviço', () => {
    expect(Object.keys(document.components?.schemas ?? {})).toEqual(
      expect.arrayContaining([
        'OpenServiceOrderDto',
        'CancelServiceOrderDto',
        'ServiceOrderResponseDto',
        'AverageExecutionTimeResponseDto',
      ]),
    );
  });

  it('documenta todos os status da ordem de serviço na resposta', () => {
    const schema = document.components?.schemas?.ServiceOrderResponseDto as {
      properties: Record<string, { enum?: string[] }>;
    };

    expect(schema.properties.status.enum).toEqual(
      Object.values(ServiceOrderStatus),
    );
  });
});
