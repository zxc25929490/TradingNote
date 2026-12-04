// Chinese / English switch shared by the app shell and every system page.
// - The language lives in localStorage "tradingnote.lang" ("zh" or "en"); a storage event keeps every
//   open page (and every frame inside the app shell) in step.
// - Pages are written in Chinese. In English mode each text node, placeholder, title and aria-label whose
//   Chinese runs are in DICT is shown translated; the original text is kept and restored for "zh".
// - Text the dictionary does not know stays Chinese, so missing entries never break a page.
(function (root) {
  const KEY = "tradingnote.lang";
  const DICT = {
    // systems and navigation
    "實盤中樞": "Live Hub", "歷史回測": "Backtest", "實盤復盤": "Live Review", "差異分析": "Gap Analysis",
    "切換研究系統": "Switch system", "主要導覽": "Main navigation", "每天": "Daily", "進階": "Advanced",
    "回測": "Backtest", "復盤": "Review", "分析": "Analysis", "帳戶總覽": "Account Overview", "交易紀錄": "Trade Log",
    "週月績效": "Weekly & Monthly", "統計分析": "Statistics", "帳戶與目標": "Account & Goals", "下單工具": "Order Tools",
    "研究總覽": "Research Overview", "回測紀錄": "Backtest Log", "規則與錯誤": "Rules & Mistakes", "錯誤資料庫": "Mistake Library",
    "策略版本": "Strategy Versions", "TP 模擬": "TP Simulator", "導師分析": "Mentor Analysis", "深度分析": "Deep Analysis",
    "決策差異": "Decision Gaps", "復盤工作台": "Review Desk", "實盤復盤工作台": "Live Review Desk", "復盤結論": "Review Lessons", "三層診斷": "3-Layer Diagnosis",
    "執行落差": "Execution Gap", "差異紀錄": "Gap Log", "策略與 Edge": "Strategy & Edge", "進階統計": "Advanced Stats",
    "心態與標籤": "Mindset & Tags", "斷點比較": "Breakpoint Compare", "斷點管理": "Breakpoints", "斷點管理頁": "Breakpoints page",
    "收入目標": "Income Goals", "風控計算": "Risk Calculator", "交易前檢查表": "Pre-trade Checklist", "交易日曆": "Trade Calendar",
    "切換明暗模式": "Toggle light / dark", "今天從這裡開始": "Start here today", "交易績效儀表板": "Performance Dashboard",
    // common words
    "商品": "Symbol", "取消": "Cancel", "日期": "Date", "損益": "P&L", "結果": "Result", "勝率": "Win rate", "狀態": "Status",
    "全部商品": "All symbols", "筆數": "Trades", "尚無資料": "No data yet", "平均 R": "Avg R", "總 R": "Total R", "關閉": "Close",
    "手數": "Lots", "時間": "Time", "標籤": "Tags", "漏單": "Missed", "重新模擬": "Re-run", "未綁定策略": "No strategy",
    "未記錄": "Not recorded", "實盤 R": "Live R", "TP 統計": "TP stats", "斷點": "Breakpoint", "新增斷點": "New breakpoint",
    "繼承目前斷點": "Copy current breakpoint", "刪除目前斷點": "Delete current breakpoint", "年度": "Year", "獲利": "Profit",
    "虧損": "Loss", "期間": "Period", "最大回撤": "Max drawdown", "期望值": "Expectancy", "帳戶設定": "Account settings",
    "帳戶名稱": "Account name", "初始資金": "Starting balance", "累積淨利": "Net profit", "比較基準": "Baseline", "進場": "Entry",
    "策略版本庫": "Strategy library", "新增策略版本": "New strategy version", "判讀": "Reading", "評級": "Grade", "情緒": "Emotion",
    "開始日期": "Start date", "結束日期": "End date", "星期": "Weekday", "目的斷點": "Target breakpoint", "起始資金": "Starting capital",
    "每筆風險 %": "Risk per trade %", "紀錄類型": "Record type", "待復盤": "To review", "提早出場": "Early exit",
    "額外亂做": "Impulse trade", "太晚進場": "Late entry", "滑價／成本": "Slippage / cost", "市場狀態差異": "Market regime gap",
    "尚未加入圖片": "No image yet", "策略名稱": "Strategy name", "版本": "Version", "每筆風險 R": "Risk per trade R",
    "生效日": "Effective", "停止日": "Retired", "適用市場／時段": "Markets / sessions", "進場條件": "Entry rules",
    "SL／TP 與出場規則": "SL / TP & exit rules", "禁止交易條件": "No-trade conditions", "備註": "Notes", "儲存版本": "Save version",
    "市場": "Market", "我的決策": "My decision", "回測筆數": "Backtest trades", "回測 R": "Backtest R", "實盤筆數": "Live trades",
    "實盤斷點": "Live breakpoint", "四類復盤分布": "Review categories", "策略版本執行品質": "Execution by strategy version",
    "目前帳戶": "Current account", "＋帳戶": "+ Account", "目前實盤斷點": "Current breakpoint", "資料管理": "Data",
    "資料與備份": "Data & backup", "匯出目前篩選": "Export filtered", "完整備份": "Full backup", "智慧匯入備份": "Smart import",
    "強制覆蓋": "Overwrite", "＋新增交易": "+ New trade", "新增交易": "New trade", "全部結果": "All results", "損益兩平": "Breakeven",
    "所有交易": "All trades", "本週": "This week", "本月": "This month", "顯示全部交易": "Show all trades", "重設篩選": "Reset filters",
    "總損益": "Total P&L", "總 R 倍數": "Total R", "獲利因子": "Profit factor", "平均獲利": "Avg win", "平均虧損": "Avg loss",
    "最佳商品": "Best symbol", "最弱商品": "Weakest symbol", "權益曲線": "Equity curve", "設定中": "Setting up",
    "帳戶資料": "Account", "基本資料": "Basics", "帳戶類型": "Account type", "挑戰階段": "Challenge", "驗證階段": "Verification",
    "帳戶幣別": "Currency", "幣別": "Currency", "挑戰規則": "Challenge rules", "獲利目標 %": "Profit target %",
    "每日最大虧損 %": "Max daily loss %", "總最大虧損 %": "Max total loss %", "最低交易日": "Min trading days",
    "最大虧損模式": "Max loss mode", "固定基準": "Fixed baseline", "日結餘額追蹤": "Trailing daily balance",
    "儲存帳戶設定": "Save account", "今日風險空間": "Risk room today", "依最新交易日計算": "Based on latest trading day",
    "每日摘要": "Daily summary", "交易數": "Trades", "日內回撤": "Intraday drawdown", "ROI 走勢": "ROI trend",
    "關鍵指標": "Key metrics", "運氣 vs 實力": "Luck vs skill", "多空方向": "Long vs short", "交易時段": "Sessions",
    "星期績效": "By weekday", "商品分布": "By symbol", "風險調整": "Risk-adjusted", "序列與衰退": "Streaks & decay",
    "出場品質": "Exit quality", "持倉時間": "Holding time", "成本": "Costs", "風險暴露": "Exposure", "交叉表": "Cross table",
    "策略與分批": "Strategy & partials", "紀律分數": "Discipline score", "錯誤與學習分析": "Mistakes & learning",
    "本週績效": "This week", "本月績效": "This month", "每月績效": "Monthly", "每週自動報告": "Weekly report",
    "管理資料": "Manage data", "合併匯入": "Merge import", "移動交易": "Move trades", "取代來源": "Replace source",
    "沒有符合條件的交易": "No matching trades", "止損": "Stop loss", "出場": "Exit", "策略／標籤": "Strategy / tags",
    "尚未建立策略版本": "No strategy versions yet", "目前樣本": "Current sample", "全部 Setup": "All setups",
    "全部 Session": "All sessions", "重新分析": "Re-analyse", "最多曾賺": "Max favourable", "最多曾虧": "Max adverse",
    "計算方式": "Method", "等待資料": "Waiting for data", "測試 TP": "Test TP", "曾到達比例": "Hit rate",
    "最近樣本平均": "Recent average", "獲利／虧損比": "Win / loss ratio", "最大回落": "Max pullback", "失控指標": "Tilt signals",
    "觸發的警訊": "Triggered warnings", "警訊": "Warnings", "快速標記": "Quick tag", "只看未評級": "Ungraded only",
    "依評級": "By grade", "依情緒": "By emotion", "依標籤": "By tag", "所有斷點": "All breakpoints", "時間軸": "Timeline",
    "區段調整": "Adjust range", "來源斷點": "Source breakpoint", "全部": "All", "持平": "Flat",
    "清除條件": "Clear filters", "刪除選取": "Delete selected", "複製過去": "Copy over", "移動過去": "Move over",
    "累積 R 曲線": "Cumulative R", "指標對照": "Metric comparison", "風控手數計算": "Position size calculator",
    "100 筆交易報酬模擬": "100-trade simulation", "帶入日誌數據": "Use journal data", "平均盈虧比": "Avg R:R",
    "勝率 %": "Win rate %", "模擬筆數": "Simulated trades", "帳戶報酬率": "Account return", "實際交易": "Real trade",
    "損益（選填）": "P&L (optional)", "R 倍數": "R multiple", "入場價格 Entry": "Entry price", "止損價格 SL": "Stop price (SL)",
    "實際出場價格": "Exit price", "止損點數": "Stop (pips)", "導師有沒有做": "Did the mentor trade", "導師績效 R": "Mentor R",
    "導師": "Mentor", "導師決策（選填）": "Mentor decision (optional)", "導師 TP（選填）": "Mentor TP (optional)",
    "自評": "Self grade", "未評級": "Ungraded", "A 完全照計畫": "A — to plan", "B 小偏差": "B — minor slip",
    "C 違反計畫": "C — broke plan", "進場時情緒": "Emotion at entry", "冷靜": "Calm", "有把握": "Confident", "猶豫": "Hesitant",
    "急躁／怕錯過": "Rushed / FOMO", "想扳回": "Revenge", "疲勞／分心": "Tired / distracted", "無聊想做單": "Bored",
    "加入圖片": "Add image", "移除圖片": "Remove image", "清除本機資料": "Clear local data", "儲存交易": "Save trade",
    "新增實盤斷點": "New live breakpoint", "斷點名稱": "Breakpoint name", "建立方式": "Create from",
    "從歷史資料複製": "Copy history", "建立空白斷點": "Empty breakpoint", "建立斷點": "Create breakpoint",
    "記事本內容": "Notepad text", "等待貼上": "Waiting for paste", "智慧合併": "Smart merge",
    "移動交易到其他斷點": "Move trades to another breakpoint", "全選目前交易": "Select all", "尚未選擇交易": "No trades selected",
    "移動所選交易": "Move selected", "新增帳戶": "New account", "建立帳戶": "Create account", "選擇帳戶": "Choose account",
    "選擇實盤斷點": "Choose breakpoint", "管理斷點": "Manage breakpoints", "資料與備份管理": "Data & backup",
    "篩選條件": "Filters", "期間績效比較": "Period comparison", "累積 R 權益曲線": "Cumulative R equity",
    "進階統計類別": "Advanced stats", "搜尋交易": "Search trades", "交易檢查": "Trade checks", "名詞白話說明": "Glossary",
    "全選": "Select all", "選擇要比較的斷點": "Pick breakpoints to compare", "實盤": "Live", "研究": "Research",
    "符合策略但漏單": "In plan, missed", "符合策略且執行正確": "In plan, done right", "符合策略但執行錯誤": "In plan, done wrong",
    "不符合策略卻進場": "Off plan, still entered", "復盤分類": "Review category", "實盤與各系統比較": "Live vs systems",
    "交易商品分布與勝率。": "Symbols traded and their win rate.", "找出績效最好的進場時段。": "Find your best entry sessions.",
    "哪種狀態下進場最容易虧。": "Which state loses most.", "同一筆可能觸發多個警訊。": "One trade can trigger several warnings.",
    "一": "Mon", "二": "Tue", "三": "Wed", "四": "Thu", "五": "Fri", "六": "Sat", "日": "Sun",
    "儲存": "Save", "刪除": "Delete", "編輯": "Edit", "新增": "Add", "匯入": "Import", "匯出": "Export", "搜尋": "Search",
    "設定": "Settings", "總覽": "Overview", "交易": "Trades", "工具": "Tools", "策略與規則": "Strategy & Rules",
    "多": "Long", "空": "Short", "勝": "Win", "敗": "Loss", "淨損益": "Net P&L", "帳戶餘額": "Balance", "週": "Week", "月": "Month",
  };
  // Phrases replaced inside longer text: longest first so "總 R 倍數" wins over "總 R". Short words only
  // count as whole labels, and a key ending in a Latin letter must end a word ("實盤 R" ≠ "實盤 Review").
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const PHRASES = Object.keys(DICT).filter((k) => k.length >= 3).sort((a, b) => b.length - a.length)
    .map((k) => [k, new RegExp((/^[A-Za-z0-9]/.test(k) ? "(?<![A-Za-z0-9])" : "") + escape(k) + (/[A-Za-z0-9]$/.test(k) ? "(?![A-Za-z0-9])" : ""), "g")]);

  // Pure: translate one string. Exact match first, then every known phrase inside it.
  function translate(text) {
    if (!text || !/[㐀-鿿]/.test(text)) return text;
    const trimmed = text.trim();
    if (DICT[trimmed]) return text.replace(trimmed, DICT[trimmed]);
    let out = text;
    for (const [key, pattern] of PHRASES) {
      if (out.includes(key)) out = out.replace(pattern, ` ${DICT[key]} `);
    }
    return out === text ? text : out.replace(/\s{2,}/g, " ").replace(/\s+([,.:;!?，。：）)])/g, "$1").replace(/([（(])\s+/g, "$1");
  }

  function current(storage) {
    try { return storage?.getItem(KEY) === "en" ? "en" : "zh"; } catch (_) { return "zh"; }
  }

  root.TradingNoteI18n = { KEY, DICT, translate, current };
  if (typeof document === "undefined") return;

  const originals = new WeakMap(); // node -> original text (text nodes) or {attr: value} (elements)
  const ATTRS = ["placeholder", "title", "aria-label"];
  let lang = current(localStorage);
  let applying = false;

  function applyNode(node) {
    if (node.nodeType === 3) {
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|TEXTAREA)$/.test(parent.tagName) || parent.isContentEditable) return;
      if (!originals.has(node)) { if (lang === "zh") return; originals.set(node, node.nodeValue); }
      const next = lang === "en" ? translate(originals.get(node)) : originals.get(node);
      if (node.nodeValue !== next) node.nodeValue = next;
      return;
    }
    if (node.nodeType !== 1) return;
    let saved = originals.get(node);
    for (const attr of ATTRS) {
      if (!node.hasAttribute(attr) && !saved?.[attr]) continue;
      if (!saved) { if (lang === "zh") break; saved = {}; originals.set(node, saved); }
      if (!(attr in saved)) saved[attr] = node.getAttribute(attr);
      const next = lang === "en" ? translate(saved[attr]) : saved[attr];
      if (next != null && node.getAttribute(attr) !== next) node.setAttribute(attr, next);
    }
  }
  function applyTree(rootNode) {
    applyNode(rootNode);
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) applyNode(walker.currentNode);
  }
  function apply() {
    applying = true;
    document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";
    document.documentElement.dataset.lang = lang;
    if (document.body) applyTree(document.body);
    applying = false;
  }

  // Re-rendered parts of a page arrive in Chinese; translate them as they appear.
  const observer = new MutationObserver((records) => {
    if (applying || lang === "zh") return;
    applying = true;
    for (const record of records) {
      if (record.type === "characterData") { originals.delete(record.target); applyNode(record.target); }
      else if (record.type === "attributes") {
        const saved = originals.get(record.target);
        if (saved) delete saved[record.attributeName];
        applyNode(record.target);
      } else record.addedNodes.forEach(applyTree);
    }
    applying = false;
  });

  function set(next) {
    lang = next === "en" ? "en" : "zh";
    try { localStorage.setItem(KEY, lang); } catch (_) { /* storage unavailable */ }
    apply();
    document.dispatchEvent(new CustomEvent("tradingnote:lang", { detail: lang }));
  }
  root.TradingNoteI18n.set = set;
  root.TradingNoteI18n.get = () => lang;

  window.addEventListener("storage", (event) => { if (event.key === KEY) { lang = current(localStorage); apply(); } });
  const start = () => {
    apply();
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})(typeof window !== "undefined" ? window : globalThis);
