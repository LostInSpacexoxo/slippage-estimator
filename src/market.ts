import type { OrderBook } from './walker.js';

export const exchanges = Object.freeze(['gate', 'kucoin', 'coinbase', 'kraken', 'htx', 'hyperliquid'] as const);
export type Exchange = typeof exchanges[number];
export type Market = 'spot' | 'perp';
export interface BookRequest { base: string; quote: string; market: Market; depth: number }
export interface VenueBook extends OrderBook { instrument: string; base: string; quote: string }

export function route(exchange: Exchange, market: Market, base: string, requested: string, depth: number): BookRequest {
  let quote = requested;
  if (['USD', 'USDT', 'USDC'].includes(requested)) {
    switch (exchange) {
      case 'gate': case 'kucoin': case 'htx':
        if (market === 'perp' || requested === 'USD') quote = 'USDT';
        break;
      case 'coinbase':
        quote = market === 'spot' ? 'USD' : 'USDC';
        break;
      case 'kraken':
        if (market === 'perp') quote = 'USD';
        break;
      case 'hyperliquid':
        quote = market === 'spot' ? 'USDC' : 'USD';
        break;
    }
  } else if (market === 'perp') {
    throw new Error(`No supported linear perpetual for ${base}/${requested}`);
  }
  if (exchange === 'hyperliquid' && market === 'spot') {
    if (base === 'BTC') base = 'UBTC';
    if (base === 'ETH') base = 'UETH';
  }
  if (base === quote) throw new Error(`Unavailable pair ${base}/${quote}`);
  return { base, quote, market, depth };
}
