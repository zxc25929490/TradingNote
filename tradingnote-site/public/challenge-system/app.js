// 挑戰 Lab page: reads the live trades of the active account (same rules as the analysis system),
// lets the user set the challenge phases and risk, and draws the simulation from engine.js.
(() => {
  const lab = window.TradingNoteChallenge;
  const charts = window.TradingNoteCharts;
  const KEYS = {
    trades: "tradingnote.localTrades",
    deleted: "tradingnote.deletedTrades",
    accounts: "tradingnote.accounts.v1",
    active: "tradingnote.activeAccount.v1",
    rules: "tradingnote.accountRules",
    settings: "tradingnote.challengeLab.v1",
  };
  const MAX_PHASES = 4;
  const SWEEP = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

  const $ = (selector) => document.querySelector(selector);
  const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch (_) { return fallback; } };
  const readArray = (key) => { const value = readJson(key, []); return Array.isArray(value) ? value : []; };
  const esc = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
  const finite = (value) => value !== "" && value !== null && value !== undefined && Number.isFinite(Number(value));
  const clone = (value) => JSON.parse(JSON.stringify(value));

  // ---- Trades: imported + local, minus deleted, scoped to the active account, de-duplicated ------
  const marketOf = (trade) => String(trade.pair || trade.market || "").trim().toUpperCase();
  const dateOf = (trade) => { const match = String(trade.date || "").match(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/); return match ? `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}` : ""; };
  const baseKey = (trade) => `${trade.source || "TradingNote"}::${trade.row || trade.id || ""}::${trade.date || ""}`;
  const identity = (trade) => trade.externalId || [dateOf(trade), trade.time || "", marketOf(trade), trade.profit ?? "", trade.entry ?? ""].join("::");
  // Same R rules as the analysis system: tiny losses are break-even, EA index trades get a fallback stop.
  function normalizeLiveTrade(trade) {
    const pair = marketOf(trade), lots = Number(trade.lots), profit = Number(trade.profit);
    const isEa = Boolean(trade.externalId || trade.source === "TradingNote MT4 EA");
    const fallbackPips = /^(NAS100|US100)(?:\.|$)/.test(pair) ? 25 : /^(US30|DJ30)(?:\.|$)/.test(pair) ? 30 : null;
    const smallLossBe = Number.isFinite(profit) && profit >= -50 && profit <= 0;
    return { ...trade, r: smallLossBe ? 0 : isEa && fallbackPips && lots > 0 && Number.isFinite(profit) ? profit / (lots * fallbackPips) : trade.r };
  }
  function loadTrades() {
    const deleted = new Set(readArray(KEYS.deleted));
    const local = readArray(KEYS.trades).map((trade, index) => normalizeLiveTrade({ ...trade, id: trade.id ?? 100000 + index, batchId: trade.batchId || "live-default" }));
    const imported = (window.TRADES || []).filter((trade) => !deleted.has(baseKey(trade))).map((trade, index) => normalizeLiveTrade({ ...trade, id: trade.id ?? index + 1, batchId: trade.batchId || "live-default" }));
    const scope = window.TradingNoteAccountScope.scope(localStorage);
    const map = new Map();
    scope.filter([...imported, ...local]).forEach((trade) => map.set(identity(trade), trade));
    return [...map.values()]
      .filter((trade) => trade.recordType !== "missed_opportunity" && dateOf(trade))
      .sort((a, b) => `${dateOf(a)} ${a.time || ""}`.localeCompare(`${dateOf(b)} ${b.time || ""}`));
  }
  function activeRules() {
    const accounts = readArray(KEYS.accounts);
    const id = localStorage.getItem(KEYS.active) || "account-default";
    const account = accounts.find((item) => item.id === id) || accounts[0];
    return account?.rules || readJson(KEYS.rules, {}) || {};
  }

  // ---- Settings ----------------------------------------------------------------------------------
  let trades = [], rules = {}, settings = null, lastResult = null, lastSweep = null, lastStats = null, runTimer = 0;
  const accountPhases = () => [{
    name: String(rules.name || "目前帳戶").slice(0, 20),
    target: Number(rules.profitTargetPercent) || 10,
    dailyLoss: Number(rules.dailyLossPercent) || 5,
    maxLoss: Number(rules.maxLossPercent) || 10,
    lossMode: rules.lossMode === "trailing" ? "trailing" : "static",
    minDays: Number(rules.minimumDays) || 0,
    maxDays: 0,
  }];
  const presetPhases = (id) => id === "account" ? accountPhases() : clone(lab.PRESETS[id]?.phases || lab.PRESETS["two-step"].phases);
  function defaults(stats) {
    const balance = Number(rules.initialBalance) > 0 ? Number(rules.initialBalance) : 100000;
    const implied = stats?.moneyPerR ? stats.moneyPerR / balance * 100 : null;
    return {
      range: "all", pair: "all", haircut: 0, preset: "two-step", phases: presetPhases("two-step"),
      balance, fee: 0, riskPct: implied && implied >= 0.1 && implied <= 5 ? Math.round(implied * 20) / 20 : 1,
      compound: false, funded: true, horizon: 40, split: 80, runs: 3000,
    };
  }
  const save = () => { try { localStorage.setItem(KEYS.settings, JSON.stringify(settings)); } catch (_) { /* storage full */ } };

  // ---- Sample -----------------------------------------------------------------------------------
  function sampleTrades() {
    let list = trades.filter((trade) => finite(trade.r));
    if (settings.pair !== "all") list = list.filter((trade) => marketOf(trade) === settings.pair);
    if (settings.range === "cycle" && rules.startDate) list = list.filter((trade) => dateOf(trade) >= rules.startDate);
    if (settings.range === "last100") list = list.slice(-100);
    if (settings.range === "last50") list = list.slice(-50);
    return list;
  }

  // ---- Formatting -------------------------------------------------------------------------------
  const currency = () => (rules.currency && rules.currency !== "USD" ? `${rules.currency} ` : "$");
  const money = (value) => `${value < 0 ? "-" : ""}${currency()}${Math.round(Math.abs(value)).toLocaleString("en-US")}`;
  const pct = (value, digits = 1) => `${(value * 100).toFixed(value >= 0.9995 || value <= 0.0005 ? 0 : digits)}%`;
  const num = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");
  const days = (value) => (value === null || value === undefined ? "—" : `${value} 天`);
  const tone = (rate) => (rate >= 0.6 ? "pos" : rate >= 0.3 ? "warn" : "neg");

  // ---- Controls ---------------------------------------------------------------------------------
  function phaseEditor() {
    $("#phaseEditor").innerHTML = settings.phases.map((phase, index) => `
      <div class="phase-card" data-index="${index}">
        <header><span>${index + 1}</span><input data-field="name" value="${esc(phase.name)}" maxlength="20" aria-label="階段名稱">${settings.phases.length > 1 ? `<button type="button" data-remove="${index}" aria-label="刪除這個階段">✕</button>` : ""}</header>
        <div class="phase-fields">
          <label>目標 %<input data-field="target" type="number" min="0.5" step="0.5" value="${phase.target}"></label>
          <label>每日虧損 %<input data-field="dailyLoss" type="number" min="0" step="0.5" value="${phase.dailyLoss}"></label>
          <label>最大虧損 %<input data-field="maxLoss" type="number" min="0" step="0.5" value="${phase.maxLoss}"></label>
          <label>回撤<select data-field="lossMode"><option value="static"${phase.lossMode === "static" ? " selected" : ""}>固定</option><option value="trailing"${phase.lossMode === "trailing" ? " selected" : ""}>移動</option></select></label>
          <label>最少天數<input data-field="minDays" type="number" min="0" step="1" value="${phase.minDays}"></label>
          <label>期限天數<input data-field="maxDays" type="number" min="0" step="1" value="${phase.maxDays || ""}" placeholder="不限"></label>
        </div>
      </div>`).join("");
    $("#addPhase").hidden = settings.phases.length >= MAX_PHASES;
  }
  function fillControls() {
    const pairs = [...new Set(trades.filter((trade) => finite(trade.r)).map(marketOf).filter(Boolean))].sort();
    if (settings.pair !== "all" && !pairs.includes(settings.pair)) settings.pair = "all";
    $("#pairSelect").innerHTML = `<option value="all">全部商品</option>${pairs.map((pair) => `<option value="${esc(pair)}">${esc(pair)}</option>`).join("")}`;
    $("#rangeSelect").querySelector('[value="cycle"]').disabled = !rules.startDate;
    if (settings.range === "cycle" && !rules.startDate) settings.range = "all";
    $("#rangeSelect").value = settings.range;
    $("#pairSelect").value = settings.pair;
    $("#haircutSelect").value = String(settings.haircut);
    $("#presetSelect").value = settings.preset;
    $("#balanceInput").value = settings.balance;
    $("#feeInput").value = settings.fee || "";
    $("#feeInput").placeholder = "未填";
    $("#riskInput").value = settings.riskPct;
    $("#compoundSelect").value = settings.compound ? "compound" : "fixed";
    $("#fundedToggle").checked = settings.funded;
    $("#horizonInput").value = settings.horizon;
    $("#splitInput").value = settings.split;
    $("#runsSelect").value = String(settings.runs);
    phaseEditor();
  }
  const positive = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
  function readControls() {
    settings.range = $("#rangeSelect").value;
    settings.pair = $("#pairSelect").value;
    settings.haircut = Number($("#haircutSelect").value) || 0;
    settings.balance = positive($("#balanceInput").value, settings.balance);
    settings.fee = Math.max(0, Number($("#feeInput").value) || 0);
    settings.riskPct = Math.min(10, positive($("#riskInput").value, settings.riskPct));
    settings.compound = $("#compoundSelect").value === "compound";
    settings.funded = $("#fundedToggle").checked;
    settings.horizon = Math.min(250, Math.max(5, Math.round(positive($("#horizonInput").value, 40))));
    settings.split = Math.min(100, Math.max(0, Number($("#splitInput").value) || 0));
    settings.runs = Number($("#runsSelect").value) || 3000;
  }

  // ---- Simulation -------------------------------------------------------------------------------
  function config() {
    const last = settings.phases.at(-1);
    return {
      balance: settings.balance, riskPct: settings.riskPct, compound: settings.compound, runs: settings.runs, seed: 20261204,
      phases: settings.phases, fee: settings.fee,
      funded: { enabled: settings.funded, dailyLoss: last.dailyLoss, maxLoss: last.maxLoss, lossMode: last.lossMode, horizon: settings.horizon, split: settings.split },
    };
  }
  function schedule(delay = 250) {
    clearTimeout(runTimer);
    document.body.classList.add("is-running");
    runTimer = setTimeout(run, delay);
  }
  function run() {
    const list = sampleTrades();
    const sample = lab.tradingDays(list, settings.haircut);
    lastStats = lab.sampleStats(sample, list);
    renderSample(lastStats);
    if (lastStats.trades < 5) {
      lastResult = null; lastSweep = null;
      $("#hero").innerHTML = `<article class="panel empty"><h3>交易樣本不夠</h3><p>目前條件下只有 ${lastStats.trades} 筆有 R 值的交易。至少需要 5 筆（建議 30 筆以上）才能模擬；可以改用「目前帳戶全部交易」或「全部商品」。</p></article>`;
      $("#funnel").innerHTML = "";
      drawCharts();
      document.body.classList.remove("is-running");
      return;
    }
    const cfg = config();
    lastResult = lab.simulate(sample, cfg);
    lastSweep = lab.riskSweep(sample, cfg, SWEEP);
    renderHero(lastResult, lastStats);
    renderFunnel(lastResult);
    drawCharts();
    save();
    document.body.classList.remove("is-running");
  }

  // ---- Rendering --------------------------------------------------------------------------------
  function renderSample(stats) {
    const perDayPct = stats.expectancy * stats.tradesPerDay * settings.riskPct;
    const firstTarget = settings.phases[0]?.target || 0;
    const naive = perDayPct > 0 ? Math.ceil(firstTarget / perDayPct) : null;
    const thin = stats.trades < 30 ? '<p class="warn-text">樣本少於 30 筆，結果的誤差會很大。</p>' : "";
    $("#sampleBox").innerHTML = `
      <dl>
        <div><dt>樣本</dt><dd>${stats.trades} 筆 · ${stats.days} 天</dd></div>
        <div><dt>期間</dt><dd>${esc(stats.first || "—")} → ${esc(stats.last || "—")}</dd></div>
        <div><dt>勝率</dt><dd>${pct(stats.winRate)}</dd></div>
        <div><dt>期望值${settings.haircut ? "（已打折）" : ""}</dt><dd class="${stats.expectancy >= 0 ? "pos" : "neg"}">${stats.expectancy >= 0 ? "+" : ""}${num(stats.expectancy)}R</dd></div>
        <div><dt>平均賺 / 賠</dt><dd>+${num(stats.avgWin)}R / ${num(stats.avgLoss)}R</dd></div>
        <div><dt>每天筆數</dt><dd>${num(stats.tradesPerDay, 1)} 筆</dd></div>
        <div><dt>每週交易天數</dt><dd>${num(stats.daysPerWeek, 1)} 天</dd></div>
      </dl>
      <p class="hint">${naive ? `照平均速度（每天約 ${perDayPct >= 0 ? "+" : ""}${num(perDayPct)}%），第一階段約 ${naive} 個交易日達標；下面的模擬把運氣和連敗也算進去。` : "期望值不是正的：平均而言帳戶會往下走，過關只能靠運氣。"}</p>${thin}`;
    const implied = stats.moneyPerR && Number(rules.initialBalance) > 0 ? stats.moneyPerR / Number(rules.initialBalance) * 100 : null;
    $("#riskHint").innerHTML = implied
      ? `你過去每 1R 約 ${money(stats.moneyPerR)}，以帳戶 ${money(Number(rules.initialBalance))} 換算約每筆 <b>${num(implied)}%</b>。${Math.abs(implied - settings.riskPct) > 0.01 ? ` <button type="button" class="link" data-risk="${Math.round(implied * 100) / 100}">套用</button>` : ""}`
      : "";
  }
  function renderHero(result, stats) {
    const total = result.total;
    const weeks = total.median && stats.daysPerWeek ? total.median / stats.daysPerWeek : null;
    const funded = result.funded;
    const fundedCard = settings.funded
      ? `<article class="kpi"><small>資金帳戶 ${settings.horizon} 個交易日</small><strong class="${tone(funded.survivalRate)}">${result.fundedRate ? pct(funded.survivalRate) : "—"}</strong><span>沒爆倉的比例</span><em>${result.fundedRate ? `出金中位數 ${money(funded.medianPayout || 0)}（分潤 ${settings.split}%）` : "沒有模擬過關"}</em></article>`
      : "";
    const costLine = result.fundedRate
      ? (result.expectedCost ? `預期花費約 ${money(result.expectedCost)}` : "填入挑戰費用即可算出預期花費")
      : "以目前條件幾乎過不了";
    $("#hero").innerHTML = `
      <article class="kpi main">
        <small>拿到資金帳戶的機率</small>
        <strong class="${tone(result.fundedRate)}">${pct(result.fundedRate)}</strong>
        <span>${result.runs.toLocaleString("en-US")} 次模擬 · ${settings.phases.length} 個階段</span>
        <i class="meter"><b style="width:${(result.fundedRate * 100).toFixed(1)}%"></b></i>
      </article>
      <article class="kpi">
        <small>預計要多久</small>
        <strong>${total.median ?? "—"}<u> 個交易日</u></strong>
        <span>${weeks ? `約 ${num(weeks, 1)} 週（你每週交易 ${num(stats.daysPerWeek, 1)} 天）` : "—"}</span>
        <em>順利 ${days(total.p25)} · 保守 ${days(total.p75)} · 最慢 ${days(total.p90)}</em>
      </article>
      <article class="kpi">
        <small>平均要挑戰幾次</small>
        <strong>${Number.isFinite(result.attempts) ? num(result.attempts, 1) : "∞"}<u> 次</u></strong>
        <span>${costLine}</span>
        <em>每筆風險 ${settings.riskPct}% · ${settings.compound ? "複利" : "固定"}</em>
      </article>
      ${fundedCard}`;
  }
  function phaseRules(phase) {
    return `目標 ${phase.target}% · 日損 ${phase.dailyLoss}% · 最大 ${phase.maxLoss}%（${phase.lossMode === "trailing" ? "移動" : "固定"}）${phase.minDays ? ` · 至少 ${phase.minDays} 天` : ""}${phase.maxDays ? ` · ${phase.maxDays} 天內` : ""}`;
  }
  function stack(parts, count) {
    const share = (value) => (count ? value / count : 0);
    return `<i class="stack">${parts.map(([key, value]) => (value ? `<b class="${key}" style="width:${(share(value) * 100).toFixed(2)}%"></b>` : "")).join("")}</i>
      <ul class="reasons">${parts.map(([key, value, text]) => `<li class="${key}"><i></i>${text}<b>${pct(share(value))}</b></li>`).join("")}</ul>`;
  }
  function renderFunnel(result) {
    const cards = result.phases.map((stat, index) => {
      const phase = settings.phases[index];
      const reached = result.runs ? stat.reached / result.runs : 0;
      return `<article class="panel stage">
        <header><span class="step">${index + 1}</span><div><h3>${esc(phase.name)}</h3><p>${phaseRules(phase)}</p></div></header>
        <div class="stage-main">
          <div><small>通過率</small><strong class="${tone(stat.passRate)}">${stat.reached ? pct(stat.passRate) : "—"}</strong><span>抵達這一關 ${pct(reached)}</span></div>
          <div><small>過關天數</small><strong>${stat.median ?? "—"}<u> 天</u></strong><span>P75 ${days(stat.p75)} · P90 ${days(stat.p90)}</span></div>
        </div>
        ${stack([["pass", stat.pass, "過關"], ["daily", stat.daily, "每日虧損"], ["max", stat.max, "最大虧損"], ["timeout", stat.timeout, "時間不夠"]], stat.reached)}
      </article>`;
    });
    if (settings.funded) {
      const funded = result.funded;
      cards.push(`<article class="panel stage funded">
        <header><span class="step">$</span><div><h3>資金帳戶</h3><p>${settings.horizon} 個交易日 · 規則沿用最後一階段 · 分潤 ${settings.split}%</p></div></header>
        <div class="stage-main">
          <div><small>撐過期間</small><strong class="${tone(funded.survivalRate)}">${funded.reached ? pct(funded.survivalRate) : "—"}</strong><span>抵達 ${pct(result.fundedRate)}</span></div>
          <div><small>平均出金</small><strong>${funded.reached ? money(funded.meanPayout) : "—"}</strong><span>有出金的比例 ${funded.reached ? pct(funded.paidRate) : "—"}</span></div>
        </div>
        ${stack([["pass", funded.survived, "撐過期間"], ["daily", funded.daily, "每日虧損"], ["max", funded.max, "最大虧損"]], funded.reached)}
      </article>`);
    }
    $("#funnel").innerHTML = cards.join("");
  }

  function drawCharts() {
    const t = charts.tokens($("#pathChart"));
    const alpha = charts.withAlpha;
    if (!lastResult) {
      charts.line($("#pathChart"), { series: [], height: 280, emptyText: "沒有足夠的交易樣本" });
      charts.bars($("#daysChart"), { values: [], height: 280 });
      charts.line($("#sweepChart"), { series: [], height: 240, emptyText: "沒有足夠的交易樣本" });
      $("#sweepTable").innerHTML = "";
      $("#pathLegend").innerHTML = "";
      return;
    }
    // Paths, as % from the start; the first passing path is drawn as the highlighted one.
    const first = settings.phases[0];
    const color = { pass: alpha(t.pos, 0.5), daily: alpha(t.neg, 0.5), max: alpha(t.neg, 0.5), timeout: alpha(t.muted, 0.45) };
    const paths = [...lastResult.paths].sort((a, b) => (a.result === "pass" ? -1 : 0) - (b.result === "pass" ? -1 : 0));
    const series = paths.map((path, index) => ({
      values: path.values.map((value) => Math.round((value / settings.balance - 1) * 10000) / 100),
      color: index === 0 && path.result === "pass" ? t.accent : color[path.result],
      width: index === 0 ? 2 : 1,
    }));
    const longest = Math.max(2, ...series.map((s) => s.values.length));
    charts.line($("#pathChart"), {
      series, height: 280, tooltip: false, lastLabel: false,
      yFormat: (value) => `${charts.compact(value)}%`,
      xLabels: Array.from({ length: longest }, (_, i) => `第 ${i} 天`),
      refs: [
        { value: first.target, label: `目標 +${first.target}%`, color: t.pos },
        ...(first.maxLoss ? [{ value: -first.maxLoss, label: `最大虧損 −${first.maxLoss}%${first.lossMode === "trailing" ? "（起點）" : ""}`, color: t.neg }] : []),
      ],
    });
    const counts = paths.reduce((acc, path) => ({ ...acc, [path.result]: (acc[path.result] || 0) + 1 }), {});
    $("#pathLegend").innerHTML = `<i class="pass"></i>過關 ${counts.pass || 0}<i class="neg"></i>爆倉 ${(counts.daily || 0) + (counts.max || 0)}<i class="muted"></i>時間不夠 ${counts.timeout || 0}`;

    // Histogram of days to funded (share of all runs per bucket).
    const total = lastResult.totalDays;
    if (total.length) {
      const low = total[0], high = total.at(-1);
      const width = Math.max(1, Math.ceil((high - low + 1) / 28));
      const buckets = Math.floor((high - low) / width) + 1;
      const values = Array(buckets).fill(0);
      for (const value of total) values[Math.floor((value - low) / width)] += 1;
      charts.bars($("#daysChart"), {
        height: 280, label: "佔全部模擬",
        values: values.map((value) => Math.round(value / lastResult.runs * 1000) / 10),
        labels: values.map((_, i) => (width === 1 ? `${low + i} 天` : `${low + i * width}–${low + i * width + width - 1} 天`)),
        yFormat: (value) => `${charts.compact(value)}%`,
      });
    } else {
      charts.bars($("#daysChart"), { values: [], height: 280 });
    }

    // Risk sweep.
    const best = lastSweep.reduce((top, row) => (row.fundedRate > top.fundedRate ? row : top), lastSweep[0]);
    charts.line($("#sweepChart"), {
      height: 240, lastLabel: false,
      series: [{ values: lastSweep.map((row) => Math.round(row.fundedRate * 1000) / 10), color: t.accent, area: true, label: "拿到資金帳戶" }],
      xLabels: lastSweep.map((row) => `每筆 ${row.riskPct}%`),
      yFormat: (value) => `${charts.compact(value)}%`,
    });
    $("#sweepTable").innerHTML = `<table><thead><tr><th>每筆風險</th><th>過關機率</th><th>中位天數</th></tr></thead><tbody>${lastSweep.map((row) => `
      <tr class="${row === best ? "best" : ""}${Math.abs(row.riskPct - settings.riskPct) < 1e-9 ? " current" : ""}" data-risk="${row.riskPct}" tabindex="0" title="改用每筆 ${row.riskPct}%">
        <td>${row.riskPct}%${row === best ? " <em>最高</em>" : ""}${Math.abs(row.riskPct - settings.riskPct) < 1e-9 ? " <em class=\"now\">目前</em>" : ""}</td><td>${pct(row.fundedRate)}</td><td>${days(row.median)}</td>
      </tr>`).join("")}</tbody></table><p class="hint">點一列即可改用那個風險。</p>`;
  }

  // ---- Events -----------------------------------------------------------------------------------
  function useRisk(value) {
    settings.riskPct = value;
    $("#riskInput").value = value;
    schedule(0);
  }
  function wire() {
    const controls = $(".lab-controls");
    controls.addEventListener("input", (event) => {
      const card = event.target.closest(".phase-card");
      if (card) {
        const phase = settings.phases[Number(card.dataset.index)];
        const field = event.target.dataset.field;
        phase[field] = field === "name" || field === "lossMode" ? event.target.value : Math.max(0, Number(event.target.value) || 0);
        if (settings.preset !== "custom") { settings.preset = "custom"; $("#presetSelect").value = "custom"; }
      } else if (event.target.id !== "presetSelect") readControls();
      if (event.target.type !== "text" || card) schedule();
    });
    $("#presetSelect").addEventListener("change", (event) => {
      settings.preset = event.target.value;
      if (settings.preset !== "custom") settings.phases = presetPhases(settings.preset);
      if (lab.PRESETS[settings.preset]?.funded?.split) settings.split = lab.PRESETS[settings.preset].funded.split;
      if (settings.preset === "account" && Number(rules.initialBalance) > 0) settings.balance = Number(rules.initialBalance);
      fillControls();
      schedule(0);
    });
    controls.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-remove]");
      if (remove) {
        settings.phases.splice(Number(remove.dataset.remove), 1);
        settings.preset = "custom"; $("#presetSelect").value = "custom";
        phaseEditor(); schedule(0);
      }
      const risk = event.target.closest("[data-risk]");
      if (risk) useRisk(Number(risk.dataset.risk));
    });
    $("#addPhase").addEventListener("click", () => {
      if (settings.phases.length >= MAX_PHASES) return;
      const last = settings.phases.at(-1);
      settings.phases.push({ ...last, name: `階段${"一二三四"[settings.phases.length]}`, target: Math.max(1, last.target / 2) });
      settings.preset = "custom"; $("#presetSelect").value = "custom";
      phaseEditor(); schedule(0);
    });
    $("#runButton").addEventListener("click", () => { readControls(); schedule(0); });
    $("#sweepTable").addEventListener("click", (event) => { const row = event.target.closest("[data-risk]"); if (row) useRisk(Number(row.dataset.risk)); });
    $("#sweepTable").addEventListener("keydown", (event) => { const row = event.target.closest("[data-risk]"); if (row && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); useRisk(Number(row.dataset.risk)); } });
    let resizeTimer = 0;
    window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawCharts, 150); });
    // Theme, account or trades changed in another frame / tab.
    window.addEventListener("storage", (event) => {
      if (event.key === "tradingnote.theme") { document.documentElement.dataset.theme = event.newValue === "light" ? "light" : "dark"; drawCharts(); }
      if ([KEYS.trades, KEYS.deleted, KEYS.accounts, KEYS.active, KEYS.rules, "tradingnote.liveBatches"].includes(event.key)) { load(); schedule(); }
    });
    window.addEventListener("tradingnote:themechange", drawCharts);
  }

  function load() {
    trades = loadTrades();
    rules = activeRules();
    const saved = readJson(KEYS.settings, null);
    const list = trades.filter((trade) => finite(trade.r));
    const base = defaults(lab.sampleStats(lab.tradingDays(list), list));
    settings = saved && Array.isArray(saved.phases) && saved.phases.length ? { ...base, ...saved, phases: saved.phases.slice(0, MAX_PHASES) } : base;
    if (settings.preset === "account") settings.phases = accountPhases();
    fillControls();
  }

  load();
  wire();
  schedule(0);
})();
