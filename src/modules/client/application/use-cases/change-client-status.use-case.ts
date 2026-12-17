import { Client } from '../../domain/entities/client.entity';
import { ClientStatus } from '../../domain/enums/client-status.enum';
import { ClientRepositoryPort } from '../ports/client-repository.port';
import { FindClientUseCase } from './find-client.use-case';

export class ChangeClientStatusUseCase {
  constructor(private readonly clients: ClientRepositoryPort) {}

  async execute(id: string, status: ClientStatus): Promise<Client> {
    const client = await new FindClientUseCase(this.clients).execute(id);

    if (status === ClientStatus.ACTIVE) {
      client.activate();
    } else {
      client.deactivate();
    }

    return this.clients.update(client);
  }
}
