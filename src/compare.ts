import { D, estimateSlippage, validateOrder, type Estimate, type Order } from './walker.js';
import { exchanges, route, type BookRequest, type Exchange, type Market, type VenueBook } from './market.js';
import { fixture } from './fixture.js';

export type CompareOptions = Order & {
  symbol: string;
  market?: Market;
  exchanges?: readonly Exchange[];
  fixture?: boolean;
};
export type VenueResult =
  | { exchange: Exchange; instrument: string; base: string; quote: string; estimate: Estimate }
  | { exchange: Exchange; error: string };

const live: Record<Exchange, (request: BookRequest) => Promise<VenueBook>> = {
  gate: async r => (await import('./venues/gate.js')).gate(r),
  kucoin: async r => (await import('./venues/kucoin.js')).kucoin(r),
  coinbase: async r => (await import('./venues/coinbase.js')).coinbase(r),
  kraken: async r => (await import('./venues/kraken.js')).kraken(r),
  htx: async r => (await import('./venues/htx.js')).htx(r),
  hyperliquid: async r => (await import('./venues/hyperliquid.js')).hyperliquid(r)
};

function rank(a: VenueResult, b: VenueResult, order: Order): number {
  if ('error' in a) return 'error' in b ? 0 : 1;
  if ('error' in b) return -1;
  const x = a.estimate, y = b.estimate;
  if (x.fullyFilled !== y.fullyFilled) return x.fullyFilled ? -1 : 1;
  if (!x.fullyFilled) {
    const unit = order.baseQty === undefined ? 'filledQuote' : 'filledBase';
    const fill = new D(y[unit]).cmp(x[unit]);
    if (fill) return fill;
  }
  if (x.vwap === null || y.vwap === null) return 0;
  const price = new D(x.vwap).cmp(y.vwap);
  if (price) return order.side === 'buy' ? price : -price;
  return new D(x.slippageVsBestBps!).cmp(y.slippageVsBestBps!);
}

function venueError(reason: unknown): string {
  if (typeof reason === 'string') return reason;
  if (typeof reason === 'object' && reason) {
    const { body, message, code } = reason as { body?: Record<string, unknown>; message?: unknown; code?: unknown };
    for (const detail of [body?.['err-msg'], body?.msg, body?.message, body?.label, body?.error, message]) {
      if (typeof detail === 'string' && detail.trim()) return detail;
    }
    if (typeof code === 'number') return `Public order book unavailable (HTTP ${code})`;
  }
  return 'Public order book unavailable';
}

export async function compareSlippage(options: CompareOptions) {
  const size = validateOrder(options).toString();
  const symbol = options.symbol.trim().toUpperCase();
  const match = /^([A-Z0-9]+)\/([A-Z0-9]+)$/.exec(symbol);
  if (!match || match[1] === match[2]) throw new Error('symbol must be BASE/QUOTE with two different assets');
  const market = options.market ?? 'spot';
  if (market !== 'spot' && market !== 'perp') throw new Error('market must be spot or perp');
  const selected = options.exchanges ?? exchanges;
  if (!selected.length || selected.some(e => !exchanges.includes(e))) {
    throw new Error(`exchanges must be selected from ${exchanges.join(', ')}`);
  }
  const depth = options.depth ?? 50;
  const source = options.fixture ? 'fixture' : 'live';
  const results = await Promise.all([...new Set(selected)].map(async (exchange): Promise<VenueResult> => {
    try {
      const request = route(exchange, market, match[1]!, match[2]!, depth);
      const book = options.fixture ? fixture(exchange, request) : await live[exchange](request);
      const { instrument, base, quote } = book;
      return { exchange, instrument, base, quote, estimate: estimateSlippage(book, { ...options, depth }) };
    } catch (reason) {
      return { exchange, error: venueError(reason) };
    }
  }));
  return {
    source, symbol, market, side: options.side, depth,
    ...(options.baseQty !== undefined ? { baseQty: size } : { quoteQty: size }),
    results: results.sort((a, b) => rank(a, b, options))
  };
}
