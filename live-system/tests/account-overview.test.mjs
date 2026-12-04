import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

await import("../account-overview.js");
const overview = globalThis.TradingNoteAccountOverview;
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

// Money statistics are derived from the same trades and balance path the page draws.
const model = {
  initial: 100000,
  stats: { averageWin: 2, averageLoss: -1 },
  trades: [
    { profit: 500, lots: 1, holdingSeconds: 600 },
    { profit: -200, lots: 2, holdingSeconds: 1200 },
    { profit: 300, lots: 1 },
    { profit: -400, lots: 1 },
  ],
  balancePoints: [
    { balance: 100000 }, { balance: 100500 }, { balance: 100300 }, { balance: 100600 }, { balance: 100200 },
  ],
};
const stats = overview.tradeStats(model);
assert.equal(stats.count, 4);
assert.equal(stats.lots, 5);
assert.equal(stats.avgWin, 400);
assert.equal(stats.avgLoss, -300);
assert.equal(stats.best, 500);
assert.equal(stats.worst, -400);
assert.equal(stats.profitFactorMoney, 800 / 600);
assert.equal(stats.expectancyMoney, 50);
assert.equal(stats.maxDrawdown, 400, "peak 100600 -> 100200");
assert.equal(stats.rrr, 2);
assert.equal(stats.avgHold, 900);

// The overview is the landing page and reuses the objectives page's rule evaluation.
assert.match(html, /<section id="account" class="page active" data-page="account">/);
assert.match(html, /href="#account" data-page-link="account"/);
assert.match(app, /function evaluateObjectives\(items, rules = accountRules\)/);
// 換新帳戶: the overview and objectives count only the live account's period; older accounts stay viewable.
assert.match(app, /const model = buildAccountOverview\(cycleTrades\(all, cycle\), cycle\);/);
assert.match(app, /renderObjectives\(cycleTrades\([\s\S]*?, currentCycle\(\)\)\);/);
assert.match(app, /window\.TradingNoteStartCycle = \(\) =>/);
assert.match(app, /window\.TradingNoteViewCycle = \(id\) =>/);
assert.match(html, /id="accountStartInput" type="date"/);
// The rules form rebuilds accountRules: it must keep the archived accounts.
assert.match(app, /accountRules = \{\r?\n    startDate: moved\.startDate,\r?\n    cycles: moved\.cycles,/);
assert.match(app, /function renderObjectives\(items\) \{\r?\n  const \{[\s\S]*?\} = evaluateObjectives\(items\);/);
assert.match(app, /setPage\(window\.location\.hash\.slice\(1\) \|\| "account"\);/);
// Every name renderObjectives reads from the shared evaluation must be destructured (a missed one broke start-up once).
const block = app.slice(app.indexOf("function renderObjectives(items) {"), app.indexOf("} = evaluateObjectives(items);"));
for (const name of ["positiveProfit", "bestDay", "bestDayPercent", "extraNeeded", "discipline", "maxLossFloor", "dailyLimit"]) {
  assert.ok(block.includes(name), `renderObjectives destructures ${name}`);
}

// Accounts are not assumed to be in a challenge: the default is a normal account, challenge rules
// (objectives card, target / max-loss lines, pass status) only apply to challenge-type phases.
const overviewSource = fs.readFileSync(new URL("../account-overview.js", import.meta.url), "utf8");
assert.match(app, /phase: "personal",/);
assert.match(html, /<option value="personal">一般帳戶/);
assert.match(overviewSource, /const isChallenge = \(model\) => \["challenge", "verification", "funded"\]\.includes\(model\.rules\.phase\);/);
assert.match(overviewSource, /\$\{isChallenge\(model\) \? objectives\(model\) : accountHealth\(model\)\}/);
assert.match(app, /window\.TradingNoteSetAccountMode = \(mode\) =>/);

// Calendar days and daily-summary rows open the day's detail; its trades open the trade drawer.
assert.match(overviewSource, /data-day="\$\{esc\(info\.date\)\}" tabindex="0" role="button"/);
assert.match(overviewSource, /<tr data-day="\$\{esc\(day\.date\)\}" tabindex="0" class="acct-clickable">/);
assert.match(overviewSource, /function dayDetail\(model\)/);
assert.match(overviewSource, /function selectDay\(container, date\)/);
// The day detail is a floating window (native dialog), with previous / next trading day navigation;
// opening a trade closes it first because the trade drawer sits below the dialog's top layer.
assert.match(overviewSource, /dayDialog = document\.createElement\("dialog"\);/);
assert.match(overviewSource, /dialog\.showModal\(\);/);
assert.match(overviewSource, /data-day-step-dir="prev"/);
assert.match(overviewSource, /dayDialog\.close\(\);\s+root\.TradingNoteOpenTrade\?\.\(id\);/);
assert.doesNotMatch(overviewSource, /calendarState\.selected \? dayDetail\(model\)/, "no inline panel any more");

// Visual effects are opt-in in every system (no html.fx-on unless the user switched them on).
for (const system of ["live-system", "research-system", "review-system", "analysis-system"]) {
  const page = fs.readFileSync(new URL(`../../${system}/index.html`, import.meta.url), "utf8");
  assert.match(page, /localStorage\.getItem\('tradingnote\.effects'\)==='on'/, `${system} restores the effects switch early`);
}
assert.match(fs.readFileSync(new URL("../effects.css", import.meta.url), "utf8"), /html\.fx-on \{/);

// The day dialog also carries .acct (display: grid); a closed dialog must still be hidden, or it sits
// at the bottom of the page after the first close.
{
  const overviewCss = fs.readFileSync(new URL("../account-overview.css", import.meta.url), "utf8");
  const themeCss = fs.readFileSync(new URL("../../shared/theme.css", import.meta.url), "utf8");
  assert.match(overviewCss, /\.acct-day-dialog:not\(\[open\]\) \{ display: none; \}/);
  assert.match(themeCss, /html\[data-theme\] dialog:not\(\[open\]\) \{ display: none !important; \}/);
}

// Legacy sample defaults migrate without changing balances or customized accounts.
const context = vm.createContext({});
vm.runInContext(app.slice(app.indexOf("function normalizeAccountRules("), app.indexOf("function loadStrategyVersions(")), context);
const legacy = { name: "FTMO Challenge", phase: "challenge", initialBalance: 25000, dailyLossPercent: 3 };
const migrated = context.normalizeAccountRules(legacy);
assert.equal(migrated.phase, "personal");
assert.equal(migrated.name, "我的交易帳戶");
assert.equal(migrated.initialBalance, 25000);
assert.equal(migrated.dailyLossPercent, 3);
assert.equal(legacy.phase, "challenge", "source data is not mutated");
assert.equal(context.normalizeAccountRules({ ...legacy, accountTypeConfirmed: true }).phase, "challenge");
assert.equal(context.normalizeAccountRules({ ...legacy, name: "My funded account" }).phase, "challenge");

// The same losses are recorded normally for personal accounts and flagged only for challenges.
context.accountRules = { initialBalance: 100000, dailyLossPercent: 5, maxLossPercent: 10, lossMode: "static", phase: "personal" };
context.sortByDate = (trades) => trades;
context.groupTradesByDate = (trades) => new Map([["2026-10-27", trades]]);
vm.runInContext(app.slice(app.indexOf("function computeDailySummaries("), app.indexOf("// One evaluation of the challenge rules")), context);
assert.equal(context.computeDailySummaries([{ profit: -15000 }])[0].status, "recorded");
context.accountRules.phase = "challenge";
assert.equal(context.computeDailySummaries([{ profit: -15000 }])[0].status, "breach");

// Render actual section HTML: a normal account has no challenge badge or daily rule verdict.
const sectionContext = vm.createContext({});
vm.runInContext(overviewSource.replace("{ render, tradeStats };", "{ render, tradeStats, header, daily };"), sectionContext);
const sections = sectionContext.TradingNoteAccountOverview;
const displayModel = {
  rules: { name: "我的交易帳戶", phase: "personal" },
  trades: [], initial: 100000, passed: false, warning: false,
  days: [{ date: "2026-10-27", count: 1, lots: 1, profit: -15000, totalR: -1, closingBalance: 85000, status: "breach" }],
};
assert.doesNotMatch(sections.header(displayModel), /acct-status|挑戰規則設定/);
assert.doesNotMatch(sections.daily(displayModel), /違規|<th>狀態/);
displayModel.rules.phase = "challenge";
assert.match(sections.header(displayModel), /已違反規則/);
assert.match(sections.daily(displayModel), /違規/);

console.log("Account overview tests passed");
