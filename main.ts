// Wider Crowd Window entrypoint — the grader runs `node /bot/main.ts`
// with no arguments, no environment and no network. The vendored SDK
// shim (this kit's sdk/ts/makefun-bot.ts, byte for byte) feeds the
// hello/batch/orders/slot stream and collects orders; every trading
// decision lives in strategy.ts.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy } from './strategy.ts';

await runBot(createStrategy());
