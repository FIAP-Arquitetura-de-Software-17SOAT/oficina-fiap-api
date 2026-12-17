import { randomUUID } from 'crypto';

export const REQUEST_ID_HEADER = 'x-request-id';

/** Aceita só ids curtos e seguros; qualquer outro valor vira um UUID novo. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

interface IncomingRequest {
  headers: Record<string, string | string[] | undefined>;
}

interface OutgoingResponse {
  setHeader(name: string, value: string): unknown;
}

/**
 * Id de correlação da requisição. Reaproveita o `x-request-id` do chamador (o
 * API Gateway ou a Lambda podem mandar o seu), para que um pedido seja
 * rastreado do Gateway até o log da API. Sempre devolve o id na resposta.
 */
export function resolveRequestId(
  req: IncomingRequest,
  res: OutgoingResponse,
): string {
  const received = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(received) ? received[0] : received;
  const id =
    candidate && SAFE_REQUEST_ID.test(candidate) ? candidate : randomUUID();

  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}
