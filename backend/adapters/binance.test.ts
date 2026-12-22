import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { FakeSocket } = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { EventEmitter } = require('events');
  class FakeSocket extends EventEmitter {
    static OPEN = 1;
    static CLOSED = 3;
    static instances: FakeSocket[] = [];
    readyState = 0;
    sent: any[] = [];
  
    constructor(public url: string) {
      super();
      FakeSocket.instances.push(this);
    }
  
    send(data: string) {
      this.sent.push(JSON.parse(data));
    }
  
    open() {
      this.readyState = FakeSocket.OPEN;
      this.emit('open');
    }
  
    close() {
      if (this.readyState === FakeSocket.CLOSED) return;
      this.readyState = FakeSocket.CLOSED;
      // ws emits 'close' asynchronously, after the closing handshake
      queueMicrotask(() => this.emit('close'));
    }
  
    terminate() {
      this.close();
    }
  
    // Simulates the remote end dropping the connection
    drop() {
      this.close();
    }
  }
  return { FakeSocket };
});

vi.mock('ws', () => ({ default: FakeSocket }));
vi.mock('axios', () => ({ default: { get: vi.fn(() => new Promise(() => {})) } }));

import { BinanceAdapter } from './binance';

const spotSockets = () => FakeSocket.instances.filter((s) => s.url.startsWith('wss://stream.binance.com'));
const futuresSockets = () => FakeSocket.instances.filter((s) => s.url.startsWith('wss://fstream.binance.com'));
const lastSpot = () => spotSockets()[spotSockets().length - 1];
const lastFutures = () => futuresSockets()[futuresSockets().length - 1];
const subscribedParams = (s: FakeSocket) =>
  s.sent.filter((m) => m.method === 'SUBSCRIBE').flatMap((m) => m.params);

async function connected() {
  const adapter = new BinanceAdapter({});
  const p = adapter.connect();
  lastSpot().open();
  await p;
  lastFutures().open();
  return adapter;
}

describe('BinanceAdapter reconnect', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reconnects after the spot socket drops and resubscribes every stream', async () => {
    const adapter = await connected();
    await adapter.subscribe('BTCUSDT', 'crypto');
    await adapter.subscribe('ETHUSDT', 'crypto');

    lastSpot().drop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(spotSockets()).toHaveLength(2);

    lastSpot().open();
    await vi.advanceTimersByTimeAsync(0);
    lastFutures().open();

    expect(subscribedParams(lastSpot())).toEqual(
      expect.arrayContaining([
        'btcusdt@trade', 'btcusdt@depth20@100ms', 'btcusdt@ticker',
        'ethusdt@trade', 'ethusdt@depth20@100ms', 'ethusdt@ticker',
      ]),
    );
    expect(subscribedParams(lastFutures())).toEqual(
      expect.arrayContaining(['btcusdt@forceOrder', 'ethusdt@forceOrder']),
    );
  });

  it('keeps only one futures socket open across reconnects', async () => {
    await connected();

    lastSpot().drop();
    await vi.advanceTimersByTimeAsync(1000);
    lastSpot().open();
    await vi.advanceTimersByTimeAsync(10_000);

    const open = futuresSockets().filter((s) => s.readyState !== FakeSocket.CLOSED);
    expect(open).toHaveLength(1);
  });

  it('does not reconnect after an intentional disconnect', async () => {
    const adapter = await connected();
    await adapter.disconnect();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(spotSockets()).toHaveLength(1);
    expect(futuresSockets()).toHaveLength(1);
  });

  it('keeps retrying with a capped delay when reconnects keep failing', async () => {
    await connected();
    lastSpot().drop();

    // Each attempt fails: the socket closes before it opens
    for (let i = 0; i < 15; i++) {
      await vi.advanceTimersByTimeAsync(30_000);
      lastSpot().emit('error', new Error('refused'));
      lastSpot().close();
    }
    await vi.advanceTimersByTimeAsync(30_000);

    expect(spotSockets().length).toBeGreaterThanOrEqual(17);
  });
});
