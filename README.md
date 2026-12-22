# slippage-estimator

```sh
npm install github:LostInSpacexoxo/slippage-estimator
npx slippage-estimator BTC/USD --market spot --side buy --qty 1 --depth 50 --fixture
```

Estimate the price of taking liquidity on six spot or linear perpetual markets. The library and CLI walk a snapshot of each venue’s public order book and report how much can fill, the volume-weighted average price (VWAP), the last price reached, and slippage in basis points. Requires Node.js 20 or later. MIT licensed, with zero telemetry and no API keys.

Or clone and build from source:

```sh
git clone https://github.com/LostInSpacexoxo/slippage-estimator.git
cd slippage-estimator
npm ci
npm run build
node dist/cli.js --help
```

## Compare books from the CLI

The fixture command above buys one BTC across two price levels **on each venue separately**. Its output is reproducible offline.

```text
fixture | BTC/USD | spot buy | 1 base | depth 50
Exchange     Pair       Filled base  VWAP     Best bps  Mid bps  Levels  Fill
hyperliquid  UBTC/USDC  1            60002.2  0.20      0.45     2       full
kraken       BTC/USD    1            60002.8  0.47      0.80     2       full
gate         BTC/USDT   1            60003    0.50      0.67     2       full
kucoin       BTC/USDT   1            60003.4  0.40      0.73     2       full
coinbase     BTC/USD    1            60004.4  0.40      0.65     2       full
htx          BTC/USDT   1            60006.5  0.58      1.25     2       full
```

To estimate selling enough BTC perpetual exposure to receive 25,000 in quote notional using live public REST snapshots:

```sh
npx slippage-estimator BTC/USDT --market perp --side sell --notional 25000 --depth 100 --format json
```

To inspect individual fills on two venues without a network connection:

```sh
npx slippage-estimator --symbol BTC/USD --fixture --qty 0.75 --exchanges gate,kraken --format json --breakdown
```

Supply exactly one of `--qty` (base units) and `--notional` (quote units). The defaults are `BTC/USDT`, `--side buy`, `--market spot`, `--depth 50`, all six exchanges and `--format table`. `--fixture` serves synthetic BTC books for USD, USDT and USDC requests in either market. `--help` lists the flags. Exit status is `0` when at least one estimate is available, `1` when every venue fails and `2` for invalid arguments. A partial fill is a valid estimate.

## Use the ESM library

```ts
import { compareSlippage, estimateSlippage } from 'slippage-estimator';

const estimate = estimateSlippage(
  { bids: [['99', '1']], asks: [['103', '2'], ['101', '1']] },
  { side: 'buy', baseQty: '2', breakdown: true }
);
console.log(estimate.vwap, estimate.filledQuote); // 102 204

const comparison = await compareSlippage({
  symbol: 'BTC/USD', market: 'perp', side: 'sell', quoteQty: '25000',
  exchanges: ['gate', 'kraken'], depth: 100, fixture: true
});
for (const row of comparison.results) {
  console.log(row.exchange, 'estimate' in row ? row.estimate.vwap : row.error);
}
```

Pass `[price, baseSize]` pairs as decimal strings or `Decimal` instances. The walker validates positive, finite levels on both sides, sorts bids descending and asks ascending, and applies the depth limit to each side. Buys consume asks and sells consume bids. The optional `breakdown` gives the price, base and quote amount consumed at each level.

| Result | Interpretation |
| --- | --- |
| `bestBid`, `bestAsk`, `midPrice`, `spreadBps` | Mid is the average of the best bid and ask. Spread is `(ask − bid) / mid × 10000`. |
| `vwap`, `worstPrice` | Total filled quote divided by total filled base, and the final price reached. |
| `slippageVsBestBps`, `slippageVsMidBps` | For buys, `(VWAP − reference) / reference × 10000`. Sells reverse the sign. Positive values mean worse execution. |
| `filledBase`, `filledQuote`, `unfilledBase`, `unfilledQuote` | Actual fills and the outstanding target. For a partial fill, the unrequested residual unit is `null` because the price of the remainder is unknown. |
| `levelsConsumed`, `fullyFilled` | Number of levels touched, including a partially consumed final level, and whether the requested amount was reached. |

Undefined prices and benchmarks are `null`. JSON and library results use decimal strings. Calculations use an isolated decimal.js context with 80 significant digits and half-even rounding. The table shows up to 14 significant digits for size and VWAP, and two decimal places for bps.

## Comparing venues

Complete fills rank first. Partial fills rank by quantity filled in the requested unit. For equivalent fills, the lower buy VWAP or higher sell VWAP wins, with slippage against the best price as a tiebreaker. Errors appear after the estimates. Snapshots arrive concurrently and may represent different instants. Estimates exclude fees, funding, lot-size rounding and subsequent book changes.

For dollar comparisons the table labels each resolved base/quote pair. USD, USDT and USDC are compared at nominal parity without an FX conversion. JSON also includes the venue instrument identifier. Other spot quotes are requested as given. Unsupported markets and request failures produce a per-venue error.

| Venue | Spot and perpetual handling for dollar quotes | SDK |
| --- | --- | --- |
| Gate | Spot maps USD to USDT. USDT-settled linear contracts use `quanto_multiplier` to convert counts to base. | [npm](https://www.npmjs.com/package/gateio-api) · [GitHub](https://github.com/sieblyio/gateio-api) |
| KuCoin | Spot maps USD to USDT. Linear futures use the contract multiplier and the XBT symbol for BTC. Public partial books supply 20 or 100 levels. | [npm](https://www.npmjs.com/package/kucoin-api) · [GitHub](https://github.com/sieblyio/kucoin-api) |
| Coinbase | Advanced Trade spot uses USD. Global Derivatives selects an active USDC linear perpetual. Its book amounts are already in base units. | [npm](https://www.npmjs.com/package/coinbase-api) · [GitHub](https://github.com/sieblyio/coinbase-api) · [Linear instrument units](https://docs.deribit.com/articles/intx-api-migration) |
| Kraken | Spot keeps the requested quote. Derivatives uses USD linear `PF_` instruments and their contract sizes. Ascending futures bids are sorted before depth is limited. | [npm](https://www.npmjs.com/package/@siebly/kraken-api) · [GitHub](https://github.com/sieblyio/kraken-api) |
| HTX | Spot maps USD to USDT. Linear swaps use `contract_size`. Both books use raw `step0` depth. | [npm](https://www.npmjs.com/package/@siebly/htx-api) · [GitHub](https://github.com/sieblyio/htx-api) |
| Hyperliquid | Spot uses USDC and resolves the pair through metadata, including UBTC for BTC and UETH for ETH. Native perps use the USD market label and base sizes. The L2 snapshot can supply fewer levels than requested. | [npm](https://www.npmjs.com/package/@siebly/hyperliquid-api) · [GitHub](https://github.com/sieblyio/hyperliquid-api) · [Book identifiers](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) · [Contract specifications](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/contract-specifications) |

The Siebly TypeScript SDKs are easy to use because their typed request and response models expose each venue’s parameters and book shape. The SDKs also handle request signing for authenticated clients and reconnect dropped WebSocket streams. This estimator uses their keyless public REST methods exclusively.

## Development

```sh
npm ci
npm run typecheck
npm test
npm pack
```

The default test suite blocks network access and checks the README fixture output verbatim. To run the separate live smoke check, use `npm run test:live`. It requests one small BTC estimate for each of the twelve venue/market combinations, prints JSON and exits unsuccessfully if any venue fails to fill it.
