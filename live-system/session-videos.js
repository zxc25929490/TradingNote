// Session recordings: link each trading day to its OBS recordings.
// - Computer: pick the OBS output folder once; files whose name starts with the date
//   (OBS default "2026-12-02 21-03-15.mkv") are shown on every trade of that day and play inline.
//   The folder handle lives in IndexedDB, so it stays on this computer.
// - Phone: per-day links (YouTube unlisted, Google Drive, ...) stored in
//   tradingnote.sessionVideos.v1, which cloud sync carries to other devices.
(function (root) {
  const STORE_KEY = "tradingnote.sessionVideos.v1";
  const VIDEO_EXT = /\.(mkv|mp4|mov|flv|webm|ts|m4v)$/i;
  const DB_NAME = "tradingnote-session-videos";
  const DB_STORE = "handles";
  const HANDLE_KEY = "obsFolder";

  function recordingDate(name) {
    const match = /^(\d{4})[-_.](\d{2})[-_.](\d{2})(?=[\s_T-]|$)/.exec(String(name || ""));
    return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
  }

  function isVideoFile(name) {
    return VIDEO_EXT.test(String(name || ""));
  }

  function recordingTime(name) {
    const match = /^\d{4}[-_.]\d{2}[-_.]\d{2}[\s_T-](\d{2})[-_.:](\d{2})/.exec(String(name || ""));
    return match ? `${match[1]}:${match[2]}` : "";
  }

  // Only http(s) links are kept, so a pasted value can never become a javascript: URL.
  function normalizeLink(value) {
    const text = String(value || "").trim();
    if (!text) return null;
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
      return null;
    }
  }

  function linkLabel(url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, "");
      if (/youtube\.com|youtu\.be/.test(host)) return "YouTube";
      if (/drive\.google\.com/.test(host)) return "Google Drive";
      return host;
    } catch {
      return "連結";
    }
  }

  function readStore(storage) {
    try {
      const value = JSON.parse(storage.getItem(STORE_KEY) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }

  function linksFor(store, date) {
    return Array.isArray(store[date]) ? store[date].filter((item) => item && normalizeLink(item.url)) : [];
  }

  function addLink(store, date, value, now = new Date().toISOString()) {
    const url = normalizeLink(value);
    if (!url || !date) return { store, added: false };
    const list = linksFor(store, date);
    if (list.some((item) => item.url === url)) return { store, added: false };
    return { store: { ...store, [date]: [...list, { url, addedAt: now }] }, added: true };
  }

  function removeLink(store, date, url) {
    const list = linksFor(store, date).filter((item) => item.url !== url);
    const next = { ...store };
    if (list.length) next[date] = list;
    else delete next[date];
    return next;
  }

  function recordingsFor(names, date) {
    return names
      .filter((name) => isVideoFile(name) && recordingDate(name) === date)
      .sort((a, b) => a.localeCompare(b));
  }

  // ---- browser-only parts below ----
  if (!root.document) {
    root.TradingNoteSessionVideos = { STORE_KEY, recordingDate, recordingTime, isVideoFile, normalizeLink, linkLabel, linksFor, addLink, removeLink, recordingsFor };
    return;
  }

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const folderSupported = typeof root.showDirectoryPicker === "function" && typeof root.indexedDB !== "undefined";
  let folderHandle = null;
  let handleLoaded = false;
  let listCache = null; // { at, names }
  let activeUrl = null;

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = root.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function dbRequest(mode, action) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const request = action(db.transaction(DB_STORE, mode).objectStore(DB_STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }

  async function loadHandle() {
    if (handleLoaded || !folderSupported) return folderHandle;
    try {
      // If IndexedDB stalls, fall back to "no folder yet" instead of leaving the section blank.
      const stored = await Promise.race([
        dbRequest("readonly", (store) => store.get(HANDLE_KEY)),
        new Promise((resolve) => setTimeout(() => resolve(undefined), 3000)),
      ]);
      if (stored !== undefined) handleLoaded = true;
      if (!folderHandle) folderHandle = stored || null;
    } catch {
      handleLoaded = true;
    }
    return folderHandle;
  }

  async function permission(request = false) {
    if (!folderHandle) return "none";
    const options = { mode: "read" };
    try {
      let state = await folderHandle.queryPermission(options);
      if (state !== "granted" && request) state = await folderHandle.requestPermission(options);
      return state;
    } catch {
      return "denied";
    }
  }

  async function listNames() {
    if (listCache && Date.now() - listCache.at < 30000) return listCache.names;
    const names = [];
    for await (const [name, entry] of folderHandle.entries()) {
      if (entry.kind === "file" && isVideoFile(name)) names.push(name);
    }
    listCache = { at: Date.now(), names };
    return names;
  }

  function stopPlayback(section) {
    section?.querySelector(".session-video-player")?.remove();
    if (activeUrl) URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }

  function linksHtml(date) {
    const links = linksFor(readStore(root.localStorage), date);
    return `
      <ul class="session-video-links">
        ${links.map((item) => `
          <li>
            <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">▶ ${esc(linkLabel(item.url))}</a>
            <button type="button" class="session-video-remove" data-video-remove="${esc(item.url)}" aria-label="移除這個連結">×</button>
          </li>`).join("")}
      </ul>
      <form class="session-video-add" data-video-add>
        <input type="text" inputmode="url" autocomplete="off" name="url" placeholder="貼上 YouTube / Google Drive 連結（手機也能看）" aria-label="當日錄影連結" />
        <button type="submit" class="ghost-button">加入</button>
      </form>`;
  }

  const PICK_HINT = `<p class="session-video-hint">在電腦上可以直接播放 OBS 錄影：<button type="button" class="ghost-button" data-video-pick>選擇 OBS 錄影資料夾</button></p>`;

  async function folderHtml(date) {
    if (!folderSupported) return "";
    await loadHandle();
    if (!folderHandle) return PICK_HINT;
    const state = await permission(false);
    if (state !== "granted") {
      return `<p class="session-video-hint">需要重新允許讀取「${esc(folderHandle.name)}」：<button type="button" class="ghost-button" data-video-grant>允許讀取</button></p>`;
    }
    let names = [];
    try {
      names = recordingsFor(await listNames(), date);
    } catch {
      return `<p class="session-video-hint">讀不到「${esc(folderHandle.name)}」資料夾。<button type="button" class="ghost-button" data-video-pick>重新選擇</button></p>`;
    }
    const files = names.length
      ? `<ul class="session-video-files">${names.map((name) => `
          <li><button type="button" class="session-video-file" data-video-play="${esc(name)}">▶ ${esc(recordingTime(name) || name)}<small>${esc(name)}</small></button></li>`).join("")}</ul>`
      : `<p class="session-video-hint">「${esc(folderHandle.name)}」裡沒有 ${esc(date)} 的錄影。</p>`;
    return `${files}<p class="session-video-folder">資料夾：${esc(folderHandle.name)} · <button type="button" class="link-button" data-video-pick>更換</button></p>`;
  }

  function section(date) {
    if (!date) return "";
    return `
      <section class="trade-detail-videos" data-video-date="${esc(date)}">
        <h3>當日錄影 <small>${esc(date)}</small></h3>
        <div class="session-video-local">${folderSupported && !folderHandle ? PICK_HINT : ""}</div>
        <div class="session-video-remote">${linksHtml(date)}</div>
      </section>`;
  }

  async function hydrate(container) {
    const target = container?.querySelector(".trade-detail-videos");
    stopPlayback(target);
    if (!target) return;
    const date = target.dataset.videoDate;
    const html = await folderHtml(date);
    if (target.isConnected && target.dataset.videoDate === date) target.querySelector(".session-video-local").innerHTML = html;
  }

  async function play(target, name) {
    stopPlayback(target);
    let file;
    try {
      file = await (await folderHandle.getFileHandle(name)).getFile();
    } catch {
      listCache = null;
      hydrate(target.parentElement);
      return;
    }
    activeUrl = URL.createObjectURL(file);
    const player = document.createElement("div");
    player.className = "session-video-player";
    player.innerHTML = `<video controls preload="metadata" src="${activeUrl}"></video><p class="session-video-error" hidden>瀏覽器播不了這個格式。請在 OBS「設定 → 輸出 → 錄影格式」改成 MP4（或 Hybrid MP4），舊檔可用 OBS「檔案 → 重新封裝錄影」轉成 MP4。</p>`;
    const video = player.querySelector("video");
    video.addEventListener("error", () => { video.hidden = true; player.querySelector(".session-video-error").hidden = false; });
    target.querySelector(".session-video-local").after(player);
    video.play().catch(() => {});
  }

  document.addEventListener("click", async (event) => {
    const target = event.target.closest(".trade-detail-videos");
    if (!target) return;
    const pick = event.target.closest("[data-video-pick]");
    const grant = event.target.closest("[data-video-grant]");
    const playButton = event.target.closest("[data-video-play]");
    const remove = event.target.closest("[data-video-remove]");
    if (pick) {
      try {
        const handle = await root.showDirectoryPicker({ id: "tradingnote-obs", mode: "read" });
        folderHandle = handle;
        handleLoaded = true;
        listCache = null;
        await dbRequest("readwrite", (store) => store.put(handle, HANDLE_KEY));
      } catch {
        return; // cancelled
      }
      hydrate(target.parentElement);
    } else if (grant) {
      await permission(true);
      hydrate(target.parentElement);
    } else if (playButton) {
      play(target, playButton.dataset.videoPlay);
    } else if (remove) {
      const date = target.dataset.videoDate;
      root.localStorage.setItem(STORE_KEY, JSON.stringify(removeLink(readStore(root.localStorage), date, remove.dataset.videoRemove)));
      target.querySelector(".session-video-remote").innerHTML = linksHtml(date);
    }
  });

  document.addEventListener("submit", (event) => {
    const form = event.target.closest("[data-video-add]");
    if (!form) return;
    event.preventDefault();
    const target = form.closest(".trade-detail-videos");
    const date = target.dataset.videoDate;
    const input = form.elements.url;
    const result = addLink(readStore(root.localStorage), date, input.value);
    if (!result.added) {
      input.setCustomValidity(normalizeLink(input.value) ? "這個連結已經加過了" : "請貼上 http(s) 開頭的影片連結");
      input.reportValidity();
      input.addEventListener("input", () => input.setCustomValidity(""), { once: true });
      return;
    }
    root.localStorage.setItem(STORE_KEY, JSON.stringify(result.store));
    target.querySelector(".session-video-remote").innerHTML = linksHtml(date);
  });

  // Stop the video and free the file when the trade window closes.
  document.addEventListener("close", (event) => {
    if (event.target instanceof HTMLDialogElement) stopPlayback(event.target.querySelector(".trade-detail-videos"));
  }, true);

  root.TradingNoteSessionVideos = { STORE_KEY, recordingDate, recordingTime, isVideoFile, normalizeLink, linkLabel, linksFor, addLink, removeLink, recordingsFor, section, hydrate };
})(typeof window !== "undefined" ? window : globalThis);
