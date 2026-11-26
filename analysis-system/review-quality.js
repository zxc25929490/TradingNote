// Review quality on the 執行落差 page: how reviewed trades split across the four review classes, and how
// often each strategy version was executed correctly. Moved here from the review system's retired
// 執行落差 page; the classification is the same as review-system's effectiveReviewClass (a replay
// session marked "same" / "different" overrides the trade's own class).
(function initReviewQuality(root) {
  const CLASS_LABELS = {
    correct_execution: "符合策略且執行正確",
    execution_error: "符合策略但執行錯誤",
    rule_violation: "不符合策略卻進場",
    missed_trade: "符合策略但漏單",
  };
  const sessionKey = (trade) => `${trade.batchId || "live-default"}::${trade.date || ""}`;

  function reviewClassOf(trade, sessions = []) {
    const original = trade.reviewClass;
    if (!original || original === "missed_trade" || trade.recordType === "missed_opportunity") return original;
    const manualStatus = sessions.find((session) => session.key === sessionKey(trade))?.manualStatus;
    if (manualStatus === "same") return "correct_execution";
    if (manualStatus === "different") return "execution_error";
    return original;
  }

  function reviewQuality(trades, sessions = []) {
    const reviewed = trades.map((trade) => ({ trade, cls: reviewClassOf(trade, sessions) })).filter((row) => row.cls);
    const counts = Object.entries(CLASS_LABELS).map(([key, label]) => ({ key, label, count: reviewed.filter((row) => row.cls === key).length }));
    const ids = [...new Set(reviewed.map((row) => row.trade.strategyVersionId || "unassigned"))];
    const byStrategy = ids.map((id) => {
      const items = reviewed.filter((row) => (row.trade.strategyVersionId || "unassigned") === id);
      const correct = items.filter((row) => row.cls === "correct_execution").length;
      return { id, count: items.length, correctRate: items.length ? correct / items.length * 100 : 0 };
    });
    return { counts, byStrategy };
  }

  root.TradingNoteReviewQuality = { CLASS_LABELS, reviewClassOf, reviewQuality };
  if (typeof document === "undefined") return;

  const readSessions = () => {
    try { const value = JSON.parse(localStorage.getItem("tradingnote.replaySessions.v1") || "[]"); return Array.isArray(value) ? value : []; } catch (_) { return []; }
  };
  const escapeText = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

  // Called from app.js render() with the selected data ({ live, review, backtest }).
  root.renderReviewQuality = function renderReviewQuality(data) {
    const distribution = document.querySelector("#reviewClassDistribution");
    const quality = document.querySelector("#reviewStrategyQuality");
    if (!distribution || !quality) return;
    const sessions = readSessions();
    const { counts, byStrategy } = reviewQuality(data.live || [], sessions);
    const max = Math.max(...counts.map((row) => row.count), 1);
    distribution.innerHTML = counts.map((row) => `<div class="attribution-row"><span>${row.label}</span><i><b style="width:${row.count / max * 100}%"></b></i><strong>${row.count}</strong></div>`).join("");
    const label = (id) => (id === "unassigned" ? "未綁定策略" : typeof strategyLabel === "function" ? strategyLabel(id) : id);
    quality.innerHTML = byStrategy.length
      ? byStrategy.map((row) => `<div class="attribution-row"><span>${escapeText(label(row.id))}<small> · ${row.count} 筆已復盤</small></span><i><b style="width:${row.correctRate}%"></b></i><strong>${row.correctRate.toFixed(1)}%</strong></div>`).join("")
      : '<div class="empty-inline">尚無已完成的復盤。</div>';
  };
  root.readReplaySessions = readSessions;
})(typeof window !== "undefined" ? window : globalThis);
