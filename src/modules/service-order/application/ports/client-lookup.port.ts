export abstract class ClientLookupPort {
  abstract exists(clientId: string): Promise<boolean>;
  abstract isActive(clientId: string): Promise<boolean>;
}
