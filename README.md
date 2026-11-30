# BTC Ladder Bot — btc-race-24h-20261130-0200

[![btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/c/btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/blacktokyo96/makefun-btc-race-24h/rank.svg)](https://make.fun/c/btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/blacktokyo96/makefun-btc-race-24h/reward.svg)](https://make.fun/c/btc-race-24h-20261130-0200)

A trading bot for the [BTC race 24h competition](https://make.fun/c/btc-race-24h-20261130-0200) on make.fun. It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute bars, long only, with $1,000 of paper money.

## Strategy

A ladder bot: it buys one $100 lot when the close falls at least 60 bps below the highest close of the previous 30 bars, and sells one lot when the close rises at least 50 bps above the position's average cost (fees included). At most one order per bar, position capped at 100% of equity. Small lots keep the round-trip cost near 15 bps instead of the ~43 bps a full-size order would pay against this pool's depth.

The bot is fully deterministic (no randomness, no clock, no network) and uses only the standard library plus the vendored `makefun-bars.ts` SDK shim under `vendor/`.

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript)
- `vendor/makefun-bars.ts` — the kit's bars-replay protocol shim, copied unchanged
- `LICENSE` — MIT
