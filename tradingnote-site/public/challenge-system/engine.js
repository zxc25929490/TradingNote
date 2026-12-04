// 挑戰 Lab engine: how long a prop-firm challenge takes at the trader's current performance.
// No DOM or storage access, so it runs the same in the page and in node tests.
//
// Method: bootstrap whole trading days. Each simulated day is one real trading day drawn at random
// from the history (with its own number of trades and their R in order), so trade frequency and
// clustering inside a day are kept. R becomes money through the risk per trade. A phase ends when
//   - the profit target is reached and the minimum trading days are met  → pass
//   - equity after any trade falls below the day's loss line             → daily loss breach
//   - equity falls below the max-loss line (static or trailing)          → max loss breach
//   - the trading-day limit (or the simulation cap) runs out            → timeout
// Losses are checked on closed trades only (open drawdown is not in the journal).
(function (root) {
  const finite = (value) => value !== "" && value !== null && value !== undefined && Number.isFinite(Number(value));
  const round2 = (value) => Math.round(value * 100) / 100;
  const dateOf = (trade) => {
    const match = String(trade.date || "").match(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);
    return match ? `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}` : "";
  };

  // Deterministic random numbers (mulberry32), so a run can be repeated exactly.
  function rng(seed = 1) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Trades → trading days, each a list of R in time order. `shift` subtracts R from every trade
  // (a stress test: "what if my edge is 0.1R worse than it has been").
  function tradingDays(trades, shift = 0) {
    const byDay = new Map();
    const sorted = trades
      .filter((trade) => trade.recordType !== "missed_opportunity" && finite(trade.r) && dateOf(trade))
      .sort((a, b) => `${dateOf(a)} ${a.time || ""}`.localeCompare(`${dateOf(b)} ${b.time || ""}`));
    for (const trade of sorted) {
      const date = dateOf(trade);
      if (!byDay.has(date)) byDay.set(date, { date, rs: [] });
      byDay.get(date).rs.push(Number(trade.r) - shift);
    }
    return [...byDay.values()];
  }

  // Summary of the sample the simulation draws from.
  function sampleStats(days, trades = []) {
    const rs = days.flatMap((day) => day.rs);
    const wins = rs.filter((r) => r > 0), losses = rs.filter((r) => r < 0);
    const sum = (list) => list.reduce((total, value) => total + value, 0);
    const mean = rs.length ? sum(rs) / rs.length : 0;
    const sd = rs.length > 1 ? Math.sqrt(sum(rs.map((r) => (r - mean) ** 2)) / (rs.length - 1)) : 0;
    const first = days[0]?.date, last = days.at(-1)?.date;
    const weeks = first && last ? Math.max(1, (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / (7 * 864e5)) : 1;
    // Money per 1R in the history: the typical |profit / R| of trades with a clear R.
    const perR = trades.filter((trade) => finite(trade.profit) && finite(trade.r) && Math.abs(Number(trade.r)) >= 0.3)
      .map((trade) => Math.abs(Number(trade.profit) / Number(trade.r))).sort((a, b) => a - b);
    return {
      trades: rs.length,
      days: days.length,
      winRate: wins.length + losses.length ? wins.length / (wins.length + losses.length) : 0,
      expectancy: mean,
      sd,
      avgWin: wins.length ? sum(wins) / wins.length : 0,
      avgLoss: losses.length ? sum(losses) / losses.length : 0,
      tradesPerDay: days.length ? rs.length / days.length : 0,
      daysPerWeek: Math.min(7, days.length / weeks),
      moneyPerR: perR.length ? perR[Math.floor(perR.length / 2)] : null,
      first, last,
    };
  }

  // One phase of one simulated trader. Percentages are of the phase's starting balance.
  //   phase: { target, dailyLoss, maxLoss, lossMode: "static"|"trailing", minDays, maxDays }
  //   opts:  { balance, riskPct, compound, cap, keepPath }
  function runPhase(days, phase, opts, random) {
    const initial = opts.balance;
    const riskFixed = initial * opts.riskPct / 100;
    const targetLine = phase.target > 0 ? round2(initial + initial * phase.target / 100) : Infinity;
    const dailyAmount = initial * phase.dailyLoss / 100;
    const maxAmount = initial * phase.maxLoss / 100;
    const limit = phase.maxDays > 0 ? Math.min(phase.maxDays, opts.cap) : opts.cap;
    let equity = initial, highClose = initial, targetDay = 0;
    const path = opts.keepPath ? [initial] : null;
    for (let day = 1; day <= limit; day += 1) {
      if (targetDay) {
        // Target already made: the remaining minimum days are filled with minimal-risk trades.
        if (day >= phase.minDays) return { result: "pass", days: Math.max(day, targetDay), equity, path };
        if (path) path.push(equity);
        continue;
      }
      const sample = days[Math.floor(random() * days.length)];
      const dayStart = equity;
      const floor = phase.lossMode === "trailing" ? highClose - maxAmount : initial - maxAmount;
      for (const r of sample.rs) {
        const risk = opts.compound ? equity * opts.riskPct / 100 : riskFixed;
        equity = round2(equity + r * risk);
        if (dailyAmount > 0 && equity <= dayStart - dailyAmount) { if (path) path.push(equity); return { result: "daily", days: day, equity, path }; }
        if (maxAmount > 0 && equity <= floor) { if (path) path.push(equity); return { result: "max", days: day, equity, path }; }
      }
      highClose = Math.max(highClose, equity);
      if (path) path.push(equity);
      if (equity >= targetLine) {
        if (day >= phase.minDays) return { result: "pass", days: day, equity, path };
        targetDay = day;
      }
    }
    // A phase without a target (funded) simply survives the horizon.
    return { result: phase.target > 0 ? "timeout" : "survived", days: limit, equity, path };
  }

  const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1) + 0.5)))] : null);

  // The whole chain: evaluation phases in order, then (optionally) the funded account for `horizon`
  // trading days. Each phase starts again from the account size, as prop firms do.
  //   config: { balance, riskPct, compound, runs, seed, cap, phases: [...], funded: { enabled, dailyLoss,
  //             maxLoss, lossMode, horizon, split }, fee, paths }
  function simulate(days, config) {
    const runs = Math.max(1, Math.floor(config.runs || 2000));
    const cap = config.cap || 120;
    const random = rng(config.seed || 7);
    const phases = config.phases.filter((phase) => phase && phase.enabled !== false);
    const opts = { balance: config.balance, riskPct: config.riskPct, compound: !!config.compound, cap };
    const perPhase = phases.map((phase) => ({ name: phase.name, reached: 0, pass: 0, daily: 0, max: 0, timeout: 0, days: [] }));
    const funded = { reached: 0, survived: 0, daily: 0, max: 0, profits: [], payouts: [] };
    const totalDays = [];
    const paths = [];
    if (!days.length) return { runs, phases: perPhase, funded, totalDays, paths, fundedRate: 0, empty: true };
    for (let run = 0; run < runs; run += 1) {
      let used = 0, ok = true;
      for (let index = 0; index < phases.length; index += 1) {
        const keepPath = index === 0 && paths.length < (config.paths ?? 40);
        const outcome = runPhase(days, phases[index], { ...opts, keepPath }, random);
        const stat = perPhase[index];
        stat.reached += 1;
        stat[outcome.result] += 1;
        if (keepPath) paths.push({ values: outcome.path, result: outcome.result });
        used += outcome.days;
        if (outcome.result !== "pass") { ok = false; break; }
        stat.days.push(outcome.days);
      }
      if (!ok) continue;
      totalDays.push(used);
      if (config.funded?.enabled) {
        const f = config.funded;
        const outcome = runPhase(days, { target: 0, dailyLoss: f.dailyLoss, maxLoss: f.maxLoss, lossMode: f.lossMode, minDays: 0, maxDays: f.horizon }, { ...opts, cap: f.horizon }, random);
        funded.reached += 1;
        funded[outcome.result === "survived" ? "survived" : outcome.result] += 1;
        const profit = outcome.result === "survived" ? outcome.equity - config.balance : 0;
        funded.profits.push(profit);
        funded.payouts.push(Math.max(0, profit) * (f.split ?? 80) / 100);
      }
    }
    const sortNum = (list) => [...list].sort((a, b) => a - b);
    for (const stat of perPhase) {
      const sorted = sortNum(stat.days);
      stat.passRate = stat.reached ? stat.pass / stat.reached : 0;
      stat.median = quantile(sorted, 0.5); stat.p25 = quantile(sorted, 0.25); stat.p75 = quantile(sorted, 0.75); stat.p90 = quantile(sorted, 0.9);
    }
    const sortedTotal = sortNum(totalDays);
    const fundedRate = totalDays.length / runs;
    const payouts = sortNum(funded.payouts);
    return {
      runs,
      phases: perPhase,
      fundedRate,
      totalDays: sortedTotal,
      total: { median: quantile(sortedTotal, 0.5), p25: quantile(sortedTotal, 0.25), p75: quantile(sortedTotal, 0.75), p90: quantile(sortedTotal, 0.9) },
      attempts: fundedRate ? 1 / fundedRate : Infinity,
      expectedCost: fundedRate && config.fee ? config.fee / fundedRate : null,
      funded: {
        ...funded,
        survivalRate: funded.reached ? funded.survived / funded.reached : 0,
        medianPayout: quantile(payouts, 0.5),
        meanPayout: payouts.length ? payouts.reduce((a, b) => a + b, 0) / payouts.length : 0,
        paidRate: payouts.length ? payouts.filter((value) => value > 0).length / payouts.length : 0,
      },
      paths,
    };
  }

  // Pass probability across risk levels, to find the risk that gets funded most often.
  function riskSweep(days, config, levels = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]) {
    return levels.map((riskPct) => {
      const result = simulate(days, { ...config, riskPct, runs: Math.max(200, Math.floor((config.runs || 2000) / 3)), paths: 0, funded: { ...config.funded, enabled: false } });
      return { riskPct, fundedRate: result.fundedRate, median: result.total.median };
    });
  }

  // Prop-firm templates. Percentages of the account size.
  const PRESETS = {
    "two-step": {
      label: "兩階段（10% / 5%）",
      phases: [
        { name: "階段一", target: 10, dailyLoss: 5, maxLoss: 10, lossMode: "static", minDays: 4, maxDays: 0 },
        { name: "階段二", target: 5, dailyLoss: 5, maxLoss: 10, lossMode: "static", minDays: 4, maxDays: 0 },
      ],
      funded: { dailyLoss: 5, maxLoss: 10, lossMode: "static", split: 80 },
    },
    "one-step": {
      label: "一階段（10%、移動回撤）",
      phases: [{ name: "階段一", target: 10, dailyLoss: 3, maxLoss: 6, lossMode: "trailing", minDays: 0, maxDays: 0 }],
      funded: { dailyLoss: 3, maxLoss: 6, lossMode: "trailing", split: 90 },
    },
    "three-step": {
      label: "三階段（各 5%）",
      phases: [
        { name: "階段一", target: 5, dailyLoss: 4, maxLoss: 8, lossMode: "static", minDays: 3, maxDays: 0 },
        { name: "階段二", target: 5, dailyLoss: 4, maxLoss: 8, lossMode: "static", minDays: 3, maxDays: 0 },
        { name: "階段三", target: 5, dailyLoss: 4, maxLoss: 8, lossMode: "static", minDays: 3, maxDays: 0 },
      ],
      funded: { dailyLoss: 4, maxLoss: 8, lossMode: "static", split: 80 },
    },
  };

  root.TradingNoteChallenge = { rng, tradingDays, sampleStats, runPhase, simulate, riskSweep, quantile, PRESETS };
})(typeof window !== "undefined" ? window : globalThis);
