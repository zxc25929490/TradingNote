import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const app = read("../app.js");
const sandbox = { console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(read("../review-quality.js"), sandbox);
const Q = sandbox.TradingNoteReviewQuality;
const plain = (value) => JSON.parse(JSON.stringify(value));

// Same classification as the review system: a session marked "same" means the replay matched.
const sessions = [{ key: "b1::2026-10-01", manualStatus: "same" }, { key: "b1::2026-10-02", manualStatus: "different" }];
assert.equal(Q.reviewClassOf({ batchId: "b1", date: "2026-10-01", reviewClass: "execution_error" }, sessions), "correct_execution");
assert.equal(Q.reviewClassOf({ batchId: "b1", date: "2026-10-02", reviewClass: "correct_execution" }, sessions), "execution_error");
assert.equal(Q.reviewClassOf({ reviewClass: "missed_trade" }, sessions), "missed_trade", "a missed trade stays missed");
assert.equal(Q.reviewClassOf({ reviewClass: "rule_violation", date: "2026-10-03" }, sessions), "rule_violation");
assert.deepEqual(plain(Object.keys(Q.CLASS_LABELS)), ["correct_execution", "execution_error", "rule_violation", "missed_trade"]);

// Four-class distribution and per-strategy correct-execution rate, over reviewed trades only.
const q = Q.reviewQuality([
  { reviewClass: "correct_execution", strategyVersionId: "v1" },
  { reviewClass: "execution_error", strategyVersionId: "v1" },
  { reviewClass: "correct_execution" },
  { reviewClass: "" },
], []);
assert.deepEqual(plain(q.counts.map((row) => row.count)), [2, 1, 0, 0]);
assert.deepEqual(plain(q.byStrategy.map((row) => [row.id, row.count, row.correctRate])), [["v1", 2, 50], ["unassigned", 1, 100]]);

// Sidebar: 分析 up front, 策略與 Edge under 進階.
const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
const visible = [...nav.matchAll(/<button (?![^>]*\bhidden\b)[^>]*data-view="([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual(visible, ["diagnosis", "execution", "findings", "montecarlo", "strategy"]);
assert.match(nav, /<span class="nav-section-title">分析<\/span>/);
assert.match(nav, /<span class="nav-section-title" data-default-collapsed>進階<\/span>[\s\S]*data-view="strategy"/);

// The review system's two tables move to 執行落差; 改善追蹤's analytics move to 差異紀錄.
assert.match(html, /id="reviewClassDistribution"/);
assert.match(html, /id="reviewStrategyQuality"/);
const findings = html.slice(html.indexOf('<section id="findings"'), html.indexOf("</section>", html.indexOf('<section id="findings"')));
assert.match(findings, /<div id="loopContent"><\/div>/);
assert.ok(html.indexOf('id="loopContent"') < html.indexOf("../review-system/loop.js"), "loop.js finds its container when it loads");
assert.ok(html.indexOf("../shared/review-loop.js") < html.indexOf("../review-system/loop.js"));
assert.match(html, /\.\.\/review-system\/loop\.css/);
assert.match(app, /renderReviewQuality\(data\)/);
assert.match(app, /TradingNoteReviewLoopView\?\.render\(/);
assert.match(html, /<script src="\.\.\/shared\/page-tabs\.js\?v=/);

console.log("Review quality tests passed");
