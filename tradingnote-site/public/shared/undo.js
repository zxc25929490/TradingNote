// Undo for every system: each change to the saved data (trades, breakpoints, accounts, cash flows,
// tags, backtests, rules, replays, findings…) becomes one step that can be rolled back with the ↶
// button in the sidebar (and the live header), the 「復原」 link in the message after an action, or Ctrl+Z.
//
// It works one level below the apps: writes to app data keys are captured before they happen, and
// writes made in the same task form one step. The history lives in sessionStorage, so it survives
// reloads and moving between the four systems in the same tab. Loaded early in <head>.
(function initUndo(root) {
  const PREFIXES = ["tradingnote.", "trading-research.", "trs."];
  // Display preferences and bookkeeping are not undo steps.
  const IGNORED = new Set([
    "tradingnote.theme", "tradingnote.sidebar", "tradingnote.effects", "tradingnote.breakpointCompare",
    "tradingnote.lastBackupAt", "tradingnote.system-switching", "tradingnote.advanced-analytics",
    "tradingnote.analysisTolerance", "tradingnote.analysisTargetMoe", "tradingnote.analysisPracticalThreshold",
  ]);
  const HISTORY_KEY = "tnundo.history";
  const LIMIT = 30;
  const isTracked = (key) => typeof key === "string" && PREFIXES.some((prefix) => key.startsWith(prefix)) && !IGNORED.has(key);

  // A stack of steps; each step remembers every key's value from before the step (null = absent).
  function createHistory({ limit = LIMIT, steps = [] } = {}) {
    let open = null;
    return {
      record(key, previous) {
        if (!open) { open = { before: {}, label: "", at: Date.now() }; steps.push(open); if (steps.length > limit) steps.shift(); }
        if (!(key in open.before)) open.before[key] = previous;
      },
      close() { open = null; },
      label(text) { const step = open || steps.at(-1); if (step && !step.label) step.label = text; },
      pop() { open = null; return steps.pop() || null; },
      peek() { return steps.at(-1) || null; },
      steps,
      get size() { return steps.length; },
    };
  }

  const api = { isTracked, createHistory, HISTORY_KEY };
  root.TradingNoteUndo = api;
  if (typeof window === "undefined" || typeof localStorage === "undefined") return;

  const storage = window.localStorage;
  const session = (() => { try { return window.sessionStorage; } catch (_) { return null; } })();
  const loadSteps = () => { try { const value = JSON.parse(session?.getItem(HISTORY_KEY) || "[]"); return Array.isArray(value) ? value : []; } catch (_) { return []; } };
  const history = createHistory({ steps: loadSteps() });
  // Keep the history across reloads; if a big snapshot does not fit, drop the oldest steps.
  function persist() {
    if (!session) return;
    for (;;) {
      try { session.setItem(HISTORY_KEY, JSON.stringify(history.steps)); return; } catch (_) {
        if (history.steps.length <= 1) { try { session.removeItem(HISTORY_KEY); } catch (__) { /* ignore */ } return; }
        history.steps.shift();
      }
    }
  }

  let ready = false; // ignore each app's own start-up writes
  let restoring = false;
  let closeTimer = null;
  const previousSetItem = Storage.prototype.setItem;
  const previousRemoveItem = Storage.prototype.removeItem;
  function capture(key) {
    if (!ready || restoring || !isTracked(key)) return;
    history.record(key, storage.getItem(key));
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => { history.close(); persist(); refresh(); }, 0);
  }
  Storage.prototype.setItem = function setItem(key, value) {
    if (this === storage && storage.getItem(key) !== String(value)) capture(key);
    return previousSetItem.call(this, key, value);
  };
  Storage.prototype.removeItem = function removeItem(key) {
    if (this === storage && storage.getItem(key) !== null) capture(key);
    return previousRemoveItem.call(this, key);
  };

  // The live dashboard can re-read its state in place; the other systems reload the page.
  const canReloadInPlace = () => typeof loadLocalTrades === "function" && typeof refreshAfterDataChange === "function";
  function reloadApp() {
    try {
      localTrades = loadLocalTrades();
      deletedTrades = loadDeletedTrades();
      liveBatches = loadLiveBatches();
      activeLiveBatch = loadActiveLiveBatch();
      strategyVersions = loadStrategyVersions();
      if (typeof loadAccounts === "function" && typeof accounts !== "undefined") {
        accountRules = loadAccountRules();
        accounts = loadAccounts(accountRules);
        cashflows = storedArray(CASHFLOWS_KEY);
        activeAccountId = storage.getItem(ACTIVE_ACCOUNT_KEY) || activeAccountId;
        if (typeof activeAccount === "function" && activeAccount()) accountRules = { ...activeAccount().rules };
        if (typeof accountDomain === "function") lastPersistedDomain = structuredClone(accountDomain());
      } else {
        accountRules = loadAccountRules();
      }
      window.TradingNoteMindset?.reload?.();
      populateLiveBatchOptions();
      refreshAfterDataChange();
      if (document.querySelector("#breakpoints.active")) window.renderBreakpointManager?.();
    } catch (_) {
      location.reload();
    }
  }

  let lastUndone = "";
  function undo() {
    const step = history.pop();
    persist();
    if (!step) return refresh();
    restoring = true;
    try {
      for (const [key, value] of Object.entries(step.before)) {
        if (value == null) storage.removeItem(key);
        else storage.setItem(key, value);
      }
    } finally {
      restoring = false;
    }
    lastUndone = step.label || "上一步";
    if (!canReloadInPlace()) {
      try { session?.setItem("tnundo.notice", lastUndone); } catch (_) { /* ignore */ }
      return location.reload();
    }
    if (typeof closeTradeDetail === "function") closeTradeDetail();
    reloadApp();
    refresh();
    notice(`已復原：${lastUndone}`);
  }

  // ---- UI: sidebar row (every system), live header button, 「復原」 in messages, Ctrl+Z ----
  const buttons = [];
  function refresh() {
    const step = history.peek();
    for (const button of buttons) {
      button.disabled = !step;
      button.title = step ? `復原上一步：${step.label || "資料變更"}（Ctrl+Z）` : "沒有可以復原的動作";
      const text = button.querySelector(".nav-label");
      if (text) text.textContent = step ? `復原：${step.label || "上一步"}` : "復原上一步";
    }
  }
  function notice(message) {
    const toast = document.querySelector("#toast");
    if (typeof showToast === "function") return showToast(message);
    if (typeof window.toast === "function") return window.toast(message);
    if (toast) { toast.textContent = message; toast.hidden = false; setTimeout(() => { toast.hidden = true; }, 3000); }
  }

  function mount() {
    const footer = document.querySelector(".sidebar-footer");
    if (footer && !footer.querySelector(".undo-row")) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "undo-row";
      row.innerHTML = '<span class="nav-icon" aria-hidden="true">↶</span><span class="nav-label">復原上一步</span>';
      row.addEventListener("click", undo);
      footer.prepend(row);
      buttons.push(row);
    }
    const anchor = document.querySelector("#themeToggle");
    if (anchor && !document.querySelector(".undo-button")) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "icon-button undo-button";
      button.setAttribute("aria-label", "復原上一步");
      button.textContent = "↶";
      button.addEventListener("click", undo);
      anchor.before(button);
      buttons.push(button);
    }
    // The apps end each action with a message: use it as the step's name and offer 「復原」 there.
    const toast = document.querySelector("#toast");
    if (toast) {
      new MutationObserver(() => {
        if (toast.hidden || toast.querySelector(".toast-undo")) return;
        const text = toast.textContent.trim();
        const step = history.peek();
        if (!text || text.startsWith("已復原") || toast.classList.contains("error") || !step || Date.now() - step.at > 3000) return;
        history.label(text.replace(/[。.]$/, ""));
        persist();
        refresh();
        const link = document.createElement("button");
        link.type = "button";
        link.className = "toast-undo";
        link.textContent = "復原";
        link.addEventListener("click", undo);
        toast.appendChild(link);
      }).observe(toast, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    }
    refresh();
    // A system that had to reload after an undo says so once it is back.
    try {
      const pending = session?.getItem("tnundo.notice");
      if (pending) { session.removeItem("tnundo.notice"); setTimeout(() => notice(`已復原：${pending}`), 300); }
    } catch (_) { /* ignore */ }
    setTimeout(() => { ready = true; }, 500);
  }

  document.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== "z") return;
    if (event.target.closest?.("input, textarea, select, [contenteditable='true']") || document.querySelector("dialog[open]")) return;
    if (!history.peek()) return;
    event.preventDefault();
    undo();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();

  Object.assign(api, { undo, history });
})(typeof window !== "undefined" ? window : globalThis);
