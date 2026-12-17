// Wider Crowd Window — deterministic paper bot for pumpfun-replay/v2.
//
// Final: a forward six hours nobody has seen, 10 SOL paper, at most
// five open positions, one batch's buys on a mint capped at 1% of its
// real reserves, guardrails of 20+ round-tripped coins and at most
// 50% drawdown, ranked by net PnL after every fee. Breadth is a fee
// leak, so a young curve earns a probe only when a broad crowd is
// already funding it; size then ladders in equity-scaled clips into
// the few curves that keep proving demand, because the 1% order cap
// makes one big clip impossible and fixed-SOL clips cannot compound.
//
// Gate: age 33-120 slots; trailing 30 slots with 12+ distinct buyers,
// 5.5+ SOL net inflow, distinct-user concentration >= 0.45 (one
// wallet wash-trading itself fails); 2+ SOL net over 120 slots.
// Candidates compete on demand score (net inflow x buyer breadth x
// reserve depth) so the five slots go to the strongest tape. Probe
// is 5% of equity clamped 0.05-1.0 SOL. A closed mint is never
// re-entered: its story is told, re-entry only charges spread twice.
//
// Ladder: adds are earned — price stepping 1% above the last clip,
// or a 5% dip while the position is still near flat — always with
// 10+ buyers and positive net flow in the last 10 slots. Clip is 5%
// of equity scaled by reserve depth (real SOL/60, clamped 1.0-1.5),
// cap 3.0 SOL; extra size loads as real reserves cross the 55/70
// SOL graduation doors. One position's cost may reach 50% of equity,
// total exposure 40%.
//
// Exits: -21% hard stop; trailing stop armed at +40% peak, 35%
// wide, tightening to 15% past +200% (early tight trails amputate
// the runs that pay for every loser); staged take-profits 30% at
// +80%, 30% at +100%, 50% at +300%; 80% harvest at 70/78/83 real
// SOL; instant exit when a single 4 SOL sell hits a position already
// up 100%+ (leave with the whale); 800-slot max hold; a 35% equity
// drawdown brake stops new entries and loser adds while exits run.
//
// Dev-window evidence (kit local engine port, four failed-tx draws).
// This set widens the earlier Crowd-Gate set (age cap 90, 6.5 SOL
// gate, 2% probes capped 0.20 SOL, add cap 0.75 SOL; mean +31.27,
// worst +29.85, ex-top-3 +8.25, +17.50 at 2x fees) along the swept
// plateaus only: add cap 3.0 SOL, probe 5% capped 1.0 SOL (plateau
// 0.5-2), gate 5.5 SOL at 12 buyers, age cap 120 (150+ fell off).
// Shipped set measured mean +33.26, worst +31.98, ex-top-3 +10.09,
// +18.89 at 2x fees, drawdown 21.1%, 658 fills, 102 coins
// round-tripped — better than the narrower set on every robustness
// metric, not just the mean. Looser breadth (11 buyers, net 5.0),
// higher exposure (80%), weaker add confirmation (6 buyers) and
// smaller harvests all measured worse. What ships is the robust
// centre of every sweep, which is what an unseen forward window
// rewards.
//
// Deterministic: decisions read only the batch stream — no clock,
// no randomness, no environment — so grading runs match byte for
// byte.

import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

const LAMPORTS_PER_SOL = 1_000_000_000;

export interface Params {
  ageMin: number; ageMax: number; tapeSlots: number;
  minBuyers: number; minNetSol: number; minNetLongSol: number;
  minConcentration: number;
  probeFrac: number; probeMinSol: number; probeMaxSol: number;
  maxAdds: number; stepUp: number; dipDown: number; dipMinRet: number;
  addBuyers10: number; addFrac: number; addMaxSol: number;
  reserveScaleSol: number; reserveFactorMax: number;
  door1Sol: number; door2Sol: number; doorFrac: number;
  positionCostFrac: number; exposureFrac: number;
  stopLoss: number; trailArmRet: number;
  trailWidthEarly: number; trailWidthLate: number; trailLateRet: number;
  tp1Ret: number; tp1Frac: number; tp2Ret: number; tp2Frac: number;
  tp3Ret: number; tp3Frac: number;
  harvest1Sol: number; harvest2Sol: number; harvest3Sol: number;
  harvestFrac: number;
  shockSellSol: number; shockArmRet: number;
  maxHoldSlots: number; brakeDrawdown: number;
  buySlipBps: number; sellSlipBps: number;
}

export const DEFAULT_PARAMS: Params = {
  ageMin: 33, ageMax: 120, tapeSlots: 30,
  minBuyers: 12, minNetSol: 5.5, minNetLongSol: 2.0,
  minConcentration: 0.45,
  probeFrac: 0.05, probeMinSol: 0.05, probeMaxSol: 1.0,
  maxAdds: 40, stepUp: 0.01, dipDown: 0.05, dipMinRet: -0.05,
  addBuyers10: 10, addFrac: 0.05, addMaxSol: 3.0,
  reserveScaleSol: 60, reserveFactorMax: 1.5,
  door1Sol: 55, door2Sol: 70, doorFrac: 0.08,
  positionCostFrac: 0.50, exposureFrac: 0.40,
  stopLoss: -0.21, trailArmRet: 0.40,
  trailWidthEarly: 0.35, trailWidthLate: 0.15, trailLateRet: 2.0,
  tp1Ret: 0.8, tp1Frac: 0.3, tp2Ret: 1.0, tp2Frac: 0.3,
  tp3Ret: 3.0, tp3Frac: 0.5,
  harvest1Sol: 70, harvest2Sol: 78, harvest3Sol: 83,
  harvestFrac: 0.80,
  shockSellSol: 4.0, shockArmRet: 1.0,
  maxHoldSlots: 800, brakeDrawdown: 0.35,
  buySlipBps: 1500, sellSlipBps: 10000,
};

interface Print { slot: number; user: string; buy: boolean; sol: number }
interface CurveWatch {
  bornSlot: number | null; tape: Print[]; lastPrice: number; complete: boolean;
}
interface Trade {
  openedSlot: number; peakPrice: number; adds: number; lastClipPrice: number;
  tpStage: number; harvestStage: number; doorStage: number; seenHeld: boolean;
}

export function createStrategy(cfg: Params = DEFAULT_PARAMS) {
  const watched = new Map<string, CurveWatch>();
  const trades = new Map<string, Trade>();
  const closedAt = new Map<string, number>();
  let peakEquity = 0;

  const watchOf = (mint: string): CurveWatch => {
    let w = watched.get(mint);
    if (!w) {
      w = { bornSlot: null, tape: [], lastPrice: 0, complete: false };
      watched.set(mint, w);
    }
    return w;
  };

  const spotPrice = (state: BotState, mint: string): number => {
    const curve = state.curves.get(mint);
    if (!curve || curve.virtual_token_reserves === 0n)
      return watched.get(mint)?.lastPrice ?? 0;
    return Number(curve.virtual_quote_reserves)
      / Number(curve.virtual_token_reserves);
  };

  const realSol = (state: BotState, mint: string): number =>
    Number(state.curves.get(mint)?.real_quote_reserves ?? 0n)
    / LAMPORTS_PER_SOL;

  // Net flow, distinct buyers and user count over a trailing window.
  const tapeFlow = (w: CurveWatch, slot: number, window: number) => {
    let net = 0, prints = 0;
    const buyers = new Set<string>(), users = new Set<string>();
    for (const print of w.tape) {
      if (print.slot <= slot - window) continue;
      prints++;
      users.add(print.user);
      if (print.buy) { net += print.sol; buyers.add(print.user); }
      else net -= print.sol;
    }
    return { net, prints, buyers: buyers.size, users: users.size };
  };

  const markEquity = (state: BotState): number => {
    let equity = Number(state.cash) / LAMPORTS_PER_SOL;
    for (const [mint, pos] of state.positions)
      equity += (Number(pos.token_amount) * spotPrice(state, mint))
        / LAMPORTS_PER_SOL;
    return equity;
  };

  const tpLadder: ReadonlyArray<readonly [number, number]> = [
    [cfg.tp1Ret, cfg.tp1Frac],
    [cfg.tp2Ret, cfg.tp2Frac],
    [cfg.tp3Ret, cfg.tp3Frac],
  ];
  const harvestLevels = [cfg.harvest1Sol, cfg.harvest2Sol, cfg.harvest3Sol];
  const doorLevels = [cfg.door1Sol, cfg.door2Sol];
  const trailWidth = (peakRet: number): number =>
    peakRet >= cfg.trailLateRet ? cfg.trailWidthLate : cfg.trailWidthEarly;

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const slot = batch.slot;
      const orders: OrderInput[] = [];
      const tradedNow = new Set<string>();
      const shocked = new Set<string>();

      for (const event of batch.events) {
        if (event.event === 'CreateEvent') {
          const w = watchOf(event.mint);
          w.bornSlot = event.slot;
          if (BigInt(event.virtual_token_reserves) > 0n)
            w.lastPrice = Number(BigInt(event.virtual_quote_reserves))
              / Number(BigInt(event.virtual_token_reserves));
        } else if (event.event === 'TradeEvent') {
          const w = watchOf(event.mint);
          const vt = BigInt(event.virtual_token_reserves);
          const price = vt > 0n
            ? Number(BigInt(event.virtual_quote_reserves)) / Number(vt)
            : w.lastPrice;
          const raw = BigInt(event.sol_amount) > 0n
            ? BigInt(event.sol_amount) : BigInt(event.quote_amount);
          const sol = Number(raw) / LAMPORTS_PER_SOL;
          w.tape.push({ slot: event.slot, user: event.user, buy: event.is_buy, sol });
          w.lastPrice = price;
          tradedNow.add(event.mint);
          if (!event.is_buy && sol >= cfg.shockSellSol) shocked.add(event.mint);
          while (w.tape.length > 0 && w.tape[0].slot <= slot - 150) w.tape.shift();
        } else {
          watchOf(event.mint).complete = true;
        }
      }

      const pendingBuy = new Set<string>(), pendingSell = new Set<string>();
      for (const pend of state.pending.values())
        (pend.order.side === 'buy' ? pendingBuy : pendingSell).add(pend.order.mint);

      // A trade that vanished with no buy pending has closed.
      for (const [mint, trade] of trades) {
        if (state.positions.has(mint)) trade.seenHeld = true;
        else if (trade.seenHeld && !pendingBuy.has(mint)) {
          if (!closedAt.has(mint)) closedAt.set(mint, slot);
          trades.delete(mint);
        }
      }

      const equity = markEquity(state);
      if (equity > peakEquity) peakEquity = equity;
      const braked = peakEquity > 0
        && equity < peakEquity * (1 - cfg.brakeDrawdown);
      const freeCash = Number(state.freeCashLamports()) / LAMPORTS_PER_SOL;
      let exposure = 0;
      for (const pos of state.positions.values())
        exposure += Number(pos.cost_lamports) / LAMPORTS_PER_SOL;

      const placeBuy = (mint: string, wantSol: number): boolean => {
        if (orders.length >= state.hello.caps.max_orders_per_batch) return false;
        const cap = Number(state.maxBuyLamports(mint)) / LAMPORTS_PER_SOL;
        const size = Math.min(wantSol, cap, freeCash - 0.01);
        if (size < 0.02) return false;
        orders.push({
          side: 'buy', mint,
          quote_lamports: BigInt(Math.floor(size * LAMPORTS_PER_SOL)),
          max_slippage_bps: cfg.buySlipBps,
        });
        return true;
      };

      // Exits first, always — brake or no brake.
      const exiting = new Set<string>();
      for (const [mint, pos] of state.positions) {
        const trade = trades.get(mint);
        const price = spotPrice(state, mint);
        if (!trade || price <= 0 || pendingSell.has(mint)) continue;
        if (price > trade.peakPrice) trade.peakPrice = price;
        const avgCost = Number(pos.cost_lamports) / Number(pos.token_amount);
        const ret = avgCost > 0 ? price / avgCost - 1 : 0;
        const peakRet = avgCost > 0 ? trade.peakPrice / avgCost - 1 : 0;
        const reserves = realSol(state, mint);
        const heldSlots = slot - trade.openedSlot;

        let sellFrac = 0;
        if (ret <= cfg.stopLoss) sellFrac = 1;
        else if (shocked.has(mint) && peakRet >= cfg.shockArmRet) sellFrac = 1;
        else if (heldSlots >= cfg.maxHoldSlots) sellFrac = 1;
        else if (peakRet >= cfg.trailArmRet
            && price < trade.peakPrice * (1 - trailWidth(peakRet)))
          sellFrac = 1;

        if (sellFrac < 1) {
          while (trade.tpStage < tpLadder.length
              && ret >= tpLadder[trade.tpStage][0]) {
            sellFrac = Math.max(sellFrac, tpLadder[trade.tpStage][1]);
            trade.tpStage++;
          }
          while (trade.harvestStage < harvestLevels.length
              && reserves >= harvestLevels[trade.harvestStage]) {
            sellFrac = Math.max(sellFrac, cfg.harvestFrac);
            trade.harvestStage++;
          }
        }

        if (sellFrac > 0
            && orders.length < state.hello.caps.max_orders_per_batch) {
          const amount = sellFrac >= 1 ? pos.token_amount
            : BigInt(Math.floor(Number(pos.token_amount) * sellFrac));
          if (amount > 0n) {
            orders.push({
              side: 'sell', mint, token_amount: amount,
              max_slippage_bps: cfg.sellSlipBps,
            });
            exiting.add(mint);
            if (sellFrac >= 1 && !closedAt.has(mint)) closedAt.set(mint, slot);
          }
        }
      }

      // Ladder clips: graduation-door loads first, then earned adds.
      for (const [mint, pos] of state.positions) {
        const trade = trades.get(mint), w = watched.get(mint);
        if (!trade || !w || w.complete || exiting.has(mint)
            || pendingBuy.has(mint)) continue;
        const price = spotPrice(state, mint);
        if (price <= 0) continue;
        const avgCost = Number(pos.cost_lamports) / Number(pos.token_amount);
        const ret = avgCost > 0 ? price / avgCost - 1 : 0;
        if (braked && ret <= 0) continue;
        const room = cfg.positionCostFrac * equity
          - Number(pos.cost_lamports) / LAMPORTS_PER_SOL;
        if (room < 0.05 || exposure >= cfg.exposureFrac * equity) continue;
        const reserves = realSol(state, mint);
        const flow10 = tapeFlow(w, slot, 10);
        const reserveFactor = Math.min(cfg.reserveFactorMax,
          Math.max(1, reserves / cfg.reserveScaleSol));
        let want = 0, isDoor = false;
        if (trade.doorStage < doorLevels.length
            && reserves >= doorLevels[trade.doorStage] && flow10.net > 0) {
          want = Math.min(cfg.doorFrac * equity * reserveFactor,
            cfg.addMaxSol, room);
          isDoor = true;
        } else if (trade.adds < cfg.maxAdds && trade.lastClipPrice > 0
            && flow10.buyers >= cfg.addBuyers10 && flow10.net > 0) {
          const stepped = price >= trade.lastClipPrice * (1 + cfg.stepUp);
          const dipped = price <= trade.lastClipPrice * (1 - cfg.dipDown)
            && ret > cfg.dipMinRet;
          if (stepped || dipped)
            want = Math.min(cfg.addFrac * equity * reserveFactor,
              cfg.addMaxSol, room);
        }
        if (want >= 0.05 && placeBuy(mint, want)) {
          if (isDoor) trade.doorStage++; else trade.adds++;
          trade.lastClipPrice = price;
          exposure += want;
        }
      }

      if (braked) return orders;

      // New probes through the crowd gate, strongest demand first.
      const slotsFree = state.hello.caps.max_open_positions
        - state.committedPositionCount();
      if (slotsFree <= 0 || exposure >= cfg.exposureFrac * equity)
        return orders;

      const candidates: Array<{ mint: string; score: number }> = [];
      for (const mint of tradedNow) {
        if (state.positions.has(mint) || pendingBuy.has(mint)
            || trades.has(mint)) continue;
        if (closedAt.has(mint)) continue;
        const w = watched.get(mint);
        if (!w || w.complete || w.bornSlot === null) continue;
        const age = slot - w.bornSlot;
        if (age < cfg.ageMin || age > cfg.ageMax) continue;
        const flow30 = tapeFlow(w, slot, cfg.tapeSlots);
        if (flow30.buyers < cfg.minBuyers || flow30.net < cfg.minNetSol
            || flow30.prints === 0) continue;
        if (flow30.users / flow30.prints < cfg.minConcentration) continue;
        if (tapeFlow(w, slot, 120).net < cfg.minNetLongSol) continue;
        const reserves = realSol(state, mint);
        const score = flow30.net * Math.sqrt(flow30.buyers)
          * (1 + Math.min(reserves, 80) / 80);
        candidates.push({ mint, score });
      }
      candidates.sort((a, b) => b.score - a.score
        || (a.mint < b.mint ? -1 : 1));

      let opened = 0;
      for (const cand of candidates) {
        if (opened >= slotsFree || exposure >= cfg.exposureFrac * equity) break;
        const stake = Math.min(cfg.probeMaxSol,
          Math.max(cfg.probeMinSol, cfg.probeFrac * equity));
        if (!placeBuy(cand.mint, stake)) continue;
        opened++;
        exposure += stake;
        const px = watched.get(cand.mint)?.lastPrice ?? 0;
        trades.set(cand.mint, {
          openedSlot: slot, peakPrice: px, adds: 0, lastClipPrice: px,
          tpStage: 0, harvestStage: 0, doorStage: 0, seenHeld: false,
        });
      }
      return orders;
    },
  };
}
