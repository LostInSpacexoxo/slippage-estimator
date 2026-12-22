import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSlippage } from '../dist/walker.js';

const book = { bids: [['95', '3'], ['99', '1']], asks: [['103', '2'], ['101', '1']] };
const walk = options => estimateSlippage(book, options);
test('buy consumes the cheapest asks and reports benchmarks and breakdown', () => {
  const sample = { bids: [['75', '1']], asks: [['135', '2'], ['125', '1']] };
  assert.deepEqual(estimateSlippage(sample, { side: 'buy', baseQty: '2', breakdown: true }), {
    bestBid: '75', bestAsk: '125', midPrice: '100', spreadBps: '5000', vwap: '130',
    worstPrice: '135', slippageVsBestBps: '400',
    slippageVsMidBps: '3000', filledBase: '2', filledQuote: '260', unfilledBase: '0',
    unfilledQuote: '0', levelsConsumed: 2, fullyFilled: true,
    breakdown: [{ price: '125', base: '1', quote: '125' }, { price: '135', base: '1', quote: '135' }]
  });
});
test('sell sorts ascending input bids, partial base fill has adverse slippage', () => {
  const x = walk({ side: 'sell', baseQty: '5' });
  assert.equal(x.vwap, '96');
  assert.equal(x.slippageVsMidBps, '400');
  assert.equal(x.worstPrice, '95');
  assert.equal(x.filledQuote, '384');
  assert.equal(x.unfilledBase, '1');
  assert.equal(x.unfilledQuote, null);
  assert.equal(x.fullyFilled, false);
  assert.equal('breakdown' in x, false);
});
test('sell to a quote target can split a level', () => {
  const x = walk({ side: 'sell', quoteQty: '146.5' });
  assert.equal(x.filledBase, '1.5');
  assert.equal(x.filledQuote, '146.5');
  assert.equal(x.levelsConsumed, 2);
  assert.equal(x.fullyFilled, true);
});
test('buy spends exactly the quote budget even for a recurring quotient', () => {
  const x = estimateSlippage({ bids: [], asks: [['3', '1']] }, { side: 'buy', quoteQty: '1' });
  assert.equal(x.filledQuote, '1');
  assert.equal(x.vwap, '3');
  assert.equal(x.slippageVsBestBps, '0');
  assert.equal(x.midPrice, null);
  assert.equal(x.fullyFilled, true);
});
test('quote residual after exhaustion and empty execution side', () => {
  const x = walk({ side: 'buy', quoteQty: '309' });
  assert.equal(x.unfilledQuote, '2');
  assert.equal(x.unfilledBase, null);
  const empty = estimateSlippage({ bids: [], asks: book.asks }, { side: 'sell', quoteQty: '9' });
  assert.equal(empty.vwap, null);
  assert.equal(empty.worstPrice, null);
  assert.equal(empty.filledQuote, '0');
  assert.equal(empty.unfilledQuote, '9');
  assert.equal(empty.levelsConsumed, 0);
});
test('preserves decimals beyond binary64 and decimal.js default precision', () => {
  const x = estimateSlippage({ bids: [], asks: [['3.100000000000000000001', '0.2']] },
    { side: 'buy', baseQty: '0.1' });
  assert.equal(x.filledQuote, '0.3100000000000000000001');
});
test('validates both sides and requires exactly one positive finite quantity', () => {
  for (const options of [{}, { baseQty: '0' }, { baseQty: '-2' }, { quoteQty: 'Infinity' },
    { baseQty: 'NaN' }, { baseQty: '1', quoteQty: '1' }]) {
    assert.throws(() => walk({ side: 'buy', ...options }));
  }
  assert.throws(() => walk({ side: 'bid', baseQty: '1' }));
  for (const level of [['0', '1'], ['1', '-1'], ['NaN', '1']]) {
    assert.throws(() => estimateSlippage({ asks: book.asks, bids: [level] }, { side: 'buy', baseQty: '1' }));
  }
});
