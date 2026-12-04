// TradingNote unified app shell.
// One sidebar groups the pages of the four systems by what you are doing, not by which system they
// came from. Each system page runs in its own frame (kept alive once opened, so switching is instant)
// and shares the same localStorage, so data, theme and language stay in step everywhere.
(() => {
  const SYSTEMS = {
    live: "../live-system/index.html",
    research: "../research-system/index.html",
    review: "../review-system/index.html",
    analysis: "../analysis-system/index.html",
    challenge: "../challenge-system/index.html",
  };

  // section -> pages; each page = [id, 中文, English, system, view inside that system]
  const SECTIONS = [
    { id: "overview", zh: "總覽", en: "Overview", icon: "home", pages: [
      ["account", "帳戶總覽", "Account", "live", "account"],
      ["period", "週月績效", "Weekly & Monthly", "live", "period"],
      ["goals", "帳戶與目標", "Goals", "live", "objectives"],
      ["income", "收入目標", "Income", "live", "income-goals"],
    ] },
    { id: "trades", zh: "交易", en: "Trades", icon: "list", pages: [
      ["live", "實盤交易", "Live trades", "live", "trades"],
      ["backtest", "回測紀錄", "Backtests", "research", "journal"],
      ["research", "研究總覽", "Research", "research", "dashboard"],
    ] },
    { id: "review", zh: "復盤", en: "Review", icon: "check", pages: [
      ["desk", "復盤工作台", "Review desk", "review", "queue"],
      ["lessons", "復盤結論", "Lessons", "review", "lessons"],
      ["findings", "差異紀錄", "Gap log", "analysis", "findings"],
    ] },
    { id: "analysis", zh: "分析", en: "Analysis", icon: "chart", pages: [
      ["stats", "統計分析", "Statistics", "live", "analytics"],
      ["advanced", "進階統計", "Advanced", "live", "advanced-stats"],
      ["diagnosis", "三層診斷", "Diagnosis", "analysis", "diagnosis"],
      ["execution", "執行落差", "Execution gap", "analysis", "execution"],
      ["montecarlo", "Monte Carlo", "Monte Carlo", "analysis", "montecarlo"],
      ["deep", "回測深度分析", "Backtest deep dive", "research", "analytics"],
    ] },
    { id: "challenge", zh: "挑戰 Lab", en: "Challenge Lab", icon: "flag", pages: [
      ["lab", "挑戰模擬", "Simulator", "challenge", "lab"],
    ] },
    { id: "strategy", zh: "策略與規則", en: "Strategy & Rules", icon: "diamond", pages: [
      ["versions", "策略版本", "Versions", "research", "strategies"],
      ["edge", "策略與 Edge", "Edge", "analysis", "strategy"],
      ["rules", "規則與錯誤", "Rules", "research", "rules"],
      ["mistakes", "錯誤資料庫", "Mistakes", "research", "mistakes"],
      ["mentor", "導師分析", "Mentor", "research", "differences"],
      ["mindset", "心態與標籤", "Mindset", "live", "mindset"],
    ] },
    { id: "tools", zh: "工具", en: "Tools", icon: "wrench", pages: [
      ["calculator", "風控計算", "Risk calc", "live", "calculator"],
      ["checklist", "交易前檢查表", "Checklist", "live", "checklist"],
      ["tpsim", "TP 模擬", "TP simulator", "research", "tpsimulator"],
      ["tpstats", "TP 統計", "TP stats", "live", "tp-analysis"],
      ["breakpoints", "斷點", "Breakpoints", "live", "breakpoints"],
      ["compare", "斷點比較", "Compare", "live", "breakpoint-compare"],
    ] },
  ];

  const ICONS = {
    home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    check: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8 12.5 2.8 2.8L16.5 9"/>',
    chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="m7 15 4-5 3 3 5-6"/>',
    diamond: '<path d="M12 3 21 12l-9 9-9-9z"/><path d="M12 8v8M8 12h8"/>',
    flag: '<path d="M5 21V3.5"/><path d="M5 4h12.5l-2.5 4.5 2.5 4.5H5"/>',
    wrench: '<circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/><path d="M9.2 9.2 14.8 14.8M17 4v6M14 7h6M4 17h6"/>',
  };

  const $ = (s) => document.querySelector(s);
  const i18n = window.TradingNoteI18n;
  let lang = i18n?.get?.() || "zh";
  const frames = new Map(); // system -> iframe
  let state = { section: "overview", page: "account" };

  const label = (o) => (lang === "en" ? o.en : o.zh);
  const pageLabel = (p) => (lang === "en" ? p[2] : p[1]);
  const sectionOf = (id) => SECTIONS.find((s) => s.id === id) || SECTIONS[0];

  // ---- navigation rendering -------------------------------------------------------------------
  function renderNav() {
    const q = $("#search").value.trim().toLowerCase();
    $("#nav").innerHTML = SECTIONS.map((s) => {
      const pages = s.pages.filter((p) => !q || p[1].toLowerCase().includes(q) || p[2].toLowerCase().includes(q) || label(s).toLowerCase().includes(q));
      if (!pages.length) return "";
      const active = s.id === state.section;
      return `<a href="#/${s.id}/${(active ? state.page : pages[0][0])}" class="nav-item${active ? " active" : ""}" data-section="${s.id}">
        <svg viewBox="0 0 24 24">${ICONS[s.icon]}</svg><span>${label(s)}</span><em>${s.pages.length}</em></a>
        ${q ? pages.map((p) => `<a class="nav-sub" href="#/${s.id}/${p[0]}">${pageLabel(p)}</a>`).join("") : ""}`;
    }).join("") || `<p class="empty">${lang === "en" ? "No match" : "找不到"}</p>`;
    $("#tabbar").innerHTML = SECTIONS.map((s) => `<a href="#/${s.id}/${s.id === state.section ? state.page : s.pages[0][0]}" class="${s.id === state.section ? "active" : ""}">
      <svg viewBox="0 0 24 24">${ICONS[s.icon]}</svg><span>${label(s)}</span></a>`).join("");
  }

  function renderSegment() {
    const s = sectionOf(state.section);
    const seg = $("#subSeg");
    seg.innerHTML = `<span class="seg-thumb"></span>` + s.pages.map((p) =>
      `<button role="tab" data-page="${p[0]}" aria-selected="${p[0] === state.page}">${pageLabel(p)}</button>`).join("");
    seg.hidden = s.pages.length < 2;
    moveThumb(seg, seg.querySelector('[aria-selected="true"]'), false);
  }

  // The pill under the selected segment slides to its new place (spring-ish easing in CSS).
  function moveThumb(seg, button, animate = true) {
    const thumb = seg.querySelector(".seg-thumb");
    if (!thumb || !button) return;
    thumb.classList.toggle("no-anim", !animate);
    thumb.style.width = `${button.offsetWidth}px`;
    thumb.style.transform = `translateX(${button.offsetLeft}px)`;
    button.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: animate ? "smooth" : "auto" });
  }

  function renderTitles() {
    const s = sectionOf(state.section);
    const p = s.pages.find((x) => x[0] === state.page) || s.pages[0];
    $("#pageTitle").textContent = label(s);
    $("#titleSection").textContent = label(s);
    $("#titleItem").textContent = pageLabel(p);
    document.title = `${pageLabel(p)} · TradingNote`;
  }

  // ---- frames ---------------------------------------------------------------------------------
  function frameFor(system, view) {
    let frame = frames.get(system);
    if (frame) {
      frame.contentWindow?.postMessage({ type: "tradingnote:view", view }, location.origin);
      return frame;
    }
    frame = document.createElement("iframe");
    frame.className = "page-frame";
    frame.title = system;
    frame.src = `${SYSTEMS[system]}?embed=1&view=${encodeURIComponent(view)}`;
    frame.addEventListener("load", () => { frame.classList.add("loaded"); if (frame.classList.contains("current")) $("#loading").classList.remove("show"); });
    $("#stage").appendChild(frame);
    frames.set(system, frame);
    $("#loading").classList.add("show");
    return frame;
  }

  function show() {
    const s = sectionOf(state.section);
    const p = s.pages.find((x) => x[0] === state.page) || s.pages[0];
    state.page = p[0];
    const frame = frameFor(p[3], p[4]);
    const previous = $("#stage .page-frame.current");
    if (previous !== frame) {
      previous?.classList.remove("current");
      frame.classList.add("current");
      frame.classList.remove("enter"); void frame.offsetWidth; frame.classList.add("enter");
    }
    if (frame.classList.contains("loaded")) $("#loading").classList.remove("show");
    renderNav(); renderSegment(); renderTitles();
    try { localStorage.setItem("tradingnote.app.last", `${state.section}/${state.page}`); } catch (_) { /* ignore */ }
  }

  function route() {
    const [, section, page] = (location.hash.match(/^#\/([\w-]+)\/?([\w-]*)/) || []);
    let last = "";
    try { last = localStorage.getItem("tradingnote.app.last") || ""; } catch (_) { /* ignore */ }
    const [ls, lp] = last.split("/");
    state.section = SECTIONS.some((s) => s.id === section) ? section : (SECTIONS.some((s) => s.id === ls) ? ls : "overview");
    const pages = sectionOf(state.section).pages;
    state.page = pages.some((x) => x[0] === page) ? page : (state.section === ls && pages.some((x) => x[0] === lp) ? lp : pages[0][0]);
    show();
  }

  // ---- controls -------------------------------------------------------------------------------
  $("#subSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-page]");
    if (!b) return;
    moveThumb($("#subSeg"), b);
    location.hash = `#/${state.section}/${b.dataset.page}`;
  });
  $("#search").addEventListener("input", renderNav);
  $("#search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const first = $("#nav .nav-sub") || $("#nav .nav-item");
    if (first) location.hash = first.getAttribute("href");
  });
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("#search").focus(); $("#search").select(); }
    if ((e.metaKey || e.ctrlKey) && /^[1-7]$/.test(e.key)) { e.preventDefault(); location.hash = `#/${SECTIONS[+e.key - 1].id}`; }
  });

  function setLang(next, animate = true) {
    lang = next;
    const seg = $("#langSeg");
    seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === lang)));
    moveThumb(seg, seg.querySelector(`[data-lang="${lang}"]`), animate);
    $("#search").placeholder = lang === "en" ? "Search pages  ⌘K" : "搜尋頁面  ⌘K";
    $("#syncText").textContent = syncLabel();
    renderNav(); renderSegment(); renderTitles();
  }
  $("#langSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-lang]");
    if (!b || b.dataset.lang === lang) return;
    i18n?.set ? i18n.set(b.dataset.lang) : null;
    setLang(b.dataset.lang);
  });
  document.addEventListener("tradingnote:lang", (e) => { if (e.detail !== lang) setLang(e.detail); });
  window.addEventListener("storage", (e) => {
    if (e.key === "tradingnote.lang") setLang(e.newValue === "en" ? "en" : "zh");
    if (e.key === "tradingnote.theme") document.documentElement.dataset.theme = e.newValue === "light" ? "light" : "dark";
  });

  $("#themeBtn").addEventListener("click", (e) => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    const swap = () => {
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("tradingnote.theme", next); } catch (_) { /* ignore */ }
    };
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
    const x = e.clientX, y = e.clientY;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(swap).ready.then(() => document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 500, easing: "cubic-bezier(.2,.8,.2,1)", pseudoElement: "::view-transition-new(root)" }));
  });

  function syncLabel() {
    const online = document.documentElement.classList.contains("synced");
    if (lang === "en") return online ? "Cloud sync on" : "Local data";
    return online ? "雲端同步中" : "本機資料";
  }
  fetch("/api/sync?since=0", { method: "GET" }).then((r) => {
    if (r.ok) { document.documentElement.classList.add("synced"); $("#syncText").textContent = syncLabel(); }
  }).catch(() => {});

  // Desktop build (Tauri) draws the real window buttons; the browser gets decorative ones.
  if (window.__TAURI_INTERNALS__ || window.__TAURI__) {
    document.documentElement.classList.add("is-tauri", /Mac/i.test(navigator.platform) ? "is-mac" : "is-win");
  }
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) document.documentElement.classList.add("is-standalone");

  // Offline cache for the installed (PWA) app. The worker sits at the site root in the deployed build
  // so it also covers the system pages; locally it falls back to the app folder.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !location.hostname.match(/^(localhost|127\.)/)) {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  window.addEventListener("hashchange", route);
  window.addEventListener("resize", () => { moveThumb($("#subSeg"), $('#subSeg [aria-selected="true"]'), false); moveThumb($("#langSeg"), $(`#langSeg [data-lang="${lang}"]`), false); });
  setLang(lang, false);
  route();
  requestAnimationFrame(() => document.documentElement.classList.add("ready"));
})();
