// Account and cash ledger calculations. No DOM or storage access.
(function (root) {
  const DEFAULT_ID = "account-default";
  const amount = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
  const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
  function accountOf(trade, batches) {
    return batches.find((batch) => batch.id === (trade.batchId || "live-default"))?.accountId || DEFAULT_ID;
  }
  function ledger(initial, trades, flows) {
    const events = [
      ...trades.filter((trade) => trade.recordType !== "missed_opportunity").map((trade, index) => ({ date: trade.date || "", time: trade.time || "", amount: amount(trade.profit), kind: "trade", r: trade.r, index })),
      ...flows.filter((flow) => !flow.voidedAt).map((flow, index) => ({ date: flow.date, time: "23:59:59", amount: amount(flow.amount), kind: "cash", index })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.index - b.index);
    let balance = amount(initial), performance = balance, netCash = 0;
    const points = [{ date: events[0]?.date || "", balance }];
    const performancePoints = [{ date: events[0]?.date || "", balance: performance }];
    const dayBalances = {};
    for (const event of events) {
      balance = round(balance + event.amount);
      if (event.kind === "cash") netCash = round(netCash + event.amount);
      else { performance = round(performance + event.amount); performancePoints.push({ date: event.date, balance: performance }); }
      points.push({ ...event, balance });
      dayBalances[event.date] = balance;
    }
    return { balance, netCash, points, performancePoints, dayBalances };
  }
  function cashEntry({ id, accountId, date, type, value, note = "" }) {
    const parsedDate = new Date(`${date}T00:00:00Z`);
    if (!id || !accountId || !Number.isFinite(parsedDate.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || parsedDate.toISOString().slice(0, 10) !== date) throw new Error("請填寫有效日期。");
    const number = Number(value);
    if (!Number.isFinite(number) || round(number) === 0 || !["deposit", "withdrawal", "adjustment"].includes(type)) throw new Error("請填寫非零金額與有效類型。");
    if (type !== "adjustment" && number <= 0) throw new Error("入金與出金請填寫正數金額。");
    return { id, accountId, date, type, amount: round(type === "withdrawal" ? -number : number), note: String(note).slice(0, 300), createdAt: new Date().toISOString() };
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const identity = (section, value) => section === "deleted" ? String(value) : String(value.localId || value.id);
  // Small, reversible patches preserve unrelated edits made after this operation.
  function diff(before, after) {
    const changes = [];
    for (const section of ["local", "batches", "deleted", "accounts", "flows"]) {
      const old = new Map((before[section] || []).map((value) => [identity(section, value), value]));
      const next = new Map((after[section] || []).map((value) => [identity(section, value), value]));
      for (const id of new Set([...old.keys(), ...next.keys()])) {
        if (!same(old.get(id), next.get(id))) changes.push({ section, id, before: old.get(id) ?? null, after: next.get(id) ?? null });
      }
    }
    return changes;
  }
  function canUndo(state, changes) {
    const indexes = Object.fromEntries(["local", "batches", "deleted", "accounts", "flows"].map((section) => [section, new Map((state[section] || []).map((value) => [identity(section, value), value]))]));
    return changes.every((change) => same(indexes[change.section].get(change.id) ?? null, change.after));
  }
  function applyChanges(state, changes, field) {
    const next = structuredClone(state);
    for (const section of ["local", "batches", "deleted", "accounts", "flows"]) {
      const index = new Map((next[section] || []).map((value) => [identity(section, value), value]));
      for (const change of changes.filter((item) => item.section === section)) {
        if (change[field] === null) index.delete(change.id);
        else index.set(change.id, structuredClone(change[field]));
      }
      next[section] = [...index.values()];
    }
    return next;
  }
  function undo(state, changes) {
    if (!canUndo(state, changes)) throw new Error("這筆資料之後又有變更，無法直接復原。請先檢查較新的修改紀錄。");
    return applyChanges(state, changes, "before");
  }
  function rebase(base, local, remote) {
    const ours = diff(base, local), theirs = diff(base, remote);
    for (const change of ours) {
      const other = theirs.find((item) => item.section === change.section && item.id === change.id);
      if (other && !same(other.after, change.after)) throw new Error("其他分頁已修改相同資料。請先完整備份目前內容，再重新載入以檢查最新版本。");
    }
    return applyChanges(remote, ours, "after");
  }
  // ---- Account cycles ----------------------------------------------------------------------------
  // A prop-firm account gets replaced (challenge failed → new challenge, passed → verification /
  // funded) while the trades stay in the same breakpoints. Each cycle is one such account: its own
  // name, balance and rules, covering the trades dated [startDate, endDate). The live cycle sits in
  // the account's rules (rules.startDate); the closed ones are kept in rules.cycles, oldest first.
  const CYCLE_FIELDS = ["name", "phase", "currency", "initialBalance", "profitTargetPercent", "dailyLossPercent", "maxLossPercent", "minimumDays", "lossMode"];
  const pickCycle = (rules) => Object.fromEntries(CYCLE_FIELDS.filter((key) => rules[key] !== undefined).map((key) => [key, rules[key]]));
  const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  function cycles(rules) {
    const past = (Array.isArray(rules.cycles) ? rules.cycles : []).map((cycle) => ({ ...cycle, current: false }));
    return [...past, { ...pickCycle(rules), id: "current", startDate: rules.startDate || "", endDate: "", current: true }];
  }
  function cycleOf(rules, id) {
    const list = cycles(rules);
    return list.find((cycle) => cycle.id === id) || list.at(-1);
  }
  function inCycle(date, cycle) {
    const day = String(date || "").slice(0, 10);
    return (!cycle?.startDate || day >= cycle.startDate) && (!cycle?.endDate || day < cycle.endDate);
  }
  // Close the live cycle on next.startDate and open a new one with the given name / phase / balance;
  // the challenge percentages carry over unless next overrides them.
  function startCycle(rules, next, closedAt = new Date().toISOString()) {
    if (!isDate(next.startDate)) throw new Error("請填寫新帳戶的開始日期。");
    if (rules.startDate && next.startDate <= rules.startDate) throw new Error(`新帳戶的開始日期要晚於目前帳戶的開始日（${rules.startDate}）。`);
    const balance = Number(next.initialBalance);
    if (!Number.isFinite(balance) || balance <= 0) throw new Error("請填寫新帳戶的初始資金。");
    const past = Array.isArray(rules.cycles) ? rules.cycles : [];
    const closed = {
      ...pickCycle(rules),
      id: `cycle-${past.length + 1}-${rules.startDate || "start"}`,
      startDate: rules.startDate || "",
      endDate: next.startDate,
      outcome: ["passed", "failed"].includes(next.outcome) ? next.outcome : "",
      closedAt,
    };
    return {
      ...rules,
      ...pickCycle(next),
      name: String(next.name || "").trim().slice(0, 40) || rules.name,
      initialBalance: Math.round(balance * 100) / 100,
      startDate: next.startDate,
      accountTypeConfirmed: true,
      cycles: [...past, closed],
    };
  }
  // Move the live cycle's start (帳戶設定): the previous cycle's end follows so no day falls between.
  function moveCycleStart(rules, startDate) {
    if (startDate && !isDate(startDate)) throw new Error("開始日期格式不正確。");
    const past = Array.isArray(rules.cycles) ? rules.cycles.map((cycle) => ({ ...cycle })) : [];
    const previous = past.at(-1);
    if (previous) {
      if (!startDate || startDate <= (previous.startDate || "")) throw new Error(`開始日期要晚於上一個帳戶的開始日（${previous.startDate || "最早"}）。`);
      previous.endDate = startDate;
    }
    return { ...rules, startDate: startDate || "", cycles: past };
  }

  root.TradingNoteAccountBook = { DEFAULT_ID, accountOf, ledger, cashEntry, diff, undo, canUndo, rebase, cycles, cycleOf, inCycle, startCycle, moveCycleStart };
})(typeof window !== "undefined" ? window : globalThis);
