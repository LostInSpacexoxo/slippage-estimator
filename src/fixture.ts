import type { BookRequest, Exchange, VenueBook } from './market.js';

// Synthetic BTC snapshots in normalized base units. Keeping two levels makes
// both the first fill and the cost of crossing to the second level inspectable.
const samples = {
  gate:        ['59998', '60000', '60006', '0.5'],
  kucoin:      ['59997', '60001', '60005', '0.4'],
  coinbase:    ['59999', '60002', '60008', '0.6'],
  kraken:      ['59996', '60000', '60004', '0.3'],
  htx:         ['59995', '60003', '60010', '0.5'],
  hyperliquid: ['59998', '60001', '60007', '0.8']
} as const;

export function fixture(exchange: Exchange, r: BookRequest): VenueBook {
  if (!['BTC', 'UBTC'].includes(r.base) || !['USD', 'USDT', 'USDC'].includes(r.quote)) {
    throw new Error('Fixture available for BTC with a USD, USDT or USDC quote');
  }
  const [bid, ask, nextAsk, size] = samples[exchange];
  return { instrument: `${r.base}/${r.quote}`, base: r.base, quote: r.quote,
    bids: [[bid, size], ['59990', '1']], asks: [[ask, size], [nextAsk, '1']] };
}
