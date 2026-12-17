# Contrato do token de acesso (Lambda → API)

A Lambda de autenticação por CPF (repositório `oficina-auth-lambda`) emite o token de
acesso; a API só valida. Formato fixado pelo teste
`src/shared/http/auth/access-token.contract.spec.ts`.

| Campo | Tipo | Obrigatório | Regra |
|---|---|---|---|
| `sub` | string | sim | id do usuário (`user.id`) do login do cliente. A Lambda resolve pelo `user` cujo `clientId` é o do CPF validado |
| `role` | string | sim | `CUSTOMER` para o cliente |
| `clientId` | string (uuid) | sim para CUSTOMER | id do cliente; é o escopo de todas as consultas do cliente |
| `type` | string | sim | `"access"` (tokens de refresh são recusados) |
| `jti` | string | sim | identificador único do token |
| `iat`, `exp` | number | sim | timestamps Unix em segundos |

- Algoritmo: **HS256**, assinado com `JWT_ACCESS_SECRET` (segredo compartilhado com a Lambda
  via Secrets Manager; ARN publicado em SSM). Verificação com `algorithms: ['HS256']`.
- A API rejeita: assinatura de outro segredo, `type` diferente de `access`, CUSTOMER sem
  `clientId`, e token expirado.
- Cliente inativo: o token continua válido até expirar, mas a abertura de OS é recusada
  (`CLIENT_INACTIVE`). A Lambda deve recusar a emissão de token para cliente inativo
  (consulta `status` do cliente antes de assinar).
