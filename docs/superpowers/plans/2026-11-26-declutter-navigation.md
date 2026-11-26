# 精簡導覽與合併重複頁面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 每個系統的側欄只常駐主線頁面（共 9 個），少用頁面收進預設收合的「進階」群組（12 個）；重複頁面以頂端分頁合併，或退役並把舊網址導向新家。

**Architecture:** 新增共用模組 `shared/page-tabs.js`，依 `<section>` 上的 `data-tab-group` / `data-tab-label` 在頁面頂端畫分頁列，點分頁就點擊該頁隱藏的側欄項目，沿用各系統原本的換頁程式。「退役」的頁面只拿掉側欄入口並導向新家，DOM 留著不顯示：實盤的 render 每次都會寫入這些頁面裡的元素，刪掉會讓頁面報錯。`shared/sidebar.js` 支援 `data-default-collapsed`。

**Tech Stack:** 純 HTML／CSS／JavaScript（classic script，全域變數跨檔案共用），測試用 `node:assert` + `node:vm`，以 `node scripts/test.mjs` 執行。

**Spec:** `docs/superpowers/specs/2026-11-26-declutter-navigation-design.md`

## Global Constraints

- 不改任何 localStorage 資料鍵與資料格式，不刪任何資料。
- 側欄文字依設計文件逐字使用：群組「每天」「進階」「回測」「復盤」「分析」，項目「統計分析」「斷點」「帳戶與目標」「下單工具」「規則與錯誤」「TP 模擬」「Mamba 分析」。
- 每個改過的 JS／CSS，在引用它的 `index.html` 裡把 `?v=` 改成 `20261126-N`。
- 改檔時保留檔案原本的換行（CRLF 或 LF）。
- 每個 commit 之前先跑 `node scripts/sync-site.mjs`，再跑 `node scripts/test.mjs`，必須全部通過。
- commit 訊息結尾加 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。

## Review Focus

1. **舊書籤或舊網址**（`#mindset`、`#dashboard`、`#reality`、`#loop`、`#patterns`）要打開新家，而且被合併的頁面要停在對應的分頁上（Task 2–4 的導向測試）。
2. **已有側欄偏好的使用者**：第一次看到「進階」時是收合的；之後使用者展開了，重新整理也要維持展開（Task 1 的 `seen` 測試）。
3. **收合中的「進階」**：如果目前頁面屬於「進階」，它的主項目仍要顯示並標成 active（Task 1 的 lead-active 測試）。
4. **回復上一步之後**：目前所在的分頁頁面要正常重畫，不能跳回首頁（Task 6 的瀏覽器檢查）。
5. **手機版抽屜選單**：隱藏的成員項目不能露出來；分頁列在窄螢幕要能換行（Task 1 的 CSS 斷言、Task 6 的手機寬度檢查）。

---

### Task 1: 共用分頁列與「進階」預設收合

**Files:**
- Create: `shared/page-tabs.js`
- Modify: `shared/sidebar.js`（群組折疊段，約 :40-61 與 `apply()`）
- Modify: `shared/sidebar.css`（加一條規則）、`shared/theme.css`（分頁列樣式）
- Test: `shared/tests/page-tabs.test.mjs`（新）、`shared/tests/sidebar.test.mjs`

**Interfaces:**
- Produces: `window.TradingNotePageTabs = { groupsFrom(sections), sync() }`
  - `groupsFrom(sections: Array<{id, group, label}>) -> Map<group, Array<{id, label}>>`，保留 DOM 順序，第一個成員就是 lead。
  - 標記規則：同群組每個 `<section>` 都有 `data-tab-group="<group>"` 和 `data-tab-label="<分頁名>"`；lead 的側欄項目照常顯示（文字為群組名），其他成員的側欄項目加上 `hidden data-tab-member`。
  - `sync()`：找出 `.page.active`。如果它屬於某群組，就在該 section 開頭放 `<div class="page-tabs" role="tablist">`，每個成員一個 `<button data-tab-target="<id>">`，目前頁面加 `aria-selected="true"`；並把 lead 的側欄項目（`nav [data-view="<lead>"], nav [data-page-link="<lead>"]`）加上 `.active`。點分頁時，點擊 `nav [data-view|data-page-link="<id>"]`。
  - 以 `MutationObserver` 監看所有 `.page` 的 `class` 變化，觸發 `sync()`。
- Produces（sidebar）：`.nav-section-title` 可加 `data-default-collapsed`。`state.seen: string[]` 記錄已見過的群組名稱；名稱不在 `seen` 裡的群組會加入 `state.collapsed`，然後加進 `seen` 並存檔。

- [ ] **Step 1: 寫失敗的測試** `shared/tests/page-tabs.test.mjs`

```js
// groupsFrom keeps DOM order and groups by name
const groups = T.groupsFrom([
  { id: "analytics", group: "stats", label: "深度分析" },
  { id: "account", group: "", label: "" },
  { id: "mindset", group: "stats", label: "心態與標籤" },
]);
assert.deepEqual([...groups.keys()], ["stats"]);
assert.deepEqual(groups.get("stats").map((t) => t.id), ["analytics", "mindset"]);
// sidebar.css hides hidden nav members even where nav items use display:flex
assert.match(sidebarCss, /nav \[hidden\] \{ display: none !important; \}/);
// sidebar.js honours data-default-collapsed once per group name
assert.match(sidebarJs, /data-default-collapsed|defaultCollapsed/);
assert.match(sidebarJs, /state\.seen/);
```

再用 `node:vm` 建一個假 DOM 測 `sync()`。假 DOM 有兩個 section（`analytics`、`mindset`，同 group）和兩個側欄按鈕，第二個 `hidden`；把 `mindset` 設為 active 後呼叫 `sync()`，斷言：
- `mindset` 開頭有 2 顆分頁按鈕，第二顆是 `aria-selected="true"`；
- `analytics` 的側欄按鈕有 `.active`；
- 點第一顆分頁時，會呼叫 `analytics` 側欄按鈕的 `click()`。

- [ ] **Step 2: 執行測試，確認失敗**

Run: `node shared/tests/page-tabs.test.mjs`
Expected: FAIL（`shared/page-tabs.js` 不存在）

- [ ] **Step 3: 實作 `shared/page-tabs.js`；修改 `shared/sidebar.js`；在 `shared/sidebar.css` 加 `nav [hidden] { display: none !important; }`；在 `shared/theme.css` 加 `.page-tabs` 樣式**

分頁列沿用 `.acct-seg`／`.bc-chip` 的外觀，`flex-wrap: wrap`，下方留 16px。sidebar 的變更：建群組時讀 `title.hasAttribute("data-default-collapsed")`；`state` 預設值加 `seen: []`。

- [ ] **Step 4: 執行測試，確認通過**

Run: `node shared/tests/page-tabs.test.mjs && node shared/tests/sidebar.test.mjs`
Expected: 兩個都 PASS

- [ ] **Step 5: Commit**（`shared/page-tabs.js` 這時還沒有頁面載入，對使用者沒有影響）

---

### Task 2: 實盤中樞的側欄、分頁群組與退役頁面

**Files:**
- Modify: `live-system/index.html`（`<nav>` 約 :40-62；各 section 的屬性；把 `#pairBars` 所在的 panel 從 `#dashboard` 移到 `#analytics`；把 `#weeklyReport`、`#actionItems` 所在的 panel 從 `#review` 移到 `#period`；在 `<head>` 的 `undo.js` 之後載入 `../shared/page-tabs.js`）
- Modify: `live-system/app.js` 的 `setPage()`（約 :3160）
- Modify: `live-system/start-here.js:81`（「改善追蹤」的連結）
- Modify: `shared/sidebar.js` 的 `NAV_ICONS`：統計分析→`chart`、斷點→`sliders`、帳戶與目標→`flag`、下單工具→`check`
- Test: `live-system/tests/navigation.test.mjs`（新）、`shared/tests/sidebar.test.mjs` 的 `EXPECTED_GROUPS["live-system"]`

**Interfaces:**
- Consumes: Task 1 的標記規則。
- Produces: `RETIRED_PAGES = { dashboard: "account", review: "period" }`，以及 `strategy` 改導向 `../research-system/index.html#strategies`。

側欄（依序；方括號內是隱藏的成員）：
- **每天**：帳戶總覽 `account`、交易紀錄 `trades`
- **進階**（`data-default-collapsed`）：
  - 週月績效 `period`
  - 統計分析 `analytics`［`advanced-stats`、`mindset`、`tp-analysis`］
  - 斷點 `breakpoints`［`breakpoint-compare`］
  - 帳戶與目標 `objectives`［`income-goals`］
  - 下單工具 `checklist`［`calculator`］

分頁名稱：深度分析、進階統計、心態與標籤、TP 統計；斷點管理、斷點比較；帳戶設定、收入目標；交易檢查、風控計算。拿掉 `dashboard` 的側欄項目。

- [ ] **Step 1: 寫失敗的測試** `live-system/tests/navigation.test.mjs`

```js
const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
const visible = [...nav.matchAll(/<a (?![^>]*hidden)[^>]*data-page-link="([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(visible, ["account", "trades", "period", "analytics", "breakpoints", "objectives", "checklist"]);
assert.match(nav, /<span class="nav-section-title" data-default-collapsed>進階<\/span>/);
for (const id of ["advanced-stats", "mindset", "tp-analysis"]) assert.match(html, new RegExp(`<section id="${id}"[^>]*data-tab-group="stats"`));
assert.doesNotMatch(nav, /data-page-link="dashboard"/);
assert.match(app, /RETIRED_PAGES = \{ dashboard: "account", review: "period" \}/);
assert.ok(sectionOf("analytics").includes('id="pairBars"'), "商品分布 moved to 統計分析");
assert.ok(sectionOf("period").includes('id="weeklyReport"'), "每週自動報告 moved to 週月績效");
```

- [ ] **Step 2: 執行測試，確認失敗**

Run: `node live-system/tests/navigation.test.mjs`
Expected: FAIL

- [ ] **Step 3: 實作上述標記、搬移、`setPage` 對照表與 start-here 連結**

`setPage(name)` 一開始先處理兩件事：
- `name === "strategy"` → `location.href = "../research-system/index.html#strategies"`；
- `RETIRED_PAGES[name]` 存在 → 把 `name` 換成對應的新頁。

start-here 裡「改善追蹤」的連結改成 `../analysis-system/index.html#findings`。

- [ ] **Step 4: 執行測試，確認通過**

Run: `node live-system/tests/navigation.test.mjs && node scripts/test.mjs`
Expected: 全部 PASS

- [ ] **Step 5: Commit**

---

### Task 3: 歷史回測的側欄與分頁群組

**Files:**
- Modify: `research-system/index.html`（`<nav id="nav">`；section 屬性；載入 `../shared/page-tabs.js`）
- Modify: `research-system/app.js:211`：`openResearchView` 之前加入 `#reality` 的導向
- Modify: `shared/sidebar.js` 的 `NAV_ICONS`：規則與錯誤→`book`、TP 模擬→`target`、Mamba 分析→`diff`
- Test: `research-system/tests/navigation.test.mjs`（新）、`shared/tests/sidebar.test.mjs` 的 `EXPECTED_GROUPS["research-system"]`

側欄：
- **回測**：研究總覽 `dashboard`、回測紀錄 `journal`
- **進階**（`data-default-collapsed`）：
  - 規則與錯誤 `rules`［`mistakes`］
  - 策略版本 `strategies`
  - TP 模擬 `tpsimulator`
  - Mamba 分析 `differences`［`analytics`］

分頁名稱：Rule Book、錯誤資料庫；決策差異、深度分析。`differences` 的 `<em id="diffBadge">` 保留在 lead 項目上。拿掉 `reality` 的側欄項目。

- [ ] **Step 1: 寫失敗的測試**：斷言可見的 `data-view` 依序是 `dashboard, journal, rules, strategies, tpsimulator, differences`；`mistakes`、`analytics` 的 section 帶有正確的 `data-tab-group`；`app.js` 含 `location.hash==='#reality'` 導向 `../analysis-system/index.html#diagnosis`。
- [ ] **Step 2: 執行** `node research-system/tests/navigation.test.mjs`，預期 FAIL。
- [ ] **Step 3: 實作。**
- [ ] **Step 4: 執行** `node research-system/tests/navigation.test.mjs && node scripts/test.mjs`，預期全部 PASS。
- [ ] **Step 5: Commit**

---

### Task 4: 實盤復盤的側欄與退役頁面

**Files:**
- Modify: `review-system/index.html`（`<nav>` :~37-45；載入 `../shared/page-tabs.js`）
- Modify: `review-system/app.js:79` 最後一行：`openReviewView(...)` 之前先做導向
- Test: `review-system/tests/navigation.test.mjs`（新）、`shared/tests/sidebar.test.mjs` 的 `EXPECTED_GROUPS["review-system"]`

側欄：**復盤**：復盤工作台 `queue`｜**進階**（`data-default-collapsed`）：復盤結論 `lessons`。拿掉 `patterns`、`loop` 的側欄項目，它們的 section 保留（`renderPatterns()` 和 loop view 仍會寫入）。

導向：`#patterns` → `../analysis-system/index.html#execution`；`#loop` → `../analysis-system/index.html#findings`。

- [ ] **Step 1: 寫失敗的測試**：可見的 `data-view` 只有 `queue, lessons`；`app.js` 含上述兩個導向。
- [ ] **Step 2: 執行，預期 FAIL。**
- [ ] **Step 3: 實作。**
- [ ] **Step 4: 執行** `node review-system/tests/navigation.test.mjs && node scripts/test.mjs`，預期全部 PASS。
- [ ] **Step 5: Commit**

---

### Task 5: 差異分析：側欄、復盤品質表與改善追蹤

**Files:**
- Create: `analysis-system/review-quality.js`
- Modify: `analysis-system/index.html`：
  - `<nav>`；
  - `#execution` 加一個 panel，內含 `#reviewClassDistribution` 與 `#reviewStrategyQuality`；
  - `#findings` 在 `#findingCounts` 之前加 `<div id="loopContent"></div>`；
  - 載入 `../shared/review-loop.js`、`../review-system/loop.js`、`../review-system/loop.css`、`review-quality.js`、`../shared/page-tabs.js`。
- Modify: `analysis-system/app.js` 的 `render()`：在 `renderExecution` 之後呼叫兩個新的 render。
- Test: `analysis-system/tests/review-quality.test.mjs`（新）、`shared/tests/sidebar.test.mjs` 的 `EXPECTED_GROUPS["analysis-system"]`

**Interfaces:**
- Produces（`analysis-system/review-quality.js`，掛在 `window.TradingNoteReviewQuality`）：
  - `CLASS_LABELS`：照抄 `review-system/app.js` 的四類標籤，鍵為 `correct_execution`、`execution_error`、`rule_violation`、`missed_trade`。
  - `reviewClassOf(trade, sessions) -> string`：與 `review-system` 的 `effectiveReviewClass` 相同規則。session key 是 `${trade.batchId||'live-default'}::${trade.date||''}`，`manualStatus` 為 `same` 時回傳 `correct_execution`，為 `different` 時回傳 `execution_error`。
  - `reviewQuality(trades, sessions) -> { counts: Array<{key,label,count}>, byStrategy: Array<{id,count,correctRate}> }`
- Consumes: `window.TradingNoteReviewLoopView.render(trades, { fields: ATTR, classOf })`（`review-system/loop.js` 既有）。`sessions` 從 `localStorage["tradingnote.replaySessions.v1"]` 讀取。

側欄：
- **分析**：三層診斷 `diagnosis`、執行落差 `execution`、差異紀錄 `findings`、Monte Carlo `montecarlo`
- **進階**（`data-default-collapsed`）：策略與 Edge `strategy`

- [ ] **Step 1: 寫失敗的測試**

```js
const sessions = [{ key: "b1::2026-10-01", manualStatus: "same" }];
assert.equal(Q.reviewClassOf({ batchId: "b1", date: "2026-10-01", reviewClass: "execution_error" }, sessions), "correct_execution");
assert.equal(Q.reviewClassOf({ reviewClass: "missed_trade" }, sessions), "missed_trade");
const q = Q.reviewQuality([
  { reviewClass: "correct_execution", strategyVersionId: "v1" },
  { reviewClass: "execution_error", strategyVersionId: "v1" },
  { reviewClass: "" },
], []);
assert.deepEqual(q.counts.map((c) => c.count), [1, 1, 0, 0]);
assert.deepEqual(q.byStrategy.map((s) => [s.id, s.count, s.correctRate]), [["v1", 2, 50]]);
assert.match(html, /<div id="loopContent"><\/div>/);
assert.ok(html.indexOf("review-loop.js") < html.indexOf("../review-system/loop.js"));
```

- [ ] **Step 2: 執行** `node analysis-system/tests/review-quality.test.mjs`，預期 FAIL。
- [ ] **Step 3: 實作模組、標記與 `render()` 的呼叫。**

`loop.js` 會在載入時抓 `#loopContent`，所以 `#loopContent` 必須在 `loop.js` 的 `<script>` 之前就已經在 DOM 裡。

- [ ] **Step 4: 執行** `node analysis-system/tests/review-quality.test.mjs && node scripts/test.mjs`，預期全部 PASS。
- [ ] **Step 5: Commit**

---

### Task 6: 連結收尾與四系統實機驗證

**Files:**
- Modify: 任何仍指向退役頁面的連結。找出方式：
  `grep -rnE "#(dashboard|reality|patterns|loop)\b|index\.html#(reality|patterns|loop)" --include=*.js --include=*.html live-system research-system review-system analysis-system shared`
  合法保留的只有：Task 2–4 的導向對照表本身，以及退役頁面 DOM 內部的連結。
- Modify: `README.md` 的資料夾說明，改成新的側欄分組。

- [ ] **Step 1: 跑上面的 grep，把結果清到只剩合法保留的項目。**
- [ ] **Step 2:** `node scripts/sync-site.mjs && node scripts/test.mjs`，預期全部 PASS。
- [ ] **Step 3: 在瀏覽器檢查（`.claude/launch.json` 的 `tradingnote`，port 8765），四個系統逐一確認：**
  - 側欄常駐項目符合設計，「進階」預設收合；
  - 點分頁可以切換；開 `#mindset` 這種網址會停在「統計分析」的「心態與標籤」分頁；
  - 開 `#dashboard`、`#reality`、`#loop`、`#patterns` 會到新家；
  - 刪一筆交易再按 ↶：目前分頁正常重畫；
  - 375px 寬：抽屜選單沒有露出隱藏項目，分頁列會換行。
- [ ] **Step 4: Commit**
