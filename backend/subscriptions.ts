// Tracks which client watches which symbol, so upstream streams are opened once and released when unused

const SUPPORTED_SYMBOL = /^[A-Z0-9]{1,20}USDT$/;

export function isSupportedSymbol(symbol: string): boolean {
  return SUPPORTED_SYMBOL.test(symbol);
}

export class SubscriptionRegistry<Client> {
  private clients = new Map<Client, Set<string>>();

  constructor(private readonly maxSymbolsPerClient = 20) {}

  get clientCount(): number {
    return this.clients.size;
  }

  addClient(client: Client): void {
    this.clients.set(client, new Set());
  }

  /** Returns false when the client is already at its symbol limit. */
  subscribe(client: Client, symbol: string): boolean {
    const symbols = this.clients.get(client);
    if (!symbols) return false;
    if (!symbols.has(symbol) && symbols.size >= this.maxSymbolsPerClient) return false;
    symbols.add(symbol);
    return true;
  }

  /** Returns true when no client watches the symbol any more. */
  unsubscribe(client: Client, symbol: string): boolean {
    this.clients.get(client)?.delete(symbol);
    return !this.isWatched(symbol);
  }

  /** Removes the client and returns the symbols nobody watches any more. */
  removeClient(client: Client): string[] {
    const symbols = this.clients.get(client);
    this.clients.delete(client);
    if (!symbols) return [];
    return [...symbols].filter((symbol) => !this.isWatched(symbol));
  }

  isSubscribed(client: Client, symbol: string): boolean {
    return this.clients.get(client)?.has(symbol) ?? false;
  }

  isWatched(symbol: string): boolean {
    for (const symbols of this.clients.values()) {
      if (symbols.has(symbol)) return true;
    }
    return false;
  }

  subscribersOf(symbol: string): Client[] {
    const result: Client[] = [];
    for (const [client, symbols] of this.clients) {
      if (symbols.has(symbol)) result.push(client);
    }
    return result;
  }

  allClients(): Client[] {
    return [...this.clients.keys()];
  }

  watchedSymbols(): string[] {
    const all = new Set<string>();
    for (const symbols of this.clients.values()) symbols.forEach((s) => all.add(s));
    return [...all];
  }
}
