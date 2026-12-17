import { ClientStatus as PrismaClientStatus } from '../../../../../generated/prisma/enums';
import { Client } from '../../domain/entities/client.entity';
import { ClientStatus } from '../../domain/enums/client-status.enum';

/** O domínio não conhece o enum gerado pelo Prisma: a conversão mora aqui. */
const toPrismaStatus: Record<ClientStatus, PrismaClientStatus> = {
  [ClientStatus.ACTIVE]: 'ACTIVE',
  [ClientStatus.INACTIVE]: 'INACTIVE',
};

interface ClientRow {
  id: string;
  name: string;
  document: string;
  email: string;
  phone: string;
  status: PrismaClientStatus;
  createdAt: Date;
  updatedAt: Date;
}

export class ClientPersistenceMapper {
  static toPersistence(client: Client): ClientRow {
    return {
      id: client.getId(),
      name: client.getName(),
      document: client.getDocument().getValue(),
      email: client.getEmail().getValue(),
      phone: client.getPhone(),
      status: toPrismaStatus[client.getStatus()],
      createdAt: client.getCreatedAt(),
      updatedAt: client.getUpdatedAt(),
    };
  }

  static toUpdate(client: Client) {
    return {
      name: client.getName(),
      email: client.getEmail().getValue(),
      phone: client.getPhone(),
      status: toPrismaStatus[client.getStatus()],
      updatedAt: client.getUpdatedAt(),
    };
  }

  static toDomain(row: ClientRow): Client {
    return Client.restore(row.id, {
      name: row.name,
      document: row.document,
      email: row.email,
      phone: row.phone,
      status: ClientStatus[row.status],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
