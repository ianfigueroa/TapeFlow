import { describe, expect, it } from 'vitest';
import { SubscriptionRegistry, isSupportedSymbol } from './subscriptions';

describe('SubscriptionRegistry', () => {
  it('releases every symbol a disconnecting client was the only watcher of', () => {
    const reg = new SubscriptionRegistry<string>();
    reg.addClient('a');
    reg.addClient('b');
    reg.subscribe('a', 'BTCUSDT');
    reg.subscribe('a', 'ETHUSDT');
    reg.subscribe('b', 'ETHUSDT');

    expect(reg.removeClient('a')).toEqual(['BTCUSDT']);
    expect(reg.watchedSymbols()).toEqual(['ETHUSDT']);
  });

  it('reports a symbol as released only when its last watcher unsubscribes', () => {
    const reg = new SubscriptionRegistry<string>();
    reg.addClient('a');
    reg.addClient('b');
    reg.subscribe('a', 'BTCUSDT');
    reg.subscribe('b', 'BTCUSDT');

    expect(reg.unsubscribe('a', 'BTCUSDT')).toBe(false);
    expect(reg.unsubscribe('b', 'BTCUSDT')).toBe(true);
  });

  it('refuses new symbols past the per-client limit but allows repeats', () => {
    const reg = new SubscriptionRegistry<string>(2);
    reg.addClient('a');
    expect(reg.subscribe('a', 'BTCUSDT')).toBe(true);
    expect(reg.subscribe('a', 'ETHUSDT')).toBe(true);
    expect(reg.subscribe('a', 'SOLUSDT')).toBe(false);
    expect(reg.subscribe('a', 'BTCUSDT')).toBe(true);
  });

  it('lists only the clients watching a symbol', () => {
    const reg = new SubscriptionRegistry<string>();
    reg.addClient('a');
    reg.addClient('b');
    reg.subscribe('a', 'BTCUSDT');
    expect(reg.subscribersOf('BTCUSDT')).toEqual(['a']);
  });
});

describe('isSupportedSymbol', () => {
  it('accepts plain USDT pairs', () => {
    expect(isSupportedSymbol('BTCUSDT')).toBe(true);
    expect(isSupportedSymbol('1000PEPEUSDT')).toBe(true);
  });

  it('rejects anything that is not a plain USDT pair', () => {
    for (const s of ['USDT', 'BTC/USDT', 'btcusdt@depthUSDT', 'BTCUSDC', '', 'A'.repeat(30) + 'USDT']) {
      expect(isSupportedSymbol(s)).toBe(false);
    }
  });
});
