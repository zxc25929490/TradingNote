// Page tabs: several pages share one sidebar entry and switch with a tab bar at the top of the page.
// Mark each page <section data-tab-group="stats" data-tab-label="深度分析">; the first page of a group is
// its lead and keeps a visible sidebar item (named after the group), the others keep theirs `hidden`.
// Choosing a tab clicks that page's sidebar item, so every system keeps its own navigation code, URL hash
// and links untouched. Loaded in <head>; it watches the pages and redraws the bar when the page changes.
(function initPageTabs(root) {
  function groupsFrom(sections) {
    const groups = new Map();
    for (const section of sections) {
      if (!section.group) continue;
      if (!groups.has(section.group)) groups.set(section.group, []);
      groups.get(section.group).push({ id: section.id, label: section.label });
    }
    return groups;
  }

  const navItem = (doc, id) => doc.querySelector(`nav [data-view="${id}"], nav [data-page-link="${id}"]`);
  const escapeText = (value) => String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

  function sync(doc = document) {
    const sections = [...doc.querySelectorAll("[data-tab-group]")].map((el) => ({ el, id: el.id, group: el.dataset.tabGroup, label: el.dataset.tabLabel || el.id }));
    for (const item of doc.querySelectorAll("nav .tab-lead-active")) item.classList.remove("active", "tab-lead-active");
    const active = sections.find((section) => section.el.classList.contains("active"));
    for (const section of sections) {
      const bar = section.el.firstElementChild;
      if (section !== active && bar?.classList.contains("page-tabs")) bar.remove();
    }
    if (!active) return;
    const members = groupsFrom(sections).get(active.group);
    const lead = navItem(doc, members[0].id);
    if (lead && !lead.classList.contains("active")) lead.classList.add("active", "tab-lead-active");
    let bar = active.el.firstElementChild;
    if (!bar?.classList.contains("page-tabs")) {
      bar = doc.createElement("div");
      bar.className = "page-tabs";
      bar.setAttribute("role", "tablist");
      active.el.prepend(bar);
    }
    bar.innerHTML = members.map((member) => `<button type="button" role="tab" data-tab-target="${member.id}" aria-selected="${member.id === active.id}">${escapeText(member.label)}</button>`).join("");
  }

  function open(doc, id) {
    navItem(doc, id)?.click();
  }

  // Re-clicking the page already shown changes no page class (so the observer stays quiet) but the
  // system's nav code still strips `active` from the lead: sync again once that code has run.
  function resyncAfterClick(doc) {
    return Promise.resolve().then(() => sync(doc));
  }

  root.TradingNotePageTabs = { groupsFrom, sync, open, resyncAfterClick };
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;

  function start() {
    const pages = document.querySelectorAll("[data-tab-group]");
    if (!pages.length) return;
    const observer = new MutationObserver(() => sync(document));
    for (const page of document.querySelectorAll(".page")) observer.observe(page, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("click", (event) => {
      const tab = event.target.closest?.("[data-tab-target]");
      if (tab) open(document, tab.dataset.tabTarget);
      if (tab || event.target.closest?.("nav")) resyncAfterClick(document);
    });
    sync(document);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})(typeof window !== "undefined" ? window : globalThis);
