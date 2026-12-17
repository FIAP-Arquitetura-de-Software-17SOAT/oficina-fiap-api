# Correlação, logs e eventos de negócio

## Correlação entre requisições

- Cada requisição tem um `x-request-id`. Se o chamador (API Gateway ou Lambda) envia um id
  válido (até 128 caracteres: letras, números, `.`, `_`, `-`), a API o reaproveita; caso
  contrário gera um UUID.
- O id é devolvido no header `x-request-id` da resposta e aparece no campo `req.id` de
  todo log JSON da requisição (pino-http).
- Ids fora do formato são descartados, para impedir quebra de linha ou conteúdo forjado nos logs.

## Campos de log

Logs em JSON (pino). `authorization` e `cookie` são redigidos.

| Campo | Origem |
|---|---|
| `level`, `time`, `msg` | pino |
| `req.id` | `x-request-id` (correlação) |
| `req.method`, `req.url`, `res.statusCode`, `responseTime` | pino-http |

## Eventos de negócio

Previstos para a fase de observabilidade (P5), a serem emitidos nas transições de OS:

| Evento | Campos |
|---|---|
| `service_order.status_changed` | `serviceOrderId`, `fromStatus`, `toStatus`, `requestId` |
| `integration.failed` | `integration`, `operation`, `requestId` |

Hoje as transições ficam registradas na tabela `service_order_status_history` (preenchida por
trigger no banco). Os eventos de log acima ainda não são emitidos pela aplicação.
