import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const theme = read("shared/theme.css");
const sidebar = read("shared/sidebar.js");

// One palette, light and dark, that re-points every system's own token names.
assert.match(theme, /html\[data-theme="light"\] \{/);
assert.match(theme, /html\[data-theme="dark"\] \{/);
for (const token of ["--bg", "--surface", "--panel", "--line", "--ink", "--muted", "--accent", "--teal", "--win", "--loss", "--red"]) {
  assert.match(theme, new RegExp(`\\n  ${token}: var\\(--tn-`), `theme.css aliases ${token}`);
}
// A universal scrollbar-color rule froze Chrome on long pages; keep it on the root only.
assert.doesNotMatch(theme, /\* \{ scrollbar-color/);

for (const system of ["live-system", "research-system", "review-system", "analysis-system"]) {
  const page = read(`${system}/index.html`);
  // The theme is applied before first paint, and theme.css is the last stylesheet so it wins.
  assert.match(page, /document\.documentElement\.dataset\.theme=localStorage\.getItem\('tradingnote\.theme'\)==='light'\?'light':'dark'/, `${system} restores the theme early`);
  const sheets = [...page.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((match) => match[1]);
  assert.match(sheets.at(-1), /^\.\.\/shared\/theme\.css\?v=/, `${system} loads theme.css last`);
  assert.match(page, /fonts\.googleapis\.com\/css2\?family=Inter/, `${system} loads Inter`);
  // The system's own stylesheet no longer defines its own colour palette.
  const styles = read(`${system}/styles.css`);
  assert.doesNotMatch(styles, /:root\s*\{[^}]*--(bg|ink|surface|panel)\s*:\s*#/, `${system} has no legacy palette`);
}

// The sidebar switch keeps html[data-theme] and live-system's body.dark in step, and tells pages to redraw.
assert.match(sidebar, /window\.TradingNoteSetTheme = \(theme, origin\) =>/);
assert.match(sidebar, /document\.body\.classList\.toggle\("dark", theme === "dark"\);/);
assert.match(sidebar, /new CustomEvent\("tradingnote:themechange"/);
assert.match(read("live-system/app.js"), /window\.addEventListener\("tradingnote:themechange"/);
assert.match(read("analysis-system/app.js"), /window\.addEventListener\("tradingnote:themechange"/);

// ---- A softer light theme: no pure-white page, off-white cards, softened ink ----
const light = theme.slice(theme.indexOf('html[data-theme="light"] {'), theme.indexOf("}", theme.indexOf('html[data-theme="light"] {')));
const token = (block, name) => block.match(new RegExp(`${name}: (#[0-9a-f]{6})`))[1];
assert.equal(token(light, "--tn-bg"), "#e7ebf0");
assert.equal(token(light, "--tn-surface"), "#f6f7f9");
assert.equal(token(light, "--tn-sidebar"), "#eef1f4");
assert.equal(token(light, "--tn-ink"), "#1b2433");
const overview = read("live-system/account-overview.css");
const acct = overview.slice(overview.indexOf(".acct {"), overview.indexOf("}", overview.indexOf(".acct {")));
assert.equal(token(acct, "--acct-bg"), "#e7ebf0", "帳戶總覽 follows the softer light palette");
assert.equal(token(acct, "--acct-surface"), "#f6f7f9");
// Muted text stays readable on the new cards (WCAG contrast >= 4.5).
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
assert.ok(contrast(token(light, "--tn-muted"), token(light, "--tn-surface")) >= 4.5, "muted text on cards");
assert.ok(contrast(token(light, "--tn-muted"), token(light, "--tn-bg")) >= 4.5, "muted text on the page");

// ---- Switching animates: a reveal from the button when the browser can, a fade otherwise, instant
// when the user asked for reduced motion ----
const side = { console, document: { querySelector: () => null } };
side.globalThis = side;
vm.createContext(side);
vm.runInContext(sidebar, side);
const { switchThemeWithTransition } = side.TradingNoteSidebarState;
const calls = [];
const html = { classList: { add: (c) => calls.push(`add ${c}`), remove: (c) => calls.push(`remove ${c}`) }, animate: (frames, options) => calls.push(`animate ${options.pseudoElement}`) };
const win = (reduced) => ({ innerWidth: 1000, innerHeight: 800, matchMedia: () => ({ matches: reduced }), setTimeout: (fn) => fn() });
const vtDoc = { documentElement: html, startViewTransition: (swap) => { swap(); calls.push("view-transition"); return { ready: { then: (fn) => fn() } }; } };
assert.equal(switchThemeWithTransition(vtDoc, win(false), () => calls.push("swap"), { x: 20, y: 700 }), "reveal");
assert.ok(calls.includes("swap") && calls.includes("animate ::view-transition-new(root)"));
calls.length = 0;
assert.equal(switchThemeWithTransition({ documentElement: html }, win(false), () => calls.push("swap")), "fade");
assert.deepEqual(calls, ["add theme-fading", "swap", "remove theme-fading"]);
calls.length = 0;
assert.equal(switchThemeWithTransition(vtDoc, win(true), () => calls.push("swap")), "instant");
assert.deepEqual(calls, ["swap"], "reduced motion: no animation at all");
// A view transition waits for a rendered frame before running the switch; where no frame comes (a
// throttled or background page) the theme must still change, once, shortly after the click.
calls.length = 0;
const timers = [];
const stalled = { documentElement: html, startViewTransition: (swap) => { stalled.pending = swap; return { ready: { then() {} }, skipTransition() { calls.push("skip"); } }; } };
const stalledWin = { innerWidth: 1000, innerHeight: 800, matchMedia: () => ({ matches: false }), setTimeout: (fn, ms) => timers.push([fn, ms]) };
switchThemeWithTransition(stalled, stalledWin, () => calls.push("swap"));
assert.deepEqual(calls, [], "nothing yet: the transition is waiting for a frame");
assert.ok(timers.some(([, ms]) => ms === 250), "a 250 ms safety net is armed");
timers.forEach(([fn]) => fn());
assert.deepEqual(calls.filter((c) => c === "swap"), ["swap"], "the theme changes even without a frame");
stalled.pending();
assert.deepEqual(calls.filter((c) => c === "swap"), ["swap"], "and never twice when the frame finally comes");
assert.match(theme, /::view-transition-new\(root\)/);
assert.match(theme, /html\.theme-fading/);

// ---- The switch's own icon turns: sun and moon both live in the button, and switching only flips a
// state attribute, so CSS can rotate one out and the other in (replacing the markup cannot animate) ----
assert.match(sidebar, /const themeIcon = \(\) => `<span class="theme-switch-icon" aria-hidden="true">\$\{svgIcon\("sun"\)\}\$\{svgIcon\("moon"\)\}<\/span>`;/);
assert.match(sidebar, /themeButton\.innerHTML = `\$\{themeIcon\(\)\}<span class="nav-label"><\/span>`;/, "built once");
assert.match(sidebar, /for \(const button of themeButtons\(\)\) button\.dataset\.themeIcon = theme;/, "switching flips an attribute on every theme button");
assert.doesNotMatch(sidebar.slice(sidebar.indexOf("const applyTheme"), sidebar.indexOf("window.TradingNoteSetTheme")), /innerHTML/, "applyTheme never rebuilds the icon");
assert.match(sidebar, /document\.querySelector\("#themeToggle"\)/, "the live header button gets the same icon");
assert.match(theme, /\.theme-switch-icon svg \{[^}]*transition: transform [^}]*opacity/);
assert.match(theme, /\[data-theme-icon="dark"\] \.theme-switch-icon svg:last-child \{[^}]*rotate\(/, "the moon turns away in dark mode");
assert.match(theme, /\[data-theme-icon="light"\] \.theme-switch-icon svg:first-child \{[^}]*rotate\(/, "the sun turns away in light mode");

console.log("Theme tests passed");
