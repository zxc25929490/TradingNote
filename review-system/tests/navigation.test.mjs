import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const app = read("../app.js");
const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));

// Sidebar: the review workbench up front, 復盤結論 in the folded 進階 group.
const visible = [...nav.matchAll(/<button (?![^>]*\bhidden\b)[^>]*data-view="([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual(visible, ["queue", "lessons"]);
assert.match(nav, /<span class="nav-section-title">復盤<\/span>/);
assert.match(nav, /<span class="nav-section-title" data-default-collapsed>進階<\/span>/);

// 執行落差 and 改善追蹤 are retired: both live in 差異分析 now, on load and on hash changes.
assert.doesNotMatch(nav, /data-view="(patterns|loop)"/);
assert.match(app, /const RETIRED_VIEWS=\{patterns:'\.\.\/analysis-system\/index\.html#execution',loop:'\.\.\/analysis-system\/index\.html#findings'\};/);
assert.match(app, /openStartView\(\);\s*window\.addEventListener\('hashchange',openStartView\);/);
// Their sections stay (renderPatterns and the loop view still write into them), just unreachable.
assert.match(html, /<section id="patterns" class="page">/);
assert.match(html, /<section id="loop" class="page">/);
assert.match(html, /<script src="\.\.\/shared\/page-tabs\.js\?v=/);

console.log("Review navigation tests passed");
