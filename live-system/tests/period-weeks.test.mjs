import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// Run in Taiwan time: a UTC-based date formatter shifts local midnights back one day here.
process.env.TZ = "Asia/Taipei";

const source = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing function ${name}`);
  const bodyStart = source.indexOf("{", source.indexOf(")", start));
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let index = bodyStart; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") { quote = char; continue; }
    if (char === "{") depth += 1;
    if (char === "}") { depth -= 1; if (depth === 0) return source.slice(start, index + 1); }
  }
  throw new Error(`Unclosed function ${name}`);
}

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(["parseTradeDate", "isoDate", "monthKey", "getWeekRange", "getWeekRows"].map(extractFunction).join("\n"), sandbox);

assert.equal(sandbox.isoDate(new Date(2026, 10, 29)), "2026-11-29", "isoDate must use the local calendar date");

const trades = [
  { id: "nov", date: "2026-11-30", r: -1 },
  { id: "dec", date: "2026-12-01", r: -1 },
  { id: "old", date: "2026-11-20", r: 2 },
];
const december = trades.filter((trade) => trade.date.startsWith("2026-12"));
const rows = sandbox.getWeekRows(december, trades);
assert.equal(rows.length, 1, "December only touches one week");
assert.equal(sandbox.isoDate(rows[0].start), "2026-11-29");
assert.equal(sandbox.isoDate(rows[0].end), "2026-12-05");
assert.deepEqual([...rows[0].items].map((trade) => trade.id), ["dec"], "the month list only counts this month's part, so no trade is counted in two months");
assert.deepEqual([...rows[0].weekItems].map((trade) => trade.id), ["nov", "dec"], "the selected-week card sees the whole week");
assert.equal(rows[0].weekItems.reduce((sum, trade) => sum + trade.r, 0), -2);

const november = trades.filter((trade) => trade.date.startsWith("2026-11"));
const novRows = sandbox.getWeekRows(november, trades);
const sumR = (rowsIn) => rowsIn.reduce((sum, row) => sum + row.items.reduce((s, t) => s + t.r, 0), 0);
assert.equal(sumR(novRows), 1, "November weeks add up to November's own total");
assert.equal(sumR(novRows) + sumR(rows), trades.reduce((sum, trade) => sum + trade.r, 0), "no double counting across months");
assert.match(source, /selectedWeek\?\.weekItems/, "the selected-week card uses the whole week");

assert.match(source, /getWeekRows\(monthItems, baseFilteredTrades\(\)\)/, "period view must pass all trades so weeks are not cut at month edges");

console.log("Period week tests passed");
