// Ladder bot for btc-race-24h-20261130-0200: trades CBBTC (Coinbase Wrapped BTC)
// against USDC on 1-minute bars, long only, one $100 lot at a time.
//
// Idea (from offline replay of the published dev window, not from any other
// entry): the pool is thin and 1-minute closes are noisy, so small dips are
// mostly cost. The bot only buys a real dip — the close at least 60 bps below
// the highest close of the previous 30 bars — and only sells a lot once the
// close is at least 50 bps above the position's average cost (fees included).
// One lot is $100, so a round trip pays roughly 15 bps in fees, slippage and
// impact instead of the ~43 bps a full $1,000 order would pay, and the
// position is built lot by lot up to 100% of equity. At most one order per
// bar; a bar with no CBBTC bar is skipped; the first 30 bars only build
// history. Fully deterministic: no randomness, no clock, no network, no
// files outside this repository.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
// Rolling window for the dip reference, in bars (closes before this bar).
const LOOKBACK = 30;
// Buy when the close is at least this far below the 30-bar rolling max.
const DIP_BPS = 60n;
// Sell a lot when the close is at least this far above the average cost.
const UP_BPS = 50n;
// One lot: $100, in USDC raw units (quote_scale 6).
const LOT_QUOTE_UNITS = 100_000_000n;
// Loose slippage cap: a 1-bar jump can exceed 100 bps, and a tight cap
// would reject fills exactly when the move is largest.
const MAX_SLIPPAGE_BPS = 100;
const BPS = 10_000n;

// Closes seen so far, oldest first (warm-up bars included).
const closes: bigint[] = [];
// Quantity of each bought lot, oldest first, as actually filled.
const lots: bigint[] = [];

function rollingMax(): bigint {
  // Max of the LOOKBACK closes before the current bar.
  const start = closes.length - LOOKBACK - 1;
  let max = closes[start] as bigint;
  for (let i = start + 1; i < closes.length - 1; i++) {
    const c = closes[i] as bigint;
    if (c > max) max = c;
  }
  return max;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    // Fold this batch's fills into the lot book first.
    for (const fill of batch.fills) {
      if (fill.status !== 'filled' || fill.symbol !== SYMBOL) continue;
      if (fill.side === 'buy') {
        lots.push(BigInt(fill.qty));
      } else {
        let left = BigInt(fill.qty);
        while (left > 0n && lots.length > 0) {
          const first = lots[0] as bigint;
          if (first <= left) {
            left -= first;
            lots.shift();
          } else {
            lots[0] = first - left;
            left = 0n;
          }
        }
      }
    }

    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    // A minute with no CBBTC bar: no signal, no order.
    if (bar === undefined) return [];
    const close = BigInt(bar.c);
    closes.push(close);
    // Warm-up batches never trade; the first 30 bars only build history.
    if (state.warmingUp) return [];
    if (closes.length < LOOKBACK + 1) return [];

    // Sell first: bank a lot that is far enough above its average cost.
    const pos = state.positions.get(SYMBOL);
    if (pos !== undefined && pos.qty > 0n && lots.length > 0) {
      const sym = state.symbols.get(SYMBOL);
      if (sym !== undefined) {
        // Average cost price, in price-scale units, fees included:
        // cost = qty * price * 10^quote_scale / 10^(qty_scale + price_scale).
        const avgCost =
          (pos.cost * 10n ** BigInt(sym.qty_scale + sym.price_scale)) /
          (pos.qty * 10n ** BigInt(state.hello.capital.quote_scale));
        if (close * BPS >= avgCost * (BPS + UP_BPS)) {
          // Size the sell so its notional at the current close is at
          // least $100.50: a lot's filled qty can land a hair under
          // $100 notional after fees, and an exact-qty sell risks a
          // below_min_notional rejection. Take from the oldest lots
          // until the target is met, never more than the position.
          const targetQuote = 100_500_000n; // $100.50, quote units
          const scale =
            10n **
            BigInt(
              sym.qty_scale +
                sym.price_scale -
                state.hello.capital.quote_scale,
            );
          let qty = (targetQuote * scale + close - 1n) / close;
          if (qty > pos.qty) qty = pos.qty;
          return [
            {
              side: 'sell',
              symbol: SYMBOL,
              qty: qty.toString(),
              max_slippage_bps: MAX_SLIPPAGE_BPS,
            },
          ];
        }
      }
    }

    // Buy one $100 lot on a real dip below the 30-bar rolling max.
    const max = rollingMax();
    if (close * BPS <= max * (BPS - DIP_BPS)) {
      if (state.cash >= LOT_QUOTE_UNITS) {
        return [
          {
            side: 'buy',
            symbol: SYMBOL,
            notional_quote_units: LOT_QUOTE_UNITS.toString(),
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
    }

    return [];
  },
});
