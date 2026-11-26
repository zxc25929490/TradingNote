import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const app = read("../app.js");
const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));

// Sidebar: 回測 up front, the rest in the folded 進階 group.
const visible = [...nav.matchAll(/<button (?![^>]*\bhidden\b)[^>]*data-view="([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual(visible, ["dashboard", "journal", "rules", "strategies", "tpsimulator", "differences"]);
assert.match(nav, /<span class="nav-section-title">回測<\/span>/);
assert.match(nav, /<span class="nav-section-title" data-default-collapsed>進階<\/span>/);
const labelOf = (id) => nav.match(new RegExp(`data-view="${id}"[^>]*>[^<]*<span>([^<]+)</span>`))[1];
assert.deepEqual(["rules", "tpsimulator", "differences"].map(labelOf), ["規則與錯誤", "TP 模擬", "Mamba 分析"]);
assert.match(nav, /data-view="differences"[^>]*>[^<]*<span>Mamba 分析<\/span><em id="diffBadge">/, "the disagreement count stays on the lead");

// Tabbed pages, lead first, members keep a hidden sidebar button.
const groups = { rules: [["rules", "Rule Book"], ["mistakes", "錯誤資料庫"]], mamba: [["differences", "決策差異"], ["analytics", "深度分析"]] };
const at = (id) => html.indexOf(`<section id="${id}" class="page"`);
for (const [group, members] of Object.entries(groups)) {
  for (const [index, [id, label]] of members.entries()) {
    assert.match(html, new RegExp(`<section id="${id}" class="page"[^>]*data-tab-group="${group}" data-tab-label="${label}"`));
    if (index > 0) {
      assert.match(nav, new RegExp(`<button hidden data-tab-member data-view="${id}"`));
      assert.ok(at(id) > at(members[0][0]), `${members[0][0]} leads ${group}`);
    }
  }
}

// 回測 vs 實盤 is retired: its comparison lives in 差異分析's 三層診斷.
assert.doesNotMatch(nav, /data-view="reality"/);
assert.match(app, /const RETIRED_VIEWS=\{reality:'\.\.\/analysis-system\/index\.html#diagnosis'\};/);
// Both the first load and later hash changes (a link inside this system) go through the redirect.
assert.match(app, /openStartView\(\);\s*window\.addEventListener\('hashchange',openStartView\);/);
assert.match(html, /<script src="\.\.\/shared\/page-tabs\.js\?v=/);

console.log("Research navigation tests passed");
