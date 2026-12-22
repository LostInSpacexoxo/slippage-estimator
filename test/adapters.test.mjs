import test from 'node:test';
import assert from 'node:assert/strict';
import { RestClient as Gate } from 'gateio-api';
import { SpotClient as KuSpot, FuturesClient as KuFutures } from 'kucoin-api';
import { CBAdvancedTradeClient as CbSpot, CBAdvancedTradeGlobalClient as CbGlobal } from 'coinbase-api';
import { SpotClient as KSpot, DerivativesClient as KFuture } from '@siebly/kraken-api';
import { SpotClient as HtxSpot, FuturesClient as HtxFuture } from '@siebly/htx-api';
import { RestClient as Hyper } from '@siebly/hyperliquid-api';
import { compareSlippage } from 'slippage-estimator';
import { transport } from '../dist/venues/shared.js';

const tuples = { bids: [['95', '3'], ['99', '2']], asks: [['101', '1']] };
function reshape(fn) { return { bids: tuples.bids.map(fn), asks: tuples.asks.map(fn) }; }
const asObjects = reshape(([price, size]) => ({ price, size }));
const futures = { settle: 'usdt', contract: 'BTC_USDT' };
const kuSymbol = { symbol: 'XBTUSDTM' };
const krSymbol = { symbol: 'PF_XBTUSD' };
const contract_code = 'BTC-USDT';
const cbInstrument = { is_active: true, base_currency: 'BTC', quote_currency: 'USDC', instrument_type: 'linear',
  settlement_period: 'perpetual', kind: 'future', instrument_name: 'BTC_USDC-PERPETUAL', contract_size: 0.0001 };

async function check(t, exchange, market, instrument, calls, expectedBase = '2') {
  const mocks = calls.map(([Client, method, args, response]) =>
    t.mock.method(Client.prototype, method, async (...actual) => {
      assert.deepEqual(actual, args === undefined ? [] : [args]);
      return response;
    }));
  const { results: [row] } = await compareSlippage({ symbol: 'BTC/USD', exchanges: [exchange],
    market, side: 'sell', baseQty: '10', depth: 1 });
  assert.equal(row.error, undefined);
  assert.equal(row.instrument, instrument);
  assert.equal(row.estimate.bestBid, '99');
  assert.equal(row.estimate.bestAsk, '101');
  assert.equal(row.estimate.filledBase, expectedBase);
  assert.equal(row.estimate.vwap, '99');
  for (const mock of mocks) assert.equal(mock.mock.callCount(), 1);
}

test('Gate spot', t => check(t, 'gate', 'spot', 'BTC_USDT', [
  [Gate, 'getSpotOrderBook', { currency_pair: 'BTC_USDT', limit: 1 }, tuples]
]));
test('Gate linear contract counts', t => check(t, 'gate', 'perp', 'BTC_USDT', [
  [Gate, 'getFuturesContract', futures, { type: 'direct', quanto_multiplier: '0.001' }],
  [Gate, 'getFuturesOrderBook', { ...futures, limit: 1 }, reshape(([p, s]) => ({ p, s }))]
], '0.002'));
test('KuCoin spot partial public snapshot', t => check(t, 'kucoin', 'spot', 'BTC-USDT', [
  [KuSpot, 'getOrderBookLevel20', { symbol: 'BTC-USDT' }, { data: tuples }]
]));
test('KuCoin XBT linear contract counts', t => check(t, 'kucoin', 'perp', 'XBTUSDTM', [
  [KuFutures, 'getSymbol', kuSymbol, { data: { multiplier: 0.01, isInverse: false, quoteCurrency: 'USDT', expireDate: null } }],
  [KuFutures, 'getPartOrderBookLevel2Depth20', kuSymbol, { data: tuples }]
], '0.02'));
test('Coinbase public spot pricebook', t => check(t, 'coinbase', 'spot', 'BTC-USD', [
  [CbSpot, 'getPublicProductBook', { product_id: 'BTC-USD', limit: 1 }, { pricebook: asObjects }]
]));
test('Coinbase Global selects active linear perp with amounts already in BTC', t =>
  check(t, 'coinbase', 'perp', cbInstrument.instrument_name, [
    [CbGlobal, 'getInstruments', { currency: 'USDC', kind: 'future' }, [
      { ...cbInstrument, instrument_type: 'reversed', instrument_name: 'inverse' },
      { ...cbInstrument, settlement_period: 'month', instrument_name: 'dated' }, cbInstrument
    ]],
    [CbGlobal, 'getOrderBook', { instrument_name: cbInstrument.instrument_name, depth: 1 }, tuples]
  ]));
test('Kraken spot extracts exchange-named result and ignores level timestamps', t => check(t, 'kraken', 'spot', 'XBTUSD', [
  [KSpot, 'getOrderBook', { pair: 'XBTUSD', count: 1 }, { error: [], result: { XXBTZUSD: reshape(row => [...row, 123]) } }]
]));
test('Kraken perpetual sorts ascending bids before limiting depth and scales contracts', t =>
  check(t, 'kraken', 'perp', krSymbol.symbol, [
    [KFuture, 'getInstruments', undefined, { instruments: [{ symbol: 'pf_xbtusd', tradeable: true, contractSize: 0.1, type: 'flexible_futures' }] }],
    [KFuture, 'getOrderbook', krSymbol, { orderBook: tuples }]
  ], '0.2'));
test('HTX unaggregated spot', t => check(t, 'htx', 'spot', 'btcusdt', [
  [HtxSpot, 'getMarketDepth', { symbol: 'btcusdt', type: 'step0' }, { tick: tuples }]
]));
test('HTX linear swap selects matching contract size', t => check(t, 'htx', 'perp', contract_code, [
  [HtxFuture, 'getLinearSwapContractInfo', { contract_code, business_type: 'swap' },
    { data: [{ contract_code: 'ETH-USDT', contract_size: 1 }, { contract_code, contract_size: 0.025 }] }],
  [HtxFuture, 'getLinearSwapMarketDepth', { contract_code, type: 'step0' }, { tick: tuples }]
], '0.05'));
for (const [market, name, coin] of [['spot', 'UBTC/USDC', '@142'], ['perp', 'BTC', 'BTC']]) {
  const { bids, asks } = reshape(([px, sz]) => ({ px, sz, n: 9 }));
  test(`Hyperliquid ${market} resolves the coin and reads native base sizes`, t => check(t, 'hyperliquid', market, coin, [
    [Hyper, 'resolveAsset', name, { kind: market, canonicalName: coin }],
    [Hyper, 'getOrderBook', { coin }, { coin, levels: [bids, asks] }]
  ]));
}

test('SDK transport retains unquoted decimal literals and exact large integers', () => {
  assert.deepEqual(transport.transformResponse('{"levels":[[123.0000000000000000001,9007199254740993]],"index":2}'),
    { levels: [['123.0000000000000000001', '9007199254740993']], index: 2 });
});
test('KuCoin chooses public depth 100 for depth 50', async t => {
  const mock = t.mock.method(KuSpot.prototype, 'getOrderBookLevel100', async () => ({ data: tuples }));
  const { results } = await compareSlippage({ side: 'buy', quoteQty: '2', symbol: 'ETH/USDT', exchanges: ['kucoin'], depth: 50 });
  assert.equal(results[0].estimate.fullyFilled, true);
  assert.deepEqual(mock.mock.calls[0].arguments, [{ symbol: 'ETH-USDT' }]);
});
test('missing contract multiplier fails the venue without inventing a base size', async t => {
  t.mock.method(Gate.prototype, 'getFuturesContract', async () => ({ type: 'direct' }));
  t.mock.method(Gate.prototype, 'getFuturesOrderBook', async () => ({ bids: [], asks: [] }));
  const { results } = await compareSlippage({ side: 'buy', baseQty: '1', symbol: 'ETH/USD', exchanges: ['gate'], market: 'perp' });
  assert.match(results[0].error, /contract multiplier/);
});

test('Coinbase Global requests the next supported bucket and walks only the requested depth', async t => {
  t.mock.method(CbGlobal.prototype, 'getInstruments', async () => [cbInstrument]);
  const mock = t.mock.method(CbGlobal.prototype, 'getOrderBook', async () => ({
    bids: [], asks: [[4, 1], [1, 1], [3, 1], [2, 1], [5, 1]]
  }));
  const { results: [row] } = await compareSlippage({ side: 'buy', baseQty: '4', symbol: 'BTC/USD',
    market: 'perp', exchanges: ['coinbase'], depth: 3 });
  assert.equal(mock.mock.calls[0].arguments[0].depth, 5);
  assert.equal(row.estimate.filledQuote, '6');
  assert.equal(row.estimate.unfilledBase, '1');
});
