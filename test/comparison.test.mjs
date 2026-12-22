import test from 'node:test';
import assert from 'node:assert/strict';
import { RestClient as Gate } from 'gateio-api';
import { SpotClient as KuCoin } from 'kucoin-api';
import { CBAdvancedTradeClient as Coinbase } from 'coinbase-api';
import { compareSlippage } from 'slippage-estimator';

const options = { side: 'buy', quoteQty: '100', symbol: 'btc/usd', exchanges: ['gate', 'kucoin', 'coinbase'] };
function book(price, size) { return { bids: [['1', '1']], asks: [[price, size]] }; }

test('starts venues concurrently, preserves the SDK reason and ranks full before partial', { timeout: 5000 }, async t => {
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  t.mock.method(Gate.prototype, 'getSpotOrderBook', async () => { await waiting; return book('2', '1'); });
  t.mock.method(KuCoin.prototype, 'getOrderBookLevel100', async () => { release(); return { data: book('5', '20') }; });
  t.mock.method(Coinbase.prototype, 'getPublicProductBook', async () => { throw { message: 'Bad Request', body: { message: 'Unknown pair' } }; });
  const result = await compareSlippage(options);
  assert.deepEqual(result.results.map(r => r.exchange), ['kucoin', 'gate', 'coinbase']);
  assert.deepEqual(result.results[2], { exchange: 'coinbase', error: 'Unknown pair' });
  assert.equal(result.symbol, 'BTC/USD');
  assert.equal(result.results[0].quote, 'USDT');
});
test('partial ranking prefers greater fill in the requested unit', async t => {
  t.mock.method(Gate.prototype, 'getSpotOrderBook', async () => book('2', '2'));
  t.mock.method(KuCoin.prototype, 'getOrderBookLevel100', async () => ({ data: book('5', '1') }));
  const two = { ...options, exchanges: ['gate', 'kucoin'] };
  const quote = await compareSlippage(two);
  const base = await compareSlippage({ ...two, quoteQty: undefined, baseQty: '10' });
  assert.equal(quote.results[0].exchange, 'kucoin');
  assert.equal(base.results[0].exchange, 'gate');
});
test('full fills sort by the lowest buy and highest sell VWAP', async () => {
  for (const side of ['buy', 'sell']) {
    const { results } = await compareSlippage({ symbol: 'BTC/USD', side, baseQty: '1', fixture: true });
    assert.equal(results.length, 6);
    assert.ok(results.every(r => r.estimate.fullyFilled));
    const prices = results.map(r => r.estimate.vwap);
    // These fixture prices have equal integer-part lengths.
    assert.deepEqual(prices, side === 'buy' ? prices.toSorted() : prices.toSorted().reverse());
  }
});
