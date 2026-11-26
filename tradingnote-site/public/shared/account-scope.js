(function (root) {
  function read(storage, key, fallback) { try { return JSON.parse(storage.getItem(key) || "null") || fallback; } catch (_) { return fallback; } }
  function scope(storage) {
    const accounts = read(storage, "tradingnote.accounts.v1", []);
    const id = storage.getItem("tradingnote.activeAccount.v1") || "account-default";
    const account = accounts.find((item) => item.id === id) || accounts[0];
    const batches = read(storage, "tradingnote.liveBatches", []);
    const belongs = (batch) => !account || (batch.accountId || "account-default") === account.id;
    const visible = batches.filter(belongs);
    const filter = (trades) => !account ? trades : trades.filter((trade) => visible.some((batch) => batch.id === (trade.batchId || "live-default")));
    return { account, batches: visible, filter };
  }
  root.TradingNoteAccountScope = { scope };
})(typeof window !== "undefined" ? window : globalThis);
