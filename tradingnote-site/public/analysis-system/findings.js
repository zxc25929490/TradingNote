// Gap findings (差異紀錄): a detailed record of every difference found between backtest, replay and
// live trading — what was seen, which trades show it, how much R it costs, the root cause, the fix,
// and whether the fix worked (before / after the fix date, computed from the trades themselves).
// Stored under tradingnote.gapFindings.v1, so it is backed up and synced like the rest of the data.
// Pure functions are exported for tests; the page uses app.js globals (liveTrades, liveBatches, ATTR,
// dateOf, identity, finite, esc, maximumToRealized) and opens from anywhere via TradingNoteFindings.open().
(function initFindings(root) {
  const STORE_KEY = "tradingnote.gapFindings.v1";
  const LAYERS = [
    { id: "strategy", label: "策略定義", hint: "回測 ≠ Replay：規則本身沒寫清楚或不適用" },
    { id: "reading", label: "判讀", hint: "同一張圖，回測和實盤看法不同" },
    { id: "execution", label: "執行", hint: "Replay ≠ 實盤：進出場、漏單、亂做" },
    { id: "cost", label: "成本", hint: "點差、滑價、延遲、報價來源不同" },
    { id: "market", label: "市場狀態", hint: "波動、消息、時段改變" },
    { id: "other", label: "其他", hint: "" },
  ];
  const STATUSES = [
    { id: "hypothesis", label: "假設中" },
    { id: "confirmed", label: "已確認" },
    { id: "fixing", label: "修正中" },
    { id: "resolved", label: "已解決" },
    { id: "rejected", label: "不成立" },
  ];
  const METRICS = [
    { id: "attribution", label: "此原因的每筆 R 落差", unit: "R", better: "lower" },
    { id: "replayGap", label: "實盤 R − Replay R", unit: "R", better: "higher" },
    { id: "liveR", label: "實盤平均 R", unit: "R", better: "higher" },
  ];
  const DEFAULT_CAUSES = [
    ["missedTradeR", "漏單"], ["earlyExitR", "提早出場"], ["extraTradeR", "額外亂做"],
    ["lateEntryR", "進場位置不同"], ["slippageR", "滑價／交易成本"], ["marketDriftR", "市場狀態差異"],
  ];
  const finiteNumber = (value) => value !== "" && value != null && Number.isFinite(Number(value));
  const today = () => new Date().toISOString().slice(0, 10);
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const mean = (values) => (values.length ? sum(values) / values.length : null);

  function normalizeFinding(value = {}) {
    const pick = (list, id, fallback) => (list.some((item) => item.id === id) ? id : fallback);
    return {
      id: String(value.id || `gf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
      title: String(value.title || "").trim(),
      layer: pick(LAYERS, value.layer, "execution"),
      cause: String(value.cause || ""),
      causeLabel: String(value.causeLabel || "").trim(),
      status: pick(STATUSES, value.status, "hypothesis"),
      discoveredAt: String(value.discoveredAt || today()).slice(0, 10),
      observation: String(value.observation || ""),
      evidence: String(value.evidence || ""),
      impactPerTrade: finiteNumber(value.impactPerTrade) ? Math.abs(Number(value.impactPerTrade)) : null,
      tradeIds: [...new Set((value.tradeIds || []).map(String))],
      rootCause: String(value.rootCause || ""),
      action: String(value.action || ""),
      fixDate: String(value.fixDate || "").slice(0, 10),
      breakpointId: String(value.breakpointId || ""),
      metric: pick(METRICS, value.metric, value.cause && DEFAULT_CAUSES.some(([field]) => field === value.cause) ? "attribution" : "replayGap"),
      log: (value.log || []).filter((entry) => entry && String(entry.text || "").trim())
        .map((entry) => ({ date: String(entry.date || today()).slice(0, 10), text: String(entry.text).trim() })),
      createdAt: String(value.createdAt || new Date().toISOString()),
      updatedAt: String(value.updatedAt || value.createdAt || new Date().toISOString()),
    };
  }

  // R lost per linked trade: the recorded attribution for this cause when there is one, otherwise the
  // manual per-trade estimate.
  function impactOf(finding, trades, keyOf) {
    const ids = new Set(finding.tradeIds);
    const linked = trades.filter((trade) => ids.has(keyOf(trade)));
    const attributed = finding.cause ? linked.map((trade) => Math.max(0, Number(trade[finding.cause]) || 0)) : [];
    const fromAttribution = sum(attributed);
    const perTrade = fromAttribution > 0 ? fromAttribution / linked.length : finding.impactPerTrade;
    return {
      linked,
      count: linked.length,
      perTrade,
      total: fromAttribution > 0 ? fromAttribution : finiteNumber(finding.impactPerTrade) ? finding.impactPerTrade * linked.length : null,
      source: fromAttribution > 0 ? "attribution" : finiteNumber(finding.impactPerTrade) ? "estimate" : "none",
      missing: finding.tradeIds.length - linked.length,
    };
  }

  // Trades worth linking to a finding about `cause`: those already attributed to it.
  function suggestTrades(trades, cause) {
    if (!cause) return [];
    return trades.filter((trade) => Number(trade[cause]) > 0);
  }

  function metricValue(trade, metric, cause, realize = (value) => value) {
    if (metric === "attribution") return cause ? Math.max(0, Number(trade[cause]) || 0) : null;
    if (metric === "replayGap") {
      return finiteNumber(trade.r) && finiteNumber(trade.replayR) && trade.replayDecision !== "skip"
        ? Number(trade.r) - Number(realize(Number(trade.replayR)))
        : null;
    }
    return finiteNumber(trade.r) && !trade.riskUnavailable ? Number(trade.r) : null;
  }

  // Two-sided Welch test; the normal approximation is fine for the sample sizes we report on.
  function welch(a, b) {
    if (a.length < 2 || b.length < 2) return null;
    const variance = (values) => { const m = mean(values); return sum(values.map((value) => (value - m) ** 2)) / (values.length - 1); };
    const se = Math.sqrt(variance(a) / a.length + variance(b) / b.length);
    if (!se) return { diff: mean(b) - mean(a), p: mean(b) === mean(a) ? 1 : 0 };
    const z = (mean(b) - mean(a)) / se;
    const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
    return { diff: mean(b) - mean(a), p: 2 * (1 - 0.5 * (1 + erf(Math.abs(z) / Math.SQRT2))) };
  }

  // Before vs after the fix date, on the finding's metric, across all live trades in scope.
  function verification(finding, trades, { realize, minimum = 10 } = {}) {
    if (!finding.fixDate) return { state: "no-fix-date" };
    const dated = trades.filter((trade) => /^\d{4}-\d{2}-\d{2}$/.test(String(trade.date || "").slice(0, 10)));
    const values = (list) => list.map((trade) => metricValue(trade, finding.metric, finding.cause, realize)).filter((value) => value != null);
    const before = values(dated.filter((trade) => String(trade.date).slice(0, 10) < finding.fixDate));
    const after = values(dated.filter((trade) => String(trade.date).slice(0, 10) >= finding.fixDate));
    const metric = METRICS.find((item) => item.id === finding.metric);
    const result = { state: "collecting", metric, before: { n: before.length, mean: mean(before) }, after: { n: after.length, mean: mean(after) }, minimum };
    if (before.length < minimum || after.length < minimum) return result;
    const test = welch(before, after);
    const improved = metric.better === "lower" ? test.diff < 0 : test.diff > 0;
    result.test = test;
    result.state = test.p < 0.05 ? (improved ? "improved" : "worse") : "unclear";
    return result;
  }

  function summary(findings) {
    const counts = Object.fromEntries(STATUSES.map((status) => [status.id, 0]));
    for (const finding of findings) counts[finding.status] += 1;
    return counts;
  }

  const api = { STORE_KEY, LAYERS, STATUSES, METRICS, normalizeFinding, impactOf, suggestTrades, metricValue, verification, welch, summary };
  root.TradingNoteFindings = api;
  if (typeof document === "undefined") return;

  // ---------------------------------------------------------------- store
  const load = () => {
    try { const value = JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); return Array.isArray(value) ? value.map(normalizeFinding) : []; } catch (_) { return []; }
  };
  const save = (list) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (_) { notify("儲存失敗：瀏覽器空間不足。"); } };
  let findings = load();
  window.addEventListener("storage", (event) => { if (event.key === STORE_KEY) { findings = load(); renderList(); } });

  // ---------------------------------------------------------------- helpers
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const html = (value) => (typeof esc === "function" ? esc(value) : String(value ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c])));
  const fmtR = (value, digits = 2) => (finiteNumber(value) ? `${value > 0 ? "+" : ""}${Number(value).toFixed(digits)}R` : "—");
  const lossR = (value) => (finiteNumber(value) && value > 0 ? `-${Number(value).toFixed(2)}R` : "—");
  const tradesAll = () => (typeof liveTrades !== "undefined" ? liveTrades : []);
  const keyOf = (trade) => (typeof identity === "function" ? identity(trade) : String(trade.id));
  const dateKey = (trade) => (typeof dateOf === "function" ? dateOf(trade) : String(trade.date || "").slice(0, 10));
  const causes = () => (typeof ATTR !== "undefined" ? ATTR : DEFAULT_CAUSES);
  const causeLabel = (finding) => causes().find(([field]) => field === finding.cause)?.[1] || finding.causeLabel || "—";
  const layerLabel = (id) => LAYERS.find((layer) => layer.id === id)?.label || "其他";
  const statusLabel = (id) => STATUSES.find((status) => status.id === id)?.label || id;
  const realize = (value) => (typeof maximumToRealized === "function" ? maximumToRealized(value) : value);
  const notify = (message) => (typeof toast === "function" ? toast(message) : console.log(message));

  // ---------------------------------------------------------------- list page
  function renderList() {
    const list = $("#findingList");
    if (!list) return;
    const counts = summary(findings);
    $("#findingCounts").innerHTML = STATUSES.map((status) => `<span class="gf-count" data-status="${status.id}"><b>${counts[status.id]}</b>${status.label}</span>`).join("");
    const order = ["confirmed", "fixing", "hypothesis", "resolved", "rejected"];
    const sorted = [...findings].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.updatedAt.localeCompare(a.updatedAt));
    const trades = tradesAll();
    list.innerHTML = sorted.length ? sorted.map((finding) => {
      const impact = impactOf(finding, trades, keyOf);
      const check = verification(finding, trades, { realize });
      const verdict = {
        "no-fix-date": "尚未設定修正日期",
        collecting: `驗證中：修正前 ${check.before?.n ?? 0} / 修正後 ${check.after?.n ?? 0} 筆`,
        improved: "修正後明顯改善",
        worse: "修正後反而變差",
        unclear: "差異還不明顯",
      }[check.state];
      return `<article class="gf-card" data-status="${finding.status}" data-id="${html(finding.id)}" tabindex="0">
        <div class="gf-card-head">
          <span class="gf-status" data-status="${finding.status}">${statusLabel(finding.status)}</span>
          <span class="gf-layer">${layerLabel(finding.layer)}${finding.cause || finding.causeLabel ? ` · ${html(causeLabel(finding))}` : ""}</span>
        </div>
        <h3>${html(finding.title || "（未命名差異）")}</h3>
        <p>${html(finding.observation || finding.rootCause || "尚未描述現象。").slice(0, 140)}</p>
        <dl>
          <div><dt>關聯交易</dt><dd>${impact.count} 筆</dd></div>
          <div><dt>估計損失</dt><dd class="neg">${lossR(impact.total)}</dd></div>
          <div><dt>修正日期</dt><dd>${finding.fixDate || "—"}</dd></div>
        </dl>
        <footer data-state="${check.state}">${verdict}</footer>
      </article>`;
    }).join("") : `<div class="gf-empty"><b>還沒有記錄任何差異</b><span>在「執行落差」頁按「記錄成差異」，或按右上角「＋ 新增差異」。</span></div>`;
  }

  // ---------------------------------------------------------------- editor
  let draft = null;
  let pickerFilter = { from: "", to: "", market: "all", onlySuggested: false };

  function open(prefill = {}) {
    const existing = prefill.id ? findings.find((item) => item.id === prefill.id) : null;
    draft = normalizeFinding(existing ? JSON.parse(JSON.stringify(existing)) : prefill);
    pickerFilter = { from: prefill.pickFrom || "", to: prefill.pickTo || "", market: "all", onlySuggested: false };
    renderEditor();
    const dialog = $("#findingDialog");
    if (!dialog.open) dialog.showModal();
    $("#findingTitle", dialog)?.focus({ preventScroll: true });
    $("#findingBody", dialog).scrollTop = 0;
  }

  function readForm() {
    const form = $("#findingForm");
    const data = new FormData(form);
    for (const field of ["title", "layer", "status", "discoveredAt", "observation", "evidence", "rootCause", "action", "fixDate", "breakpointId", "metric", "causeLabel"]) {
      if (data.has(field)) draft[field] = String(data.get(field) || "");
    }
    if (data.has("cause")) draft.cause = String(data.get("cause") || "");
    draft.impactPerTrade = finiteNumber(data.get("impactPerTrade")) ? Math.abs(Number(data.get("impactPerTrade"))) : null;
    draft = normalizeFinding(draft);
  }

  function renderEditor() {
    const dialog = $("#findingDialog");
    const trades = tradesAll();
    const impact = impactOf(draft, trades, keyOf);
    const check = verification(draft, trades, { realize });
    const option = (list, value) => list.map((item) => `<option value="${item.id}" ${item.id === value ? "selected" : ""}>${item.label}</option>`).join("");
    const causeOptions = `<option value="">（自訂或未分類）</option>${causes().map(([field, label]) => `<option value="${field}" ${field === draft.cause ? "selected" : ""}>${label}</option>`).join("")}`;
    const batches = typeof liveBatches !== "undefined" ? liveBatches : [];
    const linkedRows = impact.linked.sort((a, b) => dateKey(b).localeCompare(dateKey(a))).map((trade) => `<tr>
        <td>${dateKey(trade)} <span class="gf-dim">${html(String(trade.time || "").slice(0, 5))}</span></td><td>${html(trade.pair || "")}</td>
        <td class="num ${Number(trade.r) >= 0 ? "pos" : "neg"}">${fmtR(Number(trade.r))}</td>
        <td class="num neg">${draft.cause ? lossR(Number(trade[draft.cause])) : "—"}</td>
        <td><button type="button" class="gf-link" data-unlink="${html(keyOf(trade))}">移除</button></td></tr>`).join("");
    const verdictText = {
      "no-fix-date": "填入「修正生效日期」後，這裡會自動比較修正前後。",
      collecting: `修正前 ${check.before?.n ?? 0} 筆、修正後 ${check.after?.n ?? 0} 筆；每邊至少 ${check.minimum ?? 10} 筆才判斷。`,
      improved: `修正後明顯改善（p = ${check.test?.p.toFixed(3)}）。`,
      worse: `修正後反而變差（p = ${check.test?.p.toFixed(3)}），需要重新檢查原因。`,
      unclear: `目前差 ${fmtR(check.test?.diff)}，但 p = ${check.test?.p.toFixed(2)}，還不能說有效。`,
    }[check.state];
    dialog.querySelector("#findingBody").innerHTML = `
      <form id="findingForm" class="gf-form" autocomplete="off">
        <section class="gf-section">
          <h3>1 · 基本</h3>
          <div class="gf-grid">
            <label class="gf-wide">標題<input id="findingTitle" name="title" value="${html(draft.title)}" placeholder="例如：看 TradingView 進場，實盤價差與延遲" required /></label>
            <label>層級<select name="layer">${option(LAYERS, draft.layer)}</select></label>
            <label>原因類型<select name="cause">${causeOptions}</select></label>
            <label>自訂原因<input name="causeLabel" value="${html(draft.causeLabel)}" placeholder="原因類型選「自訂」時填" /></label>
            <label>狀態<select name="status">${option(STATUSES, draft.status)}</select></label>
            <label>發現日期<input type="date" name="discoveredAt" value="${draft.discoveredAt}" /></label>
          </div>
          <p class="gf-hint">${html(LAYERS.find((layer) => layer.id === draft.layer)?.hint || "")}</p>
        </section>

        <section class="gf-section">
          <h3>2 · 現象與證據</h3>
          <div class="gf-grid">
            <label class="gf-wide">觀察到的現象<textarea name="observation" rows="3" placeholder="哪裡不一樣？在什麼情況下出現？">${html(draft.observation)}</textarea></label>
            <label class="gf-wide">證據<textarea name="evidence" rows="3" placeholder="截圖連結、TradingView 與 MT4 報價對照、點數差距、Replay 紀錄…">${html(draft.evidence)}</textarea></label>
            <label>每筆估計損失（R）<input type="number" step="0.01" min="0" name="impactPerTrade" value="${draft.impactPerTrade ?? ""}" placeholder="沒有歸因資料時填" /></label>
          </div>
        </section>

        <section class="gf-section">
          <h3>3 · 關聯交易 <small>${impact.count} 筆 · 合計 <b class="neg">${lossR(impact.total)}</b>${impact.perTrade ? ` · 平均每筆 ${lossR(impact.perTrade)}` : ""}${impact.source === "estimate" ? "（用估計值）" : impact.source === "attribution" ? "（來自 R 落差歸因）" : ""}</small></h3>
          ${impact.missing ? `<p class="gf-hint">另有 ${impact.missing} 筆關聯交易不在目前帳戶範圍或已刪除。</p>` : ""}
          <div class="gf-table-wrap"><table class="gf-table"><thead><tr><th>時間</th><th>商品</th><th class="num">實盤 R</th><th class="num">此原因落差</th><th></th></tr></thead>
            <tbody>${linkedRows || '<tr><td colspan="5" class="gf-dim">尚未關聯交易。用下方挑選加入。</td></tr>'}</tbody></table></div>
          ${renderPicker(trades)}
        </section>

        <section class="gf-section">
          <h3>4 · 根本原因與對策</h3>
          <div class="gf-grid">
            <label class="gf-wide">根本原因<textarea name="rootCause" rows="3" placeholder="為什麼會發生？（問到第三個「為什麼」）">${html(draft.rootCause)}</textarea></label>
            <label class="gf-wide">對策<textarea name="action" rows="3" placeholder="具體要改什麼、怎麼確認有做到">${html(draft.action)}</textarea></label>
            <label>修正生效日期<input type="date" name="fixDate" value="${draft.fixDate}" /></label>
            <label>對應斷點<select name="breakpointId"><option value="">（未指定）</option>${batches.map((batch) => `<option value="${html(batch.id)}" ${batch.id === draft.breakpointId ? "selected" : ""}>${html(batch.name)}</option>`).join("")}</select></label>
          </div>
        </section>

        <section class="gf-section">
          <h3>5 · 驗證</h3>
          <div class="gf-grid">
            <label>用什麼衡量<select name="metric">${option(METRICS, draft.metric)}</select></label>
          </div>
          <div class="gf-verify" data-state="${check.state}">
            ${check.before ? `<div><span>修正前</span><b>${check.before.n} 筆</b><strong>${fmtR(check.before.mean)}</strong></div><div><span>修正後</span><b>${check.after.n} 筆</b><strong>${fmtR(check.after.mean)}</strong></div>` : ""}
            <p>${verdictText}</p>
          </div>
        </section>

        <section class="gf-section">
          <h3>6 · 研究日誌</h3>
          <ol class="gf-log">${draft.log.length ? [...draft.log].reverse().map((entry, index) => `<li><time>${entry.date}</time><p>${html(entry.text)}</p><button type="button" class="gf-link" data-log-remove="${draft.log.length - 1 - index}">刪除</button></li>`).join("") : '<li class="gf-dim">還沒有日誌。每次有新觀察、新數據就記一筆。</li>'}</ol>
          <div class="gf-log-add"><input type="date" id="findingLogDate" value="${today()}" /><input id="findingLogText" placeholder="新的觀察或進度…" /><button type="button" class="ghost-button" data-log-add>加入</button></div>
        </section>
      </form>`;
    dialog.querySelector("#findingHeading").textContent = findings.some((item) => item.id === draft.id) ? "編輯差異" : "新增差異";
    dialog.querySelector("[data-finding-delete]").hidden = !findings.some((item) => item.id === draft.id);
  }

  function renderPicker(trades) {
    const linked = new Set(draft.tradeIds);
    const suggested = new Set(suggestTrades(trades, draft.cause).map(keyOf));
    const markets = [...new Set(trades.map((trade) => String(trade.pair || "").toUpperCase()).filter(Boolean))].sort();
    const candidates = trades.filter((trade) => {
      const date = dateKey(trade);
      if (linked.has(keyOf(trade))) return false;
      if (pickerFilter.from && date < pickerFilter.from) return false;
      if (pickerFilter.to && date > pickerFilter.to) return false;
      if (pickerFilter.market !== "all" && String(trade.pair || "").toUpperCase() !== pickerFilter.market) return false;
      if (pickerFilter.onlySuggested && !suggested.has(keyOf(trade))) return false;
      return true;
    }).sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
    const shown = candidates.slice(0, 80);
    return `<details class="gf-picker" ${pickerFilter.open ? "open" : ""}>
      <summary>挑選交易加入${suggested.size ? `（有 ${suggested.size} 筆已歸因為此原因）` : ""}</summary>
      <div class="gf-picker-bar">
        <label>從<input type="date" data-pick="from" value="${pickerFilter.from}" /></label>
        <label>到<input type="date" data-pick="to" value="${pickerFilter.to}" /></label>
        <label>商品<select data-pick="market"><option value="all">全部</option>${markets.map((market) => `<option ${market === pickerFilter.market ? "selected" : ""}>${html(market)}</option>`).join("")}</select></label>
        <label class="gf-check"><input type="checkbox" data-pick="onlySuggested" ${pickerFilter.onlySuggested ? "checked" : ""} />只看已歸因</label>
        ${suggested.size ? '<button type="button" class="ghost-button" data-link-suggested>全部加入已歸因的</button>' : ""}
      </div>
      <div class="gf-table-wrap gf-picker-list"><table class="gf-table"><tbody>
        ${shown.map((trade) => `<tr><td><label class="gf-check"><input type="checkbox" data-link="${html(keyOf(trade))}" />${dateKey(trade)} <span class="gf-dim">${html(String(trade.time || "").slice(0, 5))}</span></label></td><td>${html(trade.pair || "")}</td><td class="num ${Number(trade.r) >= 0 ? "pos" : "neg"}">${fmtR(Number(trade.r))}</td><td>${suggested.has(keyOf(trade)) ? '<span class="gf-tag">已歸因</span>' : ""}</td></tr>`).join("") || '<tr><td class="gf-dim">沒有符合的交易。</td></tr>'}
        ${candidates.length > shown.length ? `<tr><td colspan="4" class="gf-dim">另有 ${candidates.length - shown.length} 筆，縮小日期範圍以顯示。</td></tr>` : ""}
      </tbody></table></div>
    </details>`;
  }

  function commit() {
    readForm();
    if (!draft.title) { notify("請先填標題。"); $("#findingTitle")?.focus(); return; }
    draft.updatedAt = new Date().toISOString();
    const index = findings.findIndex((item) => item.id === draft.id);
    if (index >= 0) findings[index] = draft;
    else findings.push(draft);
    save(findings);
    $("#findingDialog").close();
    renderList();
    notify("差異已儲存。");
  }

  function bind() {
    const dialog = $("#findingDialog");
    if (!dialog || dialog.dataset.bound) return;
    dialog.dataset.bound = "true";
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) return dialog.close();
      if (event.target.closest("[data-finding-close]")) return dialog.close();
      if (event.target.closest("[data-finding-save]")) return commit();
      if (event.target.closest("[data-finding-delete]")) {
        if (!window.confirm(`確定刪除「${draft.title || "這個差異"}」？`)) return;
        findings = findings.filter((item) => item.id !== draft.id);
        save(findings);
        dialog.close();
        renderList();
        return;
      }
      const unlink = event.target.closest("[data-unlink]");
      if (unlink) { readForm(); draft.tradeIds = draft.tradeIds.filter((id) => id !== unlink.dataset.unlink); return renderEditor(); }
      if (event.target.closest("[data-link-suggested]")) {
        readForm();
        draft.tradeIds = [...new Set([...draft.tradeIds, ...suggestTrades(tradesAll(), draft.cause).map(keyOf)])];
        pickerFilter.open = true;
        return renderEditor();
      }
      if (event.target.closest("[data-log-add]")) {
        const text = $("#findingLogText").value.trim();
        if (!text) return;
        readForm();
        draft.log.push({ date: $("#findingLogDate").value || today(), text });
        return renderEditor();
      }
      const remove = event.target.closest("[data-log-remove]");
      if (remove) { readForm(); draft.log.splice(Number(remove.dataset.logRemove), 1); return renderEditor(); }
    });
    dialog.addEventListener("change", (event) => {
      const target = event.target;
      if (target.matches("[data-link]")) {
        readForm();
        if (target.checked) draft.tradeIds.push(target.dataset.link);
        pickerFilter.open = true;
        return renderEditor();
      }
      if (target.matches("[data-pick]")) {
        readForm();
        const key = target.dataset.pick;
        pickerFilter[key] = target.type === "checkbox" ? target.checked : target.value;
        pickerFilter.open = true;
        return renderEditor();
      }
      // Fields that change derived numbers re-render; plain text fields do not (keeps the caret).
      if (["cause", "layer", "fixDate", "metric", "impactPerTrade"].includes(target.name)) { readForm(); renderEditor(); }
    });
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.id === "findingLogText") { event.preventDefault(); dialog.querySelector("[data-log-add]").click(); }
    });
    document.addEventListener("click", (event) => {
      const card = event.target.closest(".gf-card[data-id]");
      if (card) return open({ id: card.dataset.id });
      if (event.target.closest("[data-finding-new]")) return open({});
      const quick = event.target.closest("[data-finding-quick]");
      if (quick) return open(JSON.parse(quick.dataset.findingQuick));
    });
    document.addEventListener("keydown", (event) => {
      const card = event.target.closest?.(".gf-card[data-id]");
      if (card && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); open({ id: card.dataset.id }); }
    });
  }

  // Quick capture from other pages: a button whose data-finding-quick carries the prefill.
  function quickButton(prefill, label = "記錄成差異") {
    return `<button type="button" class="gf-quick" data-finding-quick="${html(JSON.stringify(prefill))}">＋ ${label}</button>`;
  }

  // Opened from another system: ?finding=new&date=…&time=…&pair=…&title=… (#findings).
  function openFromUrl() {
    const params = new URLSearchParams(location.search);
    if (params.get("finding") !== "new") return;
    const date = params.get("date") || "";
    const time = String(params.get("time") || "").slice(0, 5);
    const pair = String(params.get("pair") || "").toUpperCase();
    const match = tradesAll().filter((trade) => dateKey(trade) === date && String(trade.time || "").slice(0, 5) === time && String(trade.pair || "").toUpperCase() === pair);
    open({ title: params.get("title") || "", discoveredAt: today(), tradeIds: match.map(keyOf), pickFrom: date, pickTo: date });
    history.replaceState(null, "", `${location.pathname}#findings`);
  }

  Object.assign(api, { open, renderList, quickButton });
  const start = () => { bind(); renderList(); openFromUrl(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})(typeof window !== "undefined" ? window : globalThis);
