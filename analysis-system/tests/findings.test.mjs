import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const app = read("../app.js");
const sandbox = { console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(read("../findings.js"), sandbox);
const F = sandbox.TradingNoteFindings;
const plain = (value) => JSON.parse(JSON.stringify(value));

// Normalisation: unknown values fall back, trade links are unique, empty log entries are dropped.
const finding = F.normalizeFinding({ title: " 看 TV 進場 ", layer: "nope", status: "x", cause: "slippageR", tradeIds: ["a", "a", "b"], log: [{ text: " " }, { date: "2026-11-01", text: "量到平均 2.5 點" }] });
assert.equal(finding.title, "看 TV 進場");
assert.equal(finding.layer, "execution");
assert.equal(finding.status, "hypothesis");
assert.deepEqual(plain(finding.tradeIds), ["a", "b"]);
assert.equal(finding.log.length, 1);
assert.equal(finding.metric, "attribution", "a known cause is measured by its own attribution field");
assert.equal(F.normalizeFinding({ causeLabel: "報價來源不同" }).metric, "replayGap");

// Impact: recorded attribution wins; otherwise the per-trade estimate times the linked trades.
const trades = [
  { id: "a", date: "2026-10-20", r: -1.1, slippageR: 0.1 },
  { id: "b", date: "2026-10-21", r: 0.9, slippageR: 0.12 },
  { id: "c", date: "2026-10-22", r: 1, slippageR: 0 },
];
const keyOf = (trade) => trade.id;
let impact = F.impactOf(finding, trades, keyOf);
assert.equal(impact.count, 2);
assert.equal(impact.source, "attribution");
assert.ok(Math.abs(impact.total - 0.22) < 1e-9);
impact = F.impactOf(F.normalizeFinding({ tradeIds: ["a", "c", "gone"], impactPerTrade: -0.1 }), trades, keyOf);
assert.equal(impact.source, "estimate");
assert.ok(Math.abs(impact.total - 0.2) < 1e-9, "estimate is stored as a positive loss");
assert.equal(impact.missing, 1, "links to trades no longer in scope are counted, not lost");
assert.deepEqual(plain(F.suggestTrades(trades, "slippageR").map(keyOf)), ["a", "b"]);

// Verification: before vs after the fix date on the chosen metric.
const day = (offset) => new Date(Date.UTC(2026, 8, 1) + offset * 86400000).toISOString().slice(0, 10);
const history = [
  ...Array.from({ length: 30 }, (_, i) => ({ date: day(i), r: 0.5, slippageR: 0.12 + (i % 3) * 0.01 })),
  ...Array.from({ length: 30 }, (_, i) => ({ date: day(40 + i), r: 0.6, slippageR: 0.02 + (i % 3) * 0.01 })),
];
const fixed = F.normalizeFinding({ cause: "slippageR", fixDate: day(40) });
let check = F.verification(fixed, history);
assert.equal(check.before.n, 30);
assert.equal(check.after.n, 30);
assert.equal(check.state, "improved", "lower slippage after the fix is an improvement");
check = F.verification(F.normalizeFinding({ cause: "slippageR", fixDate: day(55) }), history.slice(0, 40));
assert.equal(check.state, "collecting", "fewer than 10 trades after the fix: not judged yet");
assert.equal(F.verification(F.normalizeFinding({ cause: "slippageR" }), history).state, "no-fix-date");
// Replay gap uses the realised replay R and skips "no entry" replays.
assert.equal(F.metricValue({ r: 1, replayR: 2 }, "replayGap", "", (value) => value / 2), 0);
assert.equal(F.metricValue({ r: 1, replayR: 2, replayDecision: "skip" }, "replayGap", ""), null);

assert.deepEqual(plain(F.summary([fixed, F.normalizeFinding({ status: "resolved" })])), { hypothesis: 1, confirmed: 0, fixing: 0, resolved: 1, rejected: 0 });

// Wiring.
assert.match(html, /<button data-view="findings">/);
assert.match(html, /<section id="findings" class="page">/);
assert.match(html, /<dialog id="findingDialog"/);
assert.ok(html.indexOf("findings.js") < html.indexOf('src="app.js'), "loaded before app.js so its quick buttons exist on first render");
assert.match(app, /findings:'差異紀錄'/);
assert.match(app, /TradingNoteFindings\?\.quickButton/);
assert.ok(F.STORE_KEY.startsWith("tradingnote."), "backed up and synced");

console.log("Findings tests passed");
