import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
await import("../account-book.js");
await import("../../shared/account-scope.js");
const book = globalThis.TradingNoteAccountBook;
const a = { id: "a", accountId: "first" }, b = { id: "b", accountId: "second" };
assert.equal(book.accountOf({ batchId: "a" }, [a, b]), "first");
const trade = (date, profit) => ({ date, profit });
const cash = (id, date, type, value) => book.cashEntry({ id, date, type, value, accountId: "first" });
const flows = [cash("f1", "2026-01-01", "deposit", 500), cash("f2", "2026-01-03", "withdrawal", 700)];
const ledger = book.ledger(1000, [trade("2026-01-02", 100), trade("2026-01-04", -50)], flows);
assert.equal(ledger.balance, 850);
assert.equal(ledger.netCash, -200);
assert.equal(ledger.performancePoints.at(-1).balance, 1050, "withdrawal is not a trading loss");
assert.equal(ledger.dayBalances["2026-01-02"], 1600);
assert.equal(book.ledger(1000, [], [{ ...flows[0], voidedAt: "now" }]).balance, 1000);
assert.equal(book.ledger(0, [trade("2026-01-01", .1), trade("2026-01-02", .2)], []).balance, .3);
assert.equal(book.ledger(1000, [{ recordType: "missed_opportunity", profit: 999 }], []).balance, 1000);
for (const bad of ["2026-02-30", "2026-99-01", "invalid"]) assert.throws(() => cash("bad", bad, "deposit", 1));
assert.throws(() => cash("bad", "2026-01-01", "withdrawal", -10));
assert.throws(() => cash("bad", "2026-01-01", "deposit", .001));
assert.equal(cash("adjust", "2026-01-01", "adjustment", -5).amount, -5);
const before = { local: [{ localId: "one", profit: 10 }], batches: [], deleted: [], accounts: [], flows: [] };
const after = { ...before, local: [], deleted: ["excel:1"] };
const changes = book.diff(before, after);
assert.deepEqual(book.undo({ ...after, local: [{ localId: "unrelated", profit: 30 }] }, changes).local, [{ localId: "unrelated", profit: 30 }, { localId: "one", profit: 10 }]);
assert.throws(() => book.undo({ ...after, local: [{ localId: "one", profit: 20 }] }, changes), /之後又有變更/);

const remoteState={...before,local:[...before.local,{localId:"from-other-tab",profit:99}]};
assert.ok(book.rebase(before,after,remoteState).local.some((item)=>item.localId==="from-other-tab"));
assert.throws(()=>book.rebase(before,after,{...before,local:[{localId:"one",profit:88}]}),/其他分頁/);

// Run the real account bridge and storage functions in isolation from the canvas/UI.
const source = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
function fn(name) {
 const start = source.indexOf(`function ${name}(`);
 assert.ok(start >= 0, name);
 const body = source.indexOf("{", start);
 let depth=0, quote="", escaped=false;
 for(let i=body;i<source.length;i++) {
  const c=source[i];
  if(quote) { if(escaped)escaped=false;else if(c==="\\")escaped=true;else if(c===quote)quote="";continue; }
  if(c==='"'||c==="'"||c==='`'){quote=c;continue;}
  if(c==="{")depth++;
  if(c==="}"&&--depth===0)return source.slice(start,i+1);
 }
 throw new Error(name);
}
class Storage {
 constructor() { this.values = new Map(); }
 get length() { return this.values.size; }
 key(i) { return [...this.values.keys()][i]; }
 getItem(k) { return this.values.get(k) ?? null; }
 setItem(k, v) { this.values.set(k, String(v)); }
 removeItem(k) { this.values.delete(k); }
}
const storage = new Storage();
const env = { window: { TradingNoteAccountBook: book }, localStorage: storage, crypto, structuredClone, console,
 document: { querySelector: () => ({}) },
 populateAccountRulesForm() {}, refreshAfterDataChange() {}, resetTradeForm() {}, render() {}, showToast() {},
 isoDate: (d) => d.toISOString().slice(0, 10), renderSampleHealth() {},
 sortByDate: (items) => [...items].sort((a, b) => a.date.localeCompare(b.date)),
 computeStats: (items) => ({ totalProfit: items.reduce((sum, t) => sum + Number(t.profit || 0), 0), totalR: 0 }),
};
vm.createContext(env);
const functions = ["liveBatchLabel", "storedArray", "activeAccount", "loadAccounts", "accountBatches", "accountTrades", "accountDomain", "persistAccountDomain", "switchAccount", "saveLocalTrades", "saveLiveBatches", "saveAccountRules", "normalizeAccountRules", "loadAccountRules", "isAllLiveView", "uniqueAcrossLiveBatches", "tradesForActiveView", "tradeIdentityFingerprint", "fingerprintNumber", "normalizeDateValue", "normalizeTimeValue", "computeDailySummaries", "groupTradesByDate", "evaluateObjectives", "buildAccountOverview", "renderAccountOverview"];
vm.runInContext(source.slice(0, source.indexOf("const DEFAULT_RESEARCH_RULES")) + `
var accountRules=loadAccountRules(), accounts=loadAccounts(accountRules), cashflows=[], activeAccountId="account-default";
var localTrades=[], liveBatches=[{ id:"live-default", name:"original", accountId:activeAccountId }], deletedTrades=new Set(), activeLiveBatch="live-default", trades=[];
` + functions.map(fn).join("\n") + source.slice(source.indexOf("window.TradingNoteAccountsBridge = {"), source.indexOf("\npopulateLiveBatchOptions();")), env);
const bridge = env.window.TradingNoteAccountsBridge;
env.saveLiveBatches();
vm.runInContext("accountHistoryReady=true", env);
bridge.create("Second account", "TWD", 5000);
const secondId = bridge.state().activeAccountId;
assert.notEqual(secondId, "account-default");
assert.equal(env.accountTrades([{ batchId: "live-default", profit: 999 }]).length, 0);
bridge.addCash({ date: "2026-01-01", type: "deposit", value: 100, note: "test" });
assert.equal(env.buildAccountOverview([]).currentBalance, 5100);
assert.equal(env.buildAccountOverview([]).stats.totalProfit, 0);
bridge.switchAccount("account-default");
assert.equal(env.buildAccountOverview([]).currentBalance, 100000, "funding and settings are independent");
bridge.moveBatch("live-default", secondId);
assert.ok(env.accountBatches().length > 0, "moving the last batch creates an empty replacement");
bridge.switchAccount(secondId);
assert.equal(env.accountTrades([{ batchId: "live-default", profit: 999 }]).length, 1);
const removed = bridge.state().flows[0];
bridge.voidCash(removed.id);
assert.equal(env.buildAccountOverview([]).currentBalance, 5000);
bridge.undo(bridge.state().history.at(-1).id);
assert.equal(env.buildAccountOverview([]).currentBalance, 5100, "cash void can be undone");
assert.throws(() => bridge.addCash({ date: "2099-01-01", type: "deposit", value: 100 }), /未來日期/);
// Actual overview renderer receives account-wide data despite a filtered subset.
let rendered;
env.window.TradingNoteAccountOverview = { render: (_, model) => { rendered = model; } };
const secondBatch = env.accountBatches()[0].id;
env.trades = [{ batchId: secondBatch, externalId: "one", date: "2026-01-02", profit: 100 }, { batchId: secondBatch, externalId: "two", date: "2026-01-03", profit: -20 }];
env.renderAccountOverview([env.trades[0]]);
assert.equal(rendered.currentBalance, 5180);
assert.equal(rendered.filteredStats.totalProfit, 100);
assert.equal(rendered.stats.totalProfit, 80);
// Registry survives a reload and shared systems can only see this account's batches.
assert.equal(env.loadAccounts({}).length, 2);
const scoped = globalThis.TradingNoteAccountScope.scope(storage);
assert.equal(scoped.account.id, secondId);
assert.equal(scoped.filter([{ batchId: secondBatch }, { batchId: env.liveBatches.find((b) => b.accountId === "account-default").id }]).length, 1);
// Backup restoration recreates account ownership and cash amounts, and legacy backups migrate.
const backupFns = ["restoreUnifiedBackup", "prepareBackupTrade", "backupTradeRecord", "mergeMissingRecords", "restoreAuxiliaryStorage", "mergeReplaySessions", "saveStrategyVersions", "baseTradeKey", "batchFingerprint", "smartTradeFingerprint"];
vm.runInContext(backupFns.map(fn).join("\n") + `
var strategyVersions=[], DEFAULT_RESEARCH_RULES=[], DEFAULT_LEGACY_RESEARCH_RULES=[];
var populateLiveBatchOptions=()=>{};
`, env);
const saved = structuredClone(bridge.state());
const payload = { app: "TradingNoteAll", version: 6, live: { accounts: saved.accounts, cashflows: saved.flows, activeAccountId: secondId, liveBatches: saved.batches, localTrades: [{ localId: "restored", batchId: secondBatch, date: "2026-01-02", profit: 10 }] } };
env.restoreUnifiedBackup(payload, "replace");
assert.equal(bridge.state().accounts.length, 2);
assert.equal(bridge.state().activeAccountId, secondId);
assert.equal(env.buildAccountOverview([]).currentBalance, 5100);
assert.equal(env.accountTrades(env.localTrades).length, 1);
env.restoreUnifiedBackup({ live: { localTrades: [], liveBatches: [{ id: "live-default", name: "legacy" }], accountRules: { name: "FTMO Challenge", phase: "challenge", initialBalance: 25000 } } }, "replace");
assert.equal(bridge.state().activeAccountId, "account-default");
assert.equal(bridge.state().accounts[0].rules.name, "我的交易帳戶");
assert.equal(bridge.state().accounts[0].rules.phase, "personal");
assert.equal(env.accountBatches().length, 1);
assert.equal(env.buildAccountOverview([]).currentBalance, 25000);
console.log("Account ledger, isolation, history, backup and filtered overview tests passed");
