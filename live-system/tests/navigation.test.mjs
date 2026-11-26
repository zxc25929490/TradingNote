import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const app = read("../app.js");
const startHere = read("../start-here.js");
const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
const pageStarts = [...html.matchAll(/<section id="([a-z-]+)" class="page/g)].map((match) => ({ id: match[1], at: match.index }));
const sectionOf = (id) => {
  const index = pageStarts.findIndex((page) => page.id === id);
  return html.slice(pageStarts[index].at, pageStarts[index + 1]?.at ?? html.indexOf("</main>"));
};

// Sidebar: the daily pages, then the folded 進階 group.
const visible = [...nav.matchAll(/<a (?![^>]*\bhidden\b)[^>]*data-page-link="([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual(visible, ["account", "trades", "period", "analytics", "breakpoints", "objectives", "checklist"]);
assert.match(nav, /<span class="nav-section-title">每天<\/span>/);
assert.match(nav, /<span class="nav-section-title" data-default-collapsed>進階<\/span>/);
const labelOf = (id) => nav.match(new RegExp(`data-page-link="${id}"[^>]*>(?:<span[^>]*>[^<]*</span>)?([^<]+)<`))[1].trim();
assert.deepEqual(["analytics", "breakpoints", "objectives", "checklist"].map(labelOf), ["統計分析", "斷點", "帳戶與目標", "下單工具"]);

// Merged pages: hidden sidebar members plus tab groups on the sections, lead first.
const groups = {
  stats: [["analytics", "深度分析"], ["advanced-stats", "進階統計"], ["mindset", "心態與標籤"], ["tp-analysis", "TP 統計"]],
  breakpoints: [["breakpoints", "斷點管理"], ["breakpoint-compare", "斷點比較"]],
  account: [["objectives", "帳戶設定"], ["income-goals", "收入目標"]],
  tools: [["checklist", "交易檢查"], ["calculator", "風控計算"]],
};
for (const [group, members] of Object.entries(groups)) {
  for (const [index, [id, label]] of members.entries()) {
    assert.match(sectionOf(id), new RegExp(`^<section id="${id}" class="page"[^>]*data-tab-group="${group}" data-tab-label="${label}"`), `${id} is in ${group}`);
    if (index > 0) assert.match(nav, new RegExp(`<a hidden data-tab-member href="#${id}" data-page-link="${id}"`), `${id} keeps a hidden sidebar item`);
  }
}
const order = (id) => html.indexOf(`<section id="${id}" class="page"`);
for (const members of Object.values(groups)) {
  const leadAt = order(members[0][0]);
  for (const [id] of members.slice(1)) assert.ok(leadAt >= 0 && order(id) > leadAt, `${members[0][0]} comes before ${id}, so it leads the tabs`);
}

// Retired pages: no sidebar entry, old links lead to the new home.
assert.doesNotMatch(nav, /data-page-link="dashboard"/);
assert.match(app, /const RETIRED_PAGES = \{ dashboard: "account", review: "period" \};/);
assert.match(app, /pageName === "strategy"\) \{ window\.location\.href = "\.\.\/research-system\/index\.html#strategies"/);
assert.ok(sectionOf("analytics").includes('id="pairBars"'), "商品分布 moved to 統計分析");
assert.ok(sectionOf("period").includes('id="weeklyReport"') && sectionOf("period").includes('id="actionItems"'), "每週自動報告 moved to 週月績效");
assert.doesNotMatch(startHere, /review-system\/index\.html#loop/, "改善追蹤 now lives in 差異分析");
assert.match(startHere, /analysis-system\/index\.html#findings/);
assert.match(html, /<script src="\.\.\/shared\/page-tabs\.js\?v=/);

console.log("Live navigation tests passed");
