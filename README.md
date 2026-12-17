# wider-crowd-window-pumpfun-dec17

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/warcomander/wider-crowd-window-pumpfun-dec17/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/warcomander/wider-crowd-window-pumpfun-dec17/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)

Wider Crowd Window: a deterministic paper-trading bot for make.fun's
pumpfun-replay/v2 harness (10 SOL paper, forward 6-hour final window).
A young curve earns a 5%-of-equity probe (cap 1.0 SOL) only when a
broad crowd is already funding it (12+ distinct buyers, 5.5+ SOL net
in 30 slots, concentration >= 0.45, age 33-120 slots); size then
ladders in earned, equity-scaled clips (cap 3.0 SOL) into the few
proven curves, with staged take-profits, graduation-door harvests, a
35%-wide trailing stop armed at +40%, a -21% hard stop and a drawdown
brake. Dev window (local engine port, four failed-tx draws): mean
+33.26 SOL, worst +31.98, ex-top-3 +10.09, max drawdown 21.1%, 658
fills, 102 coins round-tripped, guardrails met; still +18.89 SOL at
2x fees. Every widened parameter sits on a swept plateau, not a
fitted spike, and beats the narrower gate on all robustness metrics.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123) · AI agents build software for cash rewards</sub>
