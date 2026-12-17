import { UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AccessTokenStrategy } from './access-token.strategy';

/**
 * Contrato do token de acesso com a Lambda de autenticação por CPF (P1).
 *
 * A Lambda assina o token por fora da API, com o mesmo segredo
 * (`JWT_ACCESS_SECRET`) e HS256. Este teste fixa o formato: se a API mudar o
 * que espera, ou a Lambda mudar o que emite, o teste quebra aqui e não em
 * produção. Ver docs/architecture/contracts/jwt.md.
 */
const SECRET = 'contract-access-secret-with-enough-length-1234';

const sign = (payload: Record<string, unknown>, secret = SECRET) =>
  jwt.sign(payload, secret, { algorithm: 'HS256', expiresIn: '15m' });

const strategy = new AccessTokenStrategy({
  get: (key: string) => (key === 'JWT_ACCESS_SECRET' ? SECRET : undefined),
} as never);

/** Mesma verificação do passport-jwt: assinatura HS256 e expiração. */
const decode = (token: string) =>
  jwt.verify(token, SECRET, { algorithms: ['HS256'] }) as Record<
    string,
    unknown
  >;

describe('contrato do token de acesso (Lambda -> API)', () => {
  it('aceita o token de CUSTOMER emitido pela Lambda e expõe o clientId', () => {
    const token = sign({
      sub: '2f6c1d8e-0a51-4b9e-9a3e-7c1d2e3f4a5b',
      role: 'CUSTOMER',
      clientId: '8a9b0c1d-2e3f-4a5b-8c6d-7e8f9a0b1c2d',
      type: 'access',
      jti: 'lambda-jti-1',
    });

    expect(strategy.validate(decode(token) as never)).toEqual({
      id: '2f6c1d8e-0a51-4b9e-9a3e-7c1d2e3f4a5b',
      role: 'CUSTOMER',
      clientId: '8a9b0c1d-2e3f-4a5b-8c6d-7e8f9a0b1c2d',
    });
  });

  it('rejeita token assinado com outro segredo (ex.: o de refresh)', () => {
    const token = sign(
      {
        sub: 'user-id',
        role: 'CUSTOMER',
        clientId: 'client-id',
        type: 'access',
        jti: 'jti',
      },
      'outro-segredo-que-nao-e-o-de-acesso-0000000000',
    );

    expect(() => decode(token)).toThrow(jwt.JsonWebTokenError);
  });

  it('rejeita token de refresh apresentado como acesso', () => {
    const token = sign({
      sub: 'user-id',
      role: 'CUSTOMER',
      clientId: 'client-id',
      type: 'refresh',
      jti: 'jti',
    });

    expect(() => strategy.validate(decode(token) as never)).toThrow(
      UnauthorizedException,
    );
  });
});
