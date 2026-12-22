import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

function cli(...args) {
  const child = spawnSync(process.execPath, ['--import', './test/offline.mjs', 'dist/cli.js', ...args], { encoding: 'utf8' });
  if (child.error) throw child.error;
  return child;
}

test('documented fixture command exactly reproduces the captured README output', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const [, args] = readme.match(/^npx slippage-estimator (.+--fixture)$/m);
  const [, output] = readme.match(/```text\n([\s\S]*?\n)```/);
  const { status, stderr, stdout } = cli(...args.split(' '));
  assert.equal(stderr, '');
  assert.equal(status, 0);
  assert.equal(stdout, output);
});
test('JSON supports sell notional, venue selection, perp, depth and level details', () => {
  const { status, stdout } = cli('--symbol', 'BTC/USDT', '--fixture', '--notional', '90000', '--side', 'sell',
    '--market', 'perp', '--depth', '1', '--exchanges', 'gate,kraken', '--format', 'json', '--breakdown');
  assert.equal(status, 0);
  const { results, market, quoteQty, depth, side } = JSON.parse(stdout);
  assert.deepEqual([market, quoteQty, depth, side], ['perp', '90000', 1, 'sell']);
  assert.deepEqual(results.map(r => r.exchange), ['gate', 'kraken']);
  for (const { estimate } of results) {
    assert.equal(estimate.fullyFilled, false);
    assert.equal(estimate.breakdown.length, 1);
    assert.equal(estimate.filledQuote, estimate.breakdown[0].quote);
  }
});
test('help and venue failure exit codes', () => {
  const help = cli('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--fixture/);
  const unavailable = cli('ETH/USD', '--fixture', '--qty', '1', '--format', 'json');
  assert.equal(unavailable.status, 1);
  assert.ok(JSON.parse(unavailable.stdout).results.every(row => row.error));
});
test('invalid arguments fail before fetching books', () => {
  for (const args of [[], ['--qty', '1', '--notional', '1'], ['--qty', '0'], ['--qty', '1', '--depth', '1.5'],
    ['--qty', '2', '--side', 'bid'], ['--qty', '2', '--market', 'future'], ['--qty', '2', '--format', 'csv'],
    ['--qty', '1', '--exchanges', 'gate,unknown'], ['BTC', '--qty', '1'], ['--api-key', 'placeholder'],
    ['BTC/USD', '--symbol', 'ETH/USD', '--qty', '1']]) {
    const child = cli(...args);
    assert.equal(child.status, 2, args.join(' '));
    assert.equal(child.stdout, '');
    assert.match(child.stderr, /^slippage-estimator:/);
  }
});
