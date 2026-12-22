#!/usr/bin/env node
import { parseArgs, stripVTControlCharacters } from 'node:util';
import { compareSlippage } from './compare.js';
import { exchanges, type Exchange } from './market.js';
import { D } from './walker.js';

const help = `Usage: slippage-estimator [BASE/QUOTE] (--qty BASE | --notional QUOTE) [options]

  --symbol BASE/QUOTE  Trading pair (default BTC/USDT)
  --market spot|perp   Market type (default spot)
  --side buy|sell      Taker side (default buy)
  --qty BASE           Base quantity to buy or sell
  --notional QUOTE     Quote amount to spend or receive
  --depth N            Maximum levels per side (default 50)
  --exchanges LIST     Comma-separated venues (default all)
                       ${exchanges.join(',')}
  --format table|json  Output format (default table)
  --breakdown          Include each consumed level in JSON output
  --fixture            Use offline sample BTC books
  --help, -h           Show this help`;

function table(report: Awaited<ReturnType<typeof compareSlippage>>) {
  const size = 'baseQty' in report ? `${report.baseQty} base` : `${report.quoteQty} quote`;
  const heading = `${report.source} | ${report.symbol} | ${report.market} ${report.side} | ${size} | depth ${report.depth}`;
  const rows = [['Exchange', 'Pair', 'Filled base', 'VWAP', 'Best bps', 'Mid bps', 'Levels', 'Fill']];
  const errors: string[] = [];
  const bps = (value: string | null) => value === null ? '-' : new D(value).toFixed(2);
  for (const row of report.results) {
    if ('error' in row) {
      errors.push(`${row.exchange}: ${stripVTControlCharacters(row.error).replace(/\s+/g, ' ')}`);
      continue;
    }
    const e = row.estimate;
    rows.push([row.exchange, `${row.base}/${row.quote}`, new D(e.filledBase).toSD(14).toString(),
      e.vwap === null ? '-' : new D(e.vwap).toSD(14).toString(), bps(e.slippageVsBestBps), bps(e.slippageVsMidBps),
      String(e.levelsConsumed), e.fullyFilled ? 'full' : 'partial']);
  }
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map(row => row[i]!.length)));
  const lines = rows.map(row => row.map((field, i) => field.padEnd(widths[i]!)).join('  ').trimEnd());
  return [heading, ...lines, ...errors].join('\n');
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      help: { type: 'boolean', short: 'h' }, symbol: { type: 'string' },
      market: { type: 'string', default: 'spot' }, side: { type: 'string', default: 'buy' },
      qty: { type: 'string' }, notional: { type: 'string' }, depth: { type: 'string', default: '50' },
      exchanges: { type: 'string' }, format: { type: 'string', default: 'table' },
      fixture: { type: 'boolean' }, breakdown: { type: 'boolean' }
    }
  });
  if (values.help) { console.log(help); return; }
  if (positionals.length > 1 || (positionals.length && values.symbol !== undefined)) {
    throw new Error('Supply one symbol, positionally or with --symbol');
  }
  if ((values.qty === undefined) === (values.notional === undefined)) throw new Error('Supply exactly one of --qty and --notional');
  if (values.market !== 'spot' && values.market !== 'perp') throw new Error('--market must be spot or perp');
  if (values.side !== 'buy' && values.side !== 'sell') throw new Error('--side must be buy or sell');
  if (values.format !== 'table' && values.format !== 'json') throw new Error('--format must be table or json');
  if (values.breakdown && values.format !== 'json') throw new Error('--breakdown requires --format json');
  if (!/^\d+$/.test(values.depth)) throw new Error('--depth must be a positive integer');
  const report = await compareSlippage({
    symbol: values.symbol ?? positionals[0] ?? 'BTC/USDT', market: values.market, side: values.side,
    ...(values.qty !== undefined ? { baseQty: values.qty } : { quoteQty: values.notional! }),
    depth: Number(values.depth), exchanges: values.exchanges?.split(',').map(s => s.trim()) as Exchange[] | undefined,
    fixture: values.fixture, breakdown: values.breakdown
  });
  console.log(values.format === 'json' ? JSON.stringify(report, null, 2) : table(report));
  if (report.results.every(row => 'error' in row)) process.exitCode = 1;
}

main().catch((error: Error) => {
  console.error(`slippage-estimator: ${error.message}`);
  process.exitCode = 2;
});
