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
  root.TradingNoteAccountBook = { DEFAULT_ID, accountOf, ledger, cashEntry, diff, undo, canUndo, rebase };
})(typeof window !== "undefined" ? window : globalThis);
