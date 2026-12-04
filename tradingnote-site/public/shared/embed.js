// Lets a system page live inside the unified app shell (app/index.html).
// Inside the shell's frame the page drops its own sidebar and mobile top bar, and the shell picks the
// page to show: `?view=` on load, then postMessage({ type: "tradingnote:view", view }) afterwards.
// Opened on its own, the page is unchanged.
(function () {
  const params = new URLSearchParams(location.search);
  const framed = window.self !== window.top || params.get("embed") === "1";
  if (!framed) return;
  document.documentElement.classList.add("tn-embed");

  const style = document.createElement("style");
  style.textContent = `
    html.tn-embed body, html.tn-embed body.sidebar-mobile { padding-top: 0 !important; }
    html.tn-embed body .sidebar, html.tn-embed body.sidebar-mobile .sidebar,
    html.tn-embed .sidebar-menu-toggle, html.tn-embed .sidebar-backdrop,
    html.tn-embed .system-transition-track, html.tn-embed .system-transition-guard,
    html.tn-embed .system-transition-label { display: none !important; }
    html.tn-embed main, html.tn-embed main.shell { margin-left: 0 !important; }
    html.tn-embed ::-webkit-scrollbar { width: 10px; height: 10px; }
    html.tn-embed ::-webkit-scrollbar-thumb { background: color-mix(in srgb, currentColor 22%, transparent); border-radius: 10px; border: 3px solid transparent; background-clip: content-box; }
  `;
  document.head.appendChild(style);

  // Live hub routes by hash (#trades); the other systems by a sidebar button (data-view="journal").
  function show(view) {
    if (!view) return;
    const button = document.querySelector(`.sidebar [data-view="${CSS.escape(view)}"]`);
    if (button) { button.click(); return; }
    if (document.querySelector(`[data-page-link="${CSS.escape(view)}"], [data-page="${CSS.escape(view)}"]`)) {
      if (location.hash !== `#${view}`) location.hash = view;
    }
  }
  const tell = () => window.parent?.postMessage({ type: "tradingnote:ready", path: location.pathname }, location.origin);

  window.addEventListener("message", (event) => {
    if (event.origin !== location.origin || event.data?.type !== "tradingnote:view") return;
    show(event.data.view);
  });
  const ready = () => { show(params.get("view")); tell(); };
  if (document.readyState === "complete") ready(); else window.addEventListener("load", ready);
})();
