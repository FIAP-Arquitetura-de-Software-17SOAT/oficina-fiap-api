# Classificação das rotas

Base: `/api/v1` (rotas de saúde também em `/`). Todas exigem `Authorization: Bearer <JWT>`,
exceto as marcadas como **públicas**. O guard global nega por padrão.

Legenda: **Pública** = sem token. **Cliente** = papel `CUSTOMER` (vê só o que é do próprio
`clientId`). **Oficina** = `ADMIN` e `EMPLOYEE`.

## Públicas

| Método | Rota | Motivo |
|---|---|---|
| POST | `/auth/login`, `/auth/refresh`, `/auth/logout` | Emissão e renovação de token |
| GET/POST | `/budgets/webhooks/decision` | Decisão do orçamento por token (link enviado ao cliente) |
| POST | `/billings/stripe/webhook` | Webhook do Stripe (assinatura verificada no handler) |
| GET | `/payment/success`, `/payment/cancel` | Redirect do Stripe, sem token |
| GET | `/health`, `/live`, `/metrics` | Healthcheck, liveness e métricas |

## Cliente (CUSTOMER)

| Método | Rota | Escopo |
|---|---|---|
| GET | `/service-orders/mine` | `clientId` do token |
| GET | `/service-orders/:id` | 404 se a OS é de outro cliente |
| GET | `/budgets`, `/budgets/:id` | OS do próprio cliente |
| POST | `/budgets/:id/accept`, `/budgets/:id/refuse` | OS do próprio cliente |

## Oficina (ADMIN e EMPLOYEE)

| Recurso | Rotas |
|---|---|
| clients | `POST /clients`, `GET /clients`, `GET /clients/:id`, `PATCH /clients/:id`, `POST /clients/:id/account`, `PATCH /clients/:id/status`, `DELETE /clients/:id` |
| vehicles | `POST/GET /vehicles`, `GET/PATCH/DELETE /vehicles/:id` |
| services | `POST/GET /services`, `GET/PATCH/DELETE /services/:id` |
| parts (estoque) | `POST/GET /parts`, `GET/PATCH/DELETE /parts/:id`, movimentos `in`/`out`, `POST /parts/service-orders/:serviceOrderId/dispatch` |
| purchase-orders | `POST/GET /purchase-orders`, itens, `register-purchase`, `deliver` |
| service-orders | `POST/GET /service-orders`, `GET /service-orders/clients/:clientId`, `GET /service-orders/metrics/average-execution-time`, `PATCH /:id/assign`, `/complete`, `/cancel` |
| budgets | `POST /budgets`, itens, `GET /budgets/:id/total`, `POST /budgets/:id/send` |
| billings | todas (`/billings`, `/billings/:id`, expirar, renovar link, entregar OS) |
| notifications | `GET /notifications`, `POST /notifications/:id/retry` (só ADMIN) |

## Observações

- `PATCH /clients/:id/status` (ativar/desativar) é só da oficina. Cliente inativo tem a
  abertura de OS recusada com `CLIENT_INACTIVE` (409).
- `/billings` era aberto a qualquer token autenticado; agora é restrito a ADMIN e EMPLOYEE.
- Mapa de decoradores: `@Public()` e `@Roles(...)` em `src/shared/http/auth/`.
