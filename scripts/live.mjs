// Explicitly invoked smoke test. All requests use the same public path as the CLI.
import { compareSlippage } from 'slippage-estimator';

const reports = [];
for (const market of ['spot', 'perp']) {
  reports.push(await compareSlippage({ symbol: 'BTC/USD', market, side: 'buy', baseQty: '0.001', depth: 50 }));
}
console.log(JSON.stringify(reports, null, 2));
if (reports.some(report => report.results.some(row => row.error || !row.estimate?.fullyFilled))) {
  process.exitCode = 1;
}
