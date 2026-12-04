import assert from "node:assert/strict";

await import("../engine.js");
const lab = globalThis.TradingNoteChallenge;

// Same seed → same numbers; values stay in [0, 1).
{
  const a = lab.rng(42), b = lab.rng(42);
  const xs = Array.from({ length: 50 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 50 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
}

// Trades → trading days in time order; missed opportunities and trades without R are left out.
const trades = [
  { date: "2026-10-02", time: "10:00", r: 2, profit: 1000 },
  { date: "2026-10-01", time: "15:00", r: -1, profit: -500 },
  { date: "2026-10-01", time: "09:00", r: 1.5, profit: 750 },
  { date: "2026-10-03", time: "09:00", r: 3, recordType: "missed_opportunity" },
  { date: "2026-10-03", time: "11:00", r: "", profit: 20 },
];
{
  const days = lab.tradingDays(trades);
  assert.deepEqual(days, [{ date: "2026-10-01", rs: [1.5, -1] }, { date: "2026-10-02", rs: [2] }]);
  assert.deepEqual(lab.tradingDays(trades, 0.5)[0].rs, [1, -1.5], "the haircut lowers every trade");
  const stats = lab.sampleStats(days, trades);
  assert.equal(stats.trades, 3);
  assert.equal(stats.days, 2);
  assert.equal(stats.winRate, 2 / 3);
  assert.equal(stats.tradesPerDay, 1.5);
  assert.equal(stats.moneyPerR, 500);
}

const phase = { target: 10, dailyLoss: 5, maxLoss: 10, lossMode: "static", minDays: 4, maxDays: 0 };
const opts = { balance: 100000, riskPct: 1, compound: false, cap: 120, keepPath: true };
const once = (rs) => () => 0; // always draws the first day
{
  // +5R a day at 1% → +5% a day: the target is reached on day 2, but minimum days hold it to day 4.
  const out = lab.runPhase([{ rs: [5] }], phase, opts, once());
  assert.equal(out.result, "pass");
  assert.equal(out.days, 4);
  assert.equal(out.path.length, 4, "start + two trading days + one waiting day before the pass");
}
{
  // Without a minimum the target day is the pass day.
  const out = lab.runPhase([{ rs: [5] }], { ...phase, minDays: 0 }, opts, once());
  assert.deepEqual([out.result, out.days], ["pass", 2]);
}
{
  // -3R then -2.5R inside one day: -5.5% breaks the 5% daily loss before the day ends.
  const out = lab.runPhase([{ rs: [-3, -2.5, 10] }], phase, opts, once());
  assert.deepEqual([out.result, out.days], ["daily", 1]);
}
{
  // -4% a day never breaks the daily line but reaches -10% total on day 3.
  const out = lab.runPhase([{ rs: [-4] }], phase, opts, once());
  assert.deepEqual([out.result, out.days], ["max", 3]);
}
{
  // Trailing max loss follows the best close: up 6%, then down 3% a day breaks 10% from the high.
  let call = 0;
  const days = [{ rs: [3] }, { rs: [-3] }];
  const random = () => (call++ < 2 ? 0 : 0.99);
  const trailing = lab.runPhase(days, { ...phase, lossMode: "trailing", target: 50 }, opts, random);
  assert.equal(trailing.result, "max");
  assert.equal(trailing.days, 6, "high 106000, floor 96000: 103 → 100 → 97 → 94");
  call = 0;
  const fixed = lab.runPhase(days, { ...phase, target: 50 }, opts, random);
  assert.equal(fixed.result, "max");
  assert.equal(fixed.days, 8, "static floor 90000 is reached two days later");
}
{
  // A flat trader runs out of time at the phase limit.
  const out = lab.runPhase([{ rs: [0] }], { ...phase, maxDays: 30 }, opts, once());
  assert.deepEqual([out.result, out.days], ["timeout", 30]);
}

// The whole chain: a trader who never loses passes every phase, and days add up across phases.
{
  const days = [{ date: "2026-10-01", rs: [2] }];
  const config = {
    balance: 100000, riskPct: 1, runs: 50, seed: 3,
    phases: lab.PRESETS["two-step"].phases,
    funded: { enabled: true, dailyLoss: 5, maxLoss: 10, lossMode: "static", horizon: 20, split: 80 },
    fee: 500,
  };
  const result = lab.simulate(days, config);
  assert.equal(result.fundedRate, 1);
  assert.equal(result.phases[0].median, 5, "+2% a day → 10% on day 5");
  assert.equal(result.phases[1].median, 4, "+5% on day 3, held to the 4-day minimum");
  assert.equal(result.total.median, 9);
  assert.equal(result.attempts, 1);
  assert.equal(result.expectedCost, 500);
  assert.equal(result.funded.survivalRate, 1);
  assert.equal(result.funded.medianPayout, 40000 * 0.8, "20 days × 2% on 100k, 80% split");
  assert.ok(result.paths.length > 0 && result.paths.length <= 40);
}

// A losing trader never gets funded; failures are counted by reason, and later phases are never reached.
{
  const result = lab.simulate([{ date: "2026-10-01", rs: [-6] }], { balance: 100000, riskPct: 1, runs: 20, phases: lab.PRESETS["two-step"].phases, funded: { enabled: false } });
  assert.equal(result.fundedRate, 0);
  assert.equal(result.phases[0].daily, 20);
  assert.equal(result.phases[1].reached, 0);
  assert.equal(result.attempts, Infinity);
}

// A mixed but positive edge: results are repeatable for a seed, and the risk sweep covers every level.
{
  const days = [{ rs: [2, -1] }, { rs: [-1] }, { rs: [1.5] }, { rs: [-2, -2] }, { rs: [0.5] }, { rs: [3] }, { rs: [-1, -1] }];
  const config = { balance: 50000, riskPct: 1, runs: 600, seed: 11, phases: lab.PRESETS["two-step"].phases, funded: { enabled: false } };
  const a = lab.simulate(days, config), b = lab.simulate(days, config);
  assert.equal(a.fundedRate, b.fundedRate);
  assert.ok(a.fundedRate > 0 && a.fundedRate < 1, `fundedRate ${a.fundedRate}`);
  const phase1 = a.phases[0];
  assert.equal(phase1.pass + phase1.daily + phase1.max + phase1.timeout, phase1.reached);
  const sweep = lab.riskSweep(days, config, [0.5, 1, 2]);
  assert.deepEqual(sweep.map((row) => row.riskPct), [0.5, 1, 2]);
  assert.ok(sweep.every((row) => row.fundedRate >= 0 && row.fundedRate <= 1));
}

// No trades → an empty result rather than an error.
assert.equal(lab.simulate([], { balance: 1, riskPct: 1, phases: [phase], funded: {} }).empty, true);

console.log("Challenge lab tests passed");
