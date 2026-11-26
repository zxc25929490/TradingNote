import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const source = read("../undo.js");

// ---- What counts as data ----
const bare = { console };
bare.globalThis = bare;
vm.createContext(bare);
vm.runInContext(source, bare);
const { isTracked, createHistory } = bare.TradingNoteUndo;
for (const key of ["tradingnote.localTrades", "tradingnote.accounts.v1", "tradingnote.cashflows.v1", "tradingnote.gapFindings.v1", "trs.trades", "trading-research.rules.v1"]) {
  assert.equal(isTracked(key), true, `${key} is data`);
}
for (const key of ["tradingnote.theme", "tradingnote.sidebar", "tradingnote.breakpointCompare", "tnsync.state", "other"]) {
  assert.equal(isTracked(key), false, `${key} is not an undo step`);
}

// ---- History: grouping, labels, limit ----
const history = createHistory({ limit: 3 });
history.record("tradingnote.localTrades", "[1]");
history.record("tradingnote.localTrades", "[1,2]"); // same step keeps the value from before the step
history.record("tradingnote.liveBatches", null);
history.label("刪除交易");
history.close();
assert.equal(history.size, 1);
assert.equal(history.peek().before["tradingnote.localTrades"], "[1]");
assert.equal(history.peek().before["tradingnote.liveBatches"], null);
for (let i = 0; i < 4; i += 1) { history.record("tradingnote.localTrades", String(i)); history.close(); }
assert.equal(history.size, 3, "oldest steps drop off past the limit");

// ---- In a page: capture, survive a reload, restore ----
class FakeStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}
const localStorage = new FakeStorage();
const sessionStorage = new FakeStorage();
localStorage.data.set("tradingnote.localTrades", "[\"a\"]");

function page(extra = {}) {
  const queue = [];
  const env = {
    console, Storage: FakeStorage, localStorage, sessionStorage, Date, JSON, Object, Array, String,
    setTimeout: (fn) => { queue.push(fn); return queue.length; }, clearTimeout() {},
    document: { readyState: "complete", addEventListener() {}, querySelector: () => null },
    location: { reloads: 0, reload() { this.reloads += 1; } },
    ...extra,
  };
  env.window = env;
  env.globalThis = env;
  // Each page load re-patches the prototype, like a real reload starting from a fresh Storage.
  FakeStorage.prototype.setItem = function setItem(key, value) { this.data.set(key, String(value)); };
  FakeStorage.prototype.removeItem = function removeItem(key) { this.data.delete(key); };
  vm.createContext(env);
  vm.runInContext(source, env);
  env.flush = () => { while (queue.length) queue.shift()(); };
  env.flush(); // start-up grace period
  return env;
}

// A system without in-place reload (e.g. review): the change is recorded…
const review = page();
localStorage.setItem("tradingnote.localTrades", "[\"a\",\"b\"]");
localStorage.setItem("tradingnote.accounts.v1", "[{\"id\":\"x\"}]");
review.flush();
localStorage.setItem("tradingnote.theme", "light");
review.flush();
assert.equal(review.TradingNoteUndo.history.size, 1, "one action, one step; display settings ignored");

// …and still there after a reload or moving to another system in the same tab.
const live = page({
  loadLocalTrades: () => JSON.parse(localStorage.getItem("tradingnote.localTrades") || "[]"),
  loadDeletedTrades: () => new Set(), loadLiveBatches: () => [], loadActiveLiveBatch: () => "live-default",
  loadStrategyVersions: () => [], loadAccountRules: () => ({}), populateLiveBatchOptions() {},
  refreshAfterDataChange() { live.refreshed = (live.refreshed || 0) + 1; },
});
vm.runInContext("var localTrades, deletedTrades, liveBatches, activeLiveBatch, strategyVersions, accountRules;", live);
assert.equal(live.TradingNoteUndo.history.size, 1, "history survives the reload");
live.TradingNoteUndo.undo();
assert.equal(localStorage.getItem("tradingnote.localTrades"), "[\"a\"]");
assert.equal(localStorage.getItem("tradingnote.accounts.v1"), null, "a key that did not exist is removed again");
assert.equal(localStorage.getItem("tradingnote.theme"), "light");
assert.equal(live.refreshed, 1, "the live dashboard re-reads its data in place");
assert.equal(live.location.reloads, 0);
assert.equal(live.TradingNoteUndo.history.size, 0, "the restore itself is not a new step");

// The other systems reload the page after restoring.
localStorage.setItem("trs.trades", "[1]");
const research = page();
localStorage.setItem("trs.trades", "[1,2]");
research.flush();
research.TradingNoteUndo.undo();
assert.equal(localStorage.getItem("trs.trades"), "[1]");
assert.equal(research.location.reloads, 1);

// ---- Wiring: every system loads it in <head>, before its app ----
for (const system of ["live-system", "research-system", "review-system", "analysis-system"]) {
  const html = read(`../../${system}/index.html`);
  const at = html.indexOf("../shared/undo.js");
  assert.ok(at > 0 && at < html.indexOf("</head>"), `${system} loads shared/undo.js in <head>`);
}

console.log("Undo tests passed");
