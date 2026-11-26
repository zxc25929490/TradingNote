// Account controls, cash ledger and recoverable change history.
(function (root) {
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const $ = (selector) => document.querySelector(selector);
  const bridge = () => root.TradingNoteAccountsBridge;
  let limit = 30;
  let historyMode = "all";
  const money = (value, currency) => new Intl.NumberFormat("zh-TW", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value || 0));
  const options = (accounts, selected) => accounts.map((account) => `<option value="${esc(account.id)}" ${account.id === selected ? "selected" : ""}>${esc(account.rules.name)} · ${esc(account.rules.currency || "USD")}</option>`).join("");
  function render() {
    if (!bridge()) return;
    const state = bridge().state();
    const account = state.accounts.find((item) => item.id === state.activeAccountId);
    const currency = account.rules.currency || "USD";
    const selector = $("#accountSelect");
    selector.innerHTML = options(state.accounts, state.activeAccountId);
    const panel = $("#accountToolsPanels");
    // Preserve an unsaved cash form while the filter bar rerenders the dashboard.
    const draft = panel.querySelector("#cashEntryForm") ? Object.fromEntries(new FormData(panel.querySelector("#cashEntryForm"))) : {};
    const sameAccount = panel.dataset.account === state.activeAccountId;
    panel.dataset.account = state.activeAccountId;
    const flows = state.flows.filter((flow) => flow.accountId === state.activeAccountId).sort((a, b) => b.date.localeCompare(a.date));
    const history = state.history.filter((entry) => entry.accountId === state.activeAccountId).reverse();
    const recycle = (entry) => entry.changes.some((change) => (change.section === "local" && change.before && !change.after) || (change.section === "deleted" && !change.before && change.after));
    const shownHistory = historyMode === "trash" ? history.filter(recycle) : history;
    const kind = { deposit: "入金", withdrawal: "出金", adjustment: "資金調整" };
    const summary = (change) => {
      const section = { local: "交易", batches: "斷點", deleted: "內建交易顯示", accounts: "帳戶", flows: "資金紀錄" }[change.section];
      const describe = (record) => {
        if (record === null) return "無";
        if (typeof record !== "object") return "已隱藏";
        if (change.section === "accounts") return `${record.rules.name} · ${record.rules.currency || "USD"} · 初始資金 ${record.rules.initialBalance}`;
        if (change.section === "batches") return `${record.name} · ${state.accounts.find((item) => item.id === record.accountId)?.rules.name || "原帳戶"}`;
        if (change.section === "flows") return `${record.date} ${kind[record.type]} ${money(record.amount, currency)} ${record.voidedAt ? "（已作廢）" : ""} ${record.note || ""}`;
        return `${record.date || ""} ${record.pair || ""} · ${money(record.profit, currency)} · ${record.r ?? "—"}R · ${record.review || record.lesson || ""}`;
      };
      const fields = { profit: "淨損益", r: "R", entry: "進場價", stopLoss: "止損價", takeProfit: "止盈價", exitPrice: "出場價", review: "復盤", lesson: "心得", improvement: "改善行動", batchId: "斷點", initialBalance: "初始資金", currency: "幣別", phase: "帳戶類型", name: "名稱", amount: "金額", date: "日期", note: "備註", voidedAt: "作廢時間" };
      const oldFields = change.section === "accounts" ? change.before?.rules : change.before;
      const newFields = change.section === "accounts" ? change.after?.rules : change.after;
      const fieldDetails = oldFields && newFields && typeof oldFields === "object" && typeof newFields === "object"
        ? Object.entries(fields).filter(([key]) => JSON.stringify(oldFields[key]) !== JSON.stringify(newFields[key])).map(([key, label]) => `<span>${label}：${esc(oldFields[key] ?? "—")} → ${esc(newFields[key] ?? "—")}</span>`).join("") : "";
      return `<li><b>${section}</b>${fieldDetails}<span>原：${esc(describe(change.before))}</span><span>後：${esc(describe(change.after))}</span></li>`;
    };
    panel.innerHTML = `
      <section class="panel account-tools-panel"><div class="panel-heading"><div><h2>資金流水</h2><p>以 ${esc(currency)} 記錄。入出金不算交易損益；同日資金異動計於日結。調整可填正負數。</p></div></div>
        <form id="cashEntryForm" class="cash-entry-form">
          <label>日期<input type="date" name="date" required /></label>
          <label>類型<select name="type"><option value="deposit">入金</option><option value="withdrawal">出金／提領／分潤</option><option value="adjustment">資金調整</option></select></label>
          <label>金額（${esc(currency)}）<input type="number" name="value" step="0.01" required /></label>
          <label>備註<input name="note" maxlength="300" placeholder="例如：銀行入金、獲利提領" /></label>
          <button class="primary-button" type="submit">新增紀錄</button>
        </form>
        <div class="table-wrap"><table class="daily-summary-table"><thead><tr><th>日期</th><th>類型</th><th>金額</th><th>備註</th><th>操作</th></tr></thead><tbody>${flows.length ? flows.map((flow) => `<tr><td>${esc(flow.date)}</td><td>${kind[flow.type]}${flow.voidedAt ? "（已作廢）" : ""}</td><td>${esc(money(flow.amount, currency))}</td><td>${esc(flow.note)}</td><td>${flow.voidedAt ? "—" : `<button type="button" class="ghost-button" data-void-cash="${esc(flow.id)}">作廢</button>`}</td></tr>`).join("") : '<tr><td colspan="5">尚無資金異動；初始資金請在上方帳戶資料設定。</td></tr>'}</tbody></table></div>
      </section>
      <section class="panel account-tools-panel"><div class="panel-heading"><div><h2>斷點所屬帳戶</h2><p>一個帳戶可以有多個策略斷點。同一筆交易的歷史副本在帳戶總覽只計一次；不同斷點仍各自保存。</p></div></div>
        <div class="account-batch-list">${state.batches.filter((batch) => batch.accountId === state.activeAccountId).map((batch) => `<form data-account-batch="${esc(batch.id)}"><strong>${esc(batch.name)}</strong><label>所屬帳戶<select name="target">${options(state.accounts, batch.accountId)}</select></label><button type="submit" class="ghost-button">移轉斷點</button></form>`).join("")}</div>
      </section>
      <section class="panel account-tools-panel"><div class="panel-heading"><div><h2>回收桶與修改歷史</h2><p>顯示本次升級後的修改。復原只影響當次變更；若資料後來又被修改，會阻止覆蓋。</p></div><select id="accountHistoryMode" aria-label="歷史紀錄類型"><option value="all">全部修改</option><option value="trash">回收桶（刪除紀錄）</option></select></div>
        <div class="account-history">${shownHistory.slice(0, limit).map((entry) => `<article><div><b>${esc(entry.label)}</b><small>${esc(new Date(entry.at).toLocaleString("zh-TW"))} · ${entry.changes.length} 項變更</small></div><button type="button" class="ghost-button" data-undo-account="${esc(entry.id)}" ${bridge().canUndo(entry.id) ? "" : 'disabled title="資料已再修改或此變更已復原，無法直接復原"'}>復原這次變更</button><details><summary>查看修改前後</summary><ul>${entry.changes.map(summary).join("")}</ul></details></article>`).join("") || '<p>目前沒有符合的紀錄。</p>'}</div>${shownHistory.length > limit ? '<button type="button" class="ghost-button" data-more-history>載入更多</button>' : ""}
      </section>`;
    $("#accountHistoryMode").value = historyMode;
    const form = $("#cashEntryForm");
    if (sameAccount) for (const [name, value] of Object.entries(draft)) form.elements[name].value = value;
    if (!form.elements.date.value) { const today = new Date(); form.elements.date.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`; }
  }
  function run(action) {
    try { action(); } catch (error) { bridge().toast(error.message, "error"); }
  }
  if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", () => {
    $("#accountSelect").addEventListener("change", (event) => { limit = 30; run(() => bridge().switchAccount(event.target.value)); });
    $("#newAccountButton").addEventListener("click", () => $("#newAccountDialog").showModal());
    $("#cancelNewAccount").addEventListener("click", () => $("#newAccountDialog").close());
    $("#newAccountForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const name = form.elements.name.value.trim(), initial = Number(form.elements.initial.value);
      if (!name || !Number.isFinite(initial) || initial <= 0) return;
      run(() => { bridge().create(name, form.elements.currency.value, initial); $("#newAccountDialog").close(); form.reset(); });
    });
    $("#accountToolsPanels").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.target;
      if (form.id === "cashEntryForm") run(() => { bridge().addCash(Object.fromEntries(new FormData(form))); $("#cashEntryForm").elements.value.value = ""; $("#cashEntryForm").elements.note.value = ""; });
      else if (form.dataset.accountBatch) {
        if (form.elements.target.value === bridge().state().activeAccountId) return;
        if (confirm("移轉會將整個斷點及其中交易移到所選帳戶，金額不會自動換匯。請確認帳戶與幣別正確。")) run(() => bridge().moveBatch(form.dataset.accountBatch, form.elements.target.value));
      }
    });
    $("#accountToolsPanels").addEventListener("change", (event) => { if (event.target.id === "accountHistoryMode") { historyMode = event.target.value; limit = 30; render(); } });
    $("#accountToolsPanels").addEventListener("click", (event) => {
      const undo = event.target.closest("[data-undo-account]");
      if (undo && confirm("復原這次變更？此操作也會保留在修改歷史中。")) run(() => bridge().undo(undo.dataset.undoAccount));
      const cash = event.target.closest("[data-void-cash]");
      if (cash && confirm("作廢這筆資金紀錄？原始紀錄會保留。")) run(() => bridge().voidCash(cash.dataset.voidCash));
      if (event.target.closest("[data-more-history]")) { limit += 30; render(); }
    });
  });
  root.TradingNoteAccountTools = { render };
})(typeof window !== "undefined" ? window : globalThis);
