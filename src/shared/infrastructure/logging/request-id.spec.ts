import { resolveRequestId } from './request-id';

describe('resolveRequestId', () => {
  const fakeRes = () => {
    const headers: Record<string, string> = {};
    return {
      headers,
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    };
  };

  it('reaproveita o x-request-id recebido e o devolve na resposta', () => {
    const res = fakeRes();

    const id = resolveRequestId(
      { headers: { 'x-request-id': 'pedido-abc-123' } },
      res,
    );

    expect(id).toBe('pedido-abc-123');
    expect(res.headers['x-request-id']).toBe('pedido-abc-123');
  });

  it('gera um UUID quando o cliente não envia o header', () => {
    const res = fakeRes();

    const id = resolveRequestId({ headers: {} }, res);

    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(res.headers['x-request-id']).toBe(id);
  });

  it('descarta valor fora do formato seguro (quebra de linha, tamanho excessivo)', () => {
    const forged = resolveRequestId(
      { headers: { 'x-request-id': 'ok\nforged={"level":"error"}' } },
      fakeRes(),
    );
    const huge = resolveRequestId(
      { headers: { 'x-request-id': 'a'.repeat(200) } },
      fakeRes(),
    );

    expect(forged).not.toContain('\n');
    expect(forged).toMatch(/^[0-9a-f-]{36}$/);
    expect(huge).toMatch(/^[0-9a-f-]{36}$/);
  });
});
