import { describe, expect, it, vi } from 'vitest';
import { PaperTradingEngine } from './PaperTradingEngine';

vi.spyOn(console, 'warn').mockImplementation(() => {});

function engineWithQuote(symbol: string, bid: number, ask: number) {
  const engine = new PaperTradingEngine(100000, { slippageEnabled: false, commissionEnabled: false });
  engine.processMarketData(symbol, bid, ask);
  return engine;
}

describe('PaperTradingEngine risk checks on market orders', () => {
  it('sizes a market order with the current quote, not a fixed placeholder price', () => {
    const engine = engineWithQuote('SOLUSDT', 149.9, 150);
    // 5 SOL is about $750, far below the $50K order limit
    expect(engine.placeOrder('SOLUSDT', 'buy', 'market', 5)).not.toBeNull();
  });

  it('still rejects a market order whose real notional is over the limit', () => {
    const engine = engineWithQuote('BTCUSDT', 89990, 90000);
    expect(engine.placeOrder('BTCUSDT', 'buy', 'market', 1)).toBeNull();
  });

  it('rejects a market order when there is no quote to size it with', () => {
    const engine = new PaperTradingEngine();
    expect(engine.placeOrder('SOLUSDT', 'buy', 'market', 5)).toBeNull();
  });

  it('lets a position be closed after the daily loss limit locks new trades', () => {
    const engine = engineWithQuote('SOLUSDT', 149.9, 150);
    engine.placeOrder('SOLUSDT', 'buy', 'market', 5);
    engine.processMarketData('SOLUSDT', 149.9, 150);
    expect(engine.getPosition('SOLUSDT')?.side).toBe('long');

    engine.setConfig({ maxDailyLoss: 0 });

    expect(engine.placeOrder('SOLUSDT', 'buy', 'market', 1)).toBeNull();
    expect(engine.placeOrder('SOLUSDT', 'sell', 'market', 5)).not.toBeNull();
  });

  it('does not let an oversized order skip the limits by starting as a reduction', () => {
    const engine = engineWithQuote('SOLUSDT', 149.9, 150);
    engine.placeOrder('SOLUSDT', 'buy', 'market', 5);
    engine.processMarketData('SOLUSDT', 149.9, 150);

    // Selling 1000 SOL would close the 5 long and open a ~$150K short
    expect(engine.placeOrder('SOLUSDT', 'sell', 'market', 1000)).toBeNull();
  });
});
