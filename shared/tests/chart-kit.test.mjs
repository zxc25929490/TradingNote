// Chart kit: round ticks and compact number labels.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = {};
vm.runInNewContext(readFileSync(new URL("../chart-kit.js", import.meta.url), "utf8"), { globalThis: ctx });
const { niceTicks, compact } = ctx.TradingNoteCharts;

assert.deepEqual([...niceTicks(-3383, 4383, 5)], [-4000, -2000, 0, 2000, 4000, 6000]);
assert.deepEqual([...niceTicks(0, 1, 5)], [0, 0.25, 0.5, 0.75, 1]);
const flat = niceTicks(5, 5, 5);
assert.ok(flat.length >= 2 && flat[0] < 5 && flat.at(-1) > 5, "a flat series still gets a range");

assert.equal(compact(0), "0");
assert.equal(compact(-2000), "-2,000");
assert.equal(compact(3383.4), "3,383");
assert.equal(compact(96616), "96.6K");
assert.equal(compact(104000), "104K");
assert.equal(compact(1234567), "1.23M");
assert.equal(compact(1.5), "1.5");
assert.equal(compact(0.125), "0.13");
console.log("chart-kit ok");
