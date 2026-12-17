# ADR 001: status do cliente bloqueia a abertura de OS

**Status:** aceito. **Data:** 2026-12-17.

## Contexto

O Tech Challenge exige que a função serverless consulte "a existência e o status do cliente".
O modelo não tinha status de cliente. Também não havia como impedir a abertura de OS para
cliente que não deve ser atendido.

## Decisão

- `Client` ganha `status` (`ACTIVE` | `INACTIVE`), padrão `ACTIVE`. A regra fica na entidade
  (`activate()`, `deactivate()`, `isActive()`); as operações são idempotentes.
- Migração `20261217120000_add_client_status`: clientes existentes nascem `ACTIVE`, preservando
  o comportamento atual.
- `OpenServiceOrderUseCase` recusa a abertura com `CLIENT_INACTIVE` (kind `CONFLICT`, HTTP 409).
- `PATCH /clients/:id/status` é restrito à oficina.
- A desativação não cancela OS já abertas: só impede novas.

## Consequências

- Exclusão (`DELETE`) continua definitiva e bloqueada por veículos vinculados; desativar é a
  alternativa para afastar um cliente sem perder o histórico.
- A Lambda consulta o status antes de emitir o token (ver `docs/architecture/contracts/jwt.md`).
