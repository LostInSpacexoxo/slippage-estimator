# Slippage estimator 0.1.0

## Goal

Ship an ESM library and CLI for a read-only comparison of spot and linear perpetual order books on Gate, KuCoin, Coinbase, Kraken, HTX and Hyperliquid.

## Decisions

- Normalize sizes to base units from instrument metadata where the venue reports contracts. Expose the resolved instrument and quote.
- Sort and validate both sides before limiting depth. Walk in the requested unit with decimal.js, report decimal strings and use null for undefined prices or an unknown residual in the other unit.
- Compare complete fills first, then fill amount and side-adjusted VWAP. Isolate venue failures and identify fixture data.
- Use only keyless public SDK methods. Maintain a separate opt-in live smoke command. Verification during development uses offline books.

## Acceptance criteria and test plan

- Exercise buys, sells, both quantity modes, sorted and unsorted inputs, exact decimals, partial and empty fills, and invalid input.
- Check requests and response normalization for all twelve market adapters with mocked SDK responses, including Kraken futures bid order and contract sizing.
- Block network during the default suite. Test flags, ranking, exit codes, venue errors and README fixture output through the CLI.
- Run TypeScript checks, build declarations and inspect the actual npm tarball for dist, README, license and manifest only.
