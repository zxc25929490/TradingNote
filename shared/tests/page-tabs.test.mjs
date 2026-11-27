import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const source = read("../page-tabs.js");
const sidebarCss = read("../sidebar.css");
const sidebarJs = read("../sidebar.js");
const themeCss = read("../theme.css");

// ---- A tiny document: just the calls page-tabs.js makes ----
class FakeElement {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.dataset = {};
    this.children = [];
    this.parent = null;
    this.clicks = 0;
    this.innerHTML = "";
    const classes = new Set(String(attrs.class || "").split(/\s+/).filter(Boolean));
    this.classList = {
      contains: (name) => classes.has(name),
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
    };
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith("data-")) this.dataset[key.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = value;
    }
    this.id = attrs.id || "";
  }
  get className() { return ""; }
  set className(value) { value.split(/\s+/).forEach((name) => this.classList.add(name)); }
  setAttribute(name, value) { this.attrs[name] = value; }
  get firstElementChild() { return this.children[0] || null; }
  prepend(child) { child.parent = this; this.children.unshift(child); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this); }
  click() { this.clicks += 1; }
}
function fakeDocument() {
  const sections = [
    new FakeElement("section", { id: "analytics", class: "page", "data-tab-group": "stats", "data-tab-label": "深度分析" }),
    new FakeElement("section", { id: "account", class: "page" }),
    new FakeElement("section", { id: "mindset", class: "page", "data-tab-group": "stats", "data-tab-label": "心態與標籤" }),
  ];
  const nav = [
    new FakeElement("a", { "data-page-link": "analytics" }),
    new FakeElement("a", { "data-page-link": "account" }),
    new FakeElement("a", { "data-page-link": "mindset", hidden: "" }),
  ];
  const byNavId = (id) => nav.find((item) => item.attrs["data-page-link"] === id || item.attrs["data-view"] === id) || null;
  return {
    sections, nav,
    createElement: (tag) => new FakeElement(tag),
    querySelectorAll(selector) {
      if (selector === "[data-tab-group]") return sections.filter((section) => section.dataset.tabGroup);
      if (selector === "nav .tab-lead-active") return nav.filter((item) => item.classList.contains("tab-lead-active"));
      throw new Error(`unexpected selector ${selector}`);
    },
    querySelector(selector) {
      const match = selector.match(/data-(?:view|page-link)="([^"]+)"/);
      if (match) return byNavId(match[1]);
      throw new Error(`unexpected selector ${selector}`);
    },
  };
}

const sandbox = { console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const T = sandbox.TradingNotePageTabs;

// groupsFrom keeps DOM order and groups by name; the first member is the lead.
const groups = T.groupsFrom([
  { id: "analytics", group: "stats", label: "深度分析" },
  { id: "account", group: "", label: "" },
  { id: "mindset", group: "stats", label: "心態與標籤" },
]);
assert.deepEqual([...groups.keys()], ["stats"]);
assert.deepEqual([...groups.get("stats").map((tab) => tab.id)], ["analytics", "mindset"]);

// sync(): the active member page gets a tab bar, and the group's visible nav item is highlighted.
const doc = fakeDocument();
doc.sections[2].classList.add("active");
T.sync(doc);
const bar = doc.sections[2].firstElementChild;
assert.ok(bar && bar.classList.contains("page-tabs"), "tab bar at the top of the active page");
assert.match(bar.innerHTML, /data-tab-target="analytics"[^>]*aria-selected="false"[^>]*>深度分析</);
assert.match(bar.innerHTML, /data-tab-target="mindset"[^>]*aria-selected="true"[^>]*>心態與標籤</);
assert.ok(doc.nav[0].classList.contains("active"), "lead nav item marked active while a hidden member is shown");

// Switching away: the old bar goes, and the lead highlight we added is removed.
doc.sections[2].classList.remove("active");
doc.sections[1].classList.add("active");
T.sync(doc);
assert.equal(doc.sections[2].firstElementChild, null);
assert.equal(doc.nav[0].classList.contains("active"), false);

// Clicking the tab (or sidebar item) of the page already shown: the system's nav code strips `active`
// from every item but the page itself does not change, so no page mutation fires. A click anywhere in
// the navigation must still re-sync and put the lead's highlight back.
const again = fakeDocument();
again.sections[2].classList.add("active");
T.sync(again);
again.nav[0].classList.remove("active"); // what live's setPage / research's openResearchView do
await T.resyncAfterClick(again);
assert.ok(again.nav[0].classList.contains("active"), "lead highlight restored after re-clicking the current tab");

// Choosing a tab goes through the system's own navigation: the member's nav item is clicked.
T.open(doc, "analytics");
assert.equal(doc.nav[0].clicks, 1);

// ---- CSS and sidebar support ----
assert.match(sidebarCss, /nav \[hidden\] \{ display: none !important; \}/, "hidden members stay hidden, also in the phone drawer");
assert.match(themeCss, /\.page-tabs \{[^}]*flex-wrap: wrap/, "tab bar wraps on narrow screens");
assert.match(sidebarJs, /data-default-collapsed/);
assert.match(sidebarJs, /state\.seen/);

// A group marked data-default-collapsed starts folded once per group name; the user's later choice sticks.
const side = { console, document: { querySelector: () => null } };
side.globalThis = side;
vm.createContext(side);
vm.runInContext(sidebarJs, side);
const { withDefaults } = side.TradingNoteSidebarState;
let state = withDefaults({ rail: false, collapsed: ["每週檢討"] }, ["進階"]);
assert.deepEqual([...state.collapsed], ["每週檢討", "進階"], "an existing user sees 進階 folded the first time");
assert.deepEqual([...state.seen], ["進階"]);
state = withDefaults({ ...state, collapsed: ["每週檢討"] }, ["進階"]); // the user unfolded it
assert.deepEqual([...state.collapsed], ["每週檢討"], "after that, the user's choice wins");

console.log("Page tabs tests passed");
