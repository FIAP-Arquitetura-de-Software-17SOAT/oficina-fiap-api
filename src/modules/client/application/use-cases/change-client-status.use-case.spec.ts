import { Client } from '../../domain/entities/client.entity';
import { ClientStatus } from '../../domain/enums/client-status.enum';
import { ClientRepositoryPort } from '../ports/client-repository.port';
import { ChangeClientStatusUseCase } from './change-client-status.use-case';

const ID = '4f0d3c2a-1b2c-4d5e-8f90-1a2b3c4d5e6f';

const makeRepository = (client: Client | null) => ({
  findById: jest.fn().mockResolvedValue(client),
  update: jest.fn().mockImplementation((c: Client) => c),
});

const useCaseWith = (repository: ReturnType<typeof makeRepository>) =>
  new ChangeClientStatusUseCase(repository as unknown as ClientRepositoryPort);

const restored = (status = ClientStatus.ACTIVE) =>
  Client.restore(ID, {
    name: 'Maria Silva',
    document: '52998224725',
    email: 'maria@example.com',
    phone: '11999998888',
    status,
  });

describe('ChangeClientStatusUseCase', () => {
  it('desativa o cliente e persiste a mudança', async () => {
    const repository = makeRepository(restored());

    const result = await useCaseWith(repository).execute(
      ID,
      ClientStatus.INACTIVE,
    );

    expect(result.isActive()).toBe(false);
    expect(repository.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: ClientStatus.INACTIVE }),
    );
  });

  it('reativa o cliente', async () => {
    const repository = makeRepository(restored(ClientStatus.INACTIVE));

    const result = await useCaseWith(repository).execute(
      ID,
      ClientStatus.ACTIVE,
    );

    expect(result.isActive()).toBe(true);
  });

  it('CLIENT_NOT_FOUND quando o cliente não existe', async () => {
    const repository = makeRepository(null);

    await expect(
      useCaseWith(repository).execute(ID, ClientStatus.INACTIVE),
    ).rejects.toMatchObject({ code: 'CLIENT_NOT_FOUND' });
    expect(repository.update).not.toHaveBeenCalled();
  });
});
