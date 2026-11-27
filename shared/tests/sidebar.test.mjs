import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../sidebar.css");
const js = read("../sidebar.js");

// Every system loads the same collapsible sidebar.
for (const system of ["live-system", "research-system", "review-system", "analysis-system"]) {
  const html = read(`../../${system}/index.html`);
  assert.match(html, /\.\.\/shared\/sidebar\.css\?v=/, `${system} loads sidebar.css`);
  assert.match(html, /\.\.\/shared\/sidebar\.js\?v=/, `${system} loads sidebar.js`);
  assert.match(html, /<aside class="sidebar">[\s\S]*<nav[\s>]/, `${system} has a sidebar nav`);
  // One brand everywhere, and no decorative cards under the menu.
  assert.match(html, /<div class="brand"><b class="brand-mark">TN<\/b><span><strong>TradingNote<\/strong><\/span><\/div>/, `${system} uses the shared brand`);
  assert.doesNotMatch(html, /class="cycle"/, `${system} has no cycle card`);
}

// Every system groups its menu, and every group has at least one page to open.
const EXPECTED_GROUPS = {
  "live-system": ["每天", "進階"],
  "research-system": ["回測", "進階"],
  "review-system": ["復盤", "進階"],
  "analysis-system": ["分析", "進階"],
};
for (const [system, expected] of Object.entries(EXPECTED_GROUPS)) {
  const html = read(`../../${system}/index.html`);
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  const sections = nav.split(/<span class="nav-section-title"[^>]*>/).slice(1);
  assert.deepEqual(sections.map((part) => part.slice(0, part.indexOf("<"))), expected, `${system} groups`);
  for (const part of sections) assert.ok(/data-(page-link|view)=/.test(part), `${system}: every group has a page`);
  // Each nav item's icon should be unique so the icon rail stays readable.
  const icons = [...nav.matchAll(/<(?:a|button)[^>]*>\s*(?:<span[^>]*>)?([^<\s]{1,2})/g)].map((match) => match[1]);
  assert.equal(new Set(icons).size, icons.length, `${system}: duplicate nav icons ${icons}`);
}

// Behaviour guarantees.
// theme.css sets display:flex on menu items through :is(#nav, …), i.e. with an id's specificity, so the
// fold rules must be !important or a folded group never hides anything.
assert.match(css, /\.nav-group\.collapsed > :not\(\.active\) \{ display: none !important; \}/, "a folded group keeps only the current page");
assert.match(css, /body\.sidebar-rail \.nav-group\.collapsed > :not\(\.active\):not\(\[hidden\]\) \{ display: flex !important; \}/, "the rail shows every icon except merged-page members");
assert.match(css, /body\.sidebar-rail\.sidebar-rail-capable \.sidebar \{ width: 76px/, "rail only when capable");
assert.match(js, /position === "fixed"/, "rail only for a fixed sidebar column");
assert.match(js, /group\.appendChild\(current\)/, "links are moved, not recreated");
assert.doesNotMatch(js, /cloneNode/);
// …and a folded group in the drawer still folds: its rule must outrank the drawer's "show" rule above
// (same !important, so it needs the extra .sidebar and must come after it).
const showAt = css.indexOf("body.sidebar-mobile.sidebar-open :is(nav, .nav-group) > :is(a, button):not(.nav-group-toggle):not([hidden]) {");
const foldAt = css.indexOf("body.sidebar-mobile.sidebar-open .sidebar .nav-group.collapsed > :is(a, button):not(.active) { display: none !important; }");
assert.ok(showAt > 0 && foldAt > showAt, "the drawer folds 進階 on phones");
// The phone drawer forces menu items visible; merged-page members must stay out of it.
assert.match(css, /body\.sidebar-mobile\.sidebar-open :is\(nav, \.nav-group\) > :is\(a, button\):not\(\.nav-group-toggle\):not\(\[hidden\]\) \{/, "hidden members stay hidden in the drawer");
// The four systems fold into one "current system" row; settings share one footer.
assert.match(js, /systemButton\.className = "system-current"/);
assert.match(js, /sidebar\.classList\.toggle\("systems-open", open\)/);
assert.match(js, /footer\.className = "sidebar-footer"/);
assert.match(read("../partial-exit.js"), /document\.querySelector\('\.sidebar-footer'\)/, "partial-exit setup mounts in the footer");
// Every nav label in every system has a line icon.
const iconMap = js.slice(js.indexOf("const NAV_ICONS"), js.indexOf("};", js.indexOf("const NAV_ICONS")));
for (const system of Object.keys(EXPECTED_GROUPS)) {
  const html = read(`../../${system}/index.html`);
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  for (const [, label] of nav.matchAll(/<(?:a|button)[^>]*>[\s\S]*?([^<>]+?)\s*(?:<\/span>)?\s*(?:<em[^>]*>[^<]*<\/em>)?\s*<\/(?:a|button)>/g)) {
    const key = label.trim();
    assert.ok(iconMap.includes(`${key}:`) || iconMap.includes(`"${key}":`), `${system}: no icon for ${key}`);
  }
}
assert.match(js, /createElement\(glyph \? "nav-icon" : "nav-label"\)/, "labels use custom elements so per-system span rules do not restyle them");

console.log("Sidebar tests passed");
