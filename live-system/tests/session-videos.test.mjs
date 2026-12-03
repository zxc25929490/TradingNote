import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../session-videos.js", import.meta.url), "utf8");
const sandbox = { URL };
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const v = sandbox.TradingNoteSessionVideos;

// OBS default names, plus common variants.
assert.equal(v.recordingDate("2026-12-02 21-03-15.mkv"), "2026-12-02");
assert.equal(v.recordingDate("2026-12-02_21-03-15.mp4"), "2026-12-02");
assert.equal(v.recordingDate("2026-12-02.mp4"), null, "date must be followed by a separator, not the extension dot alone");
assert.equal(v.recordingDate("Replay 2026-12-02 21-03-15.mkv"), null);
assert.equal(v.recordingTime("2026-12-02 21-03-15.mkv"), "21:03");

const names = ["2026-12-02 21-03-15.mkv", "2026-12-02 13-59-01.mp4", "2026-12-01 21-00-00.mkv", "2026-12-02 22-00-00.txt", "notes.mp4"];
assert.deepEqual([...v.recordingsFor(names, "2026-12-02")], ["2026-12-02 13-59-01.mp4", "2026-12-02 21-03-15.mkv"], "only that day's videos, in time order");

assert.equal(v.normalizeLink("javascript:alert(1)"), null, "non-http links are refused");
assert.equal(v.normalizeLink("youtu.be/abc"), "https://youtu.be/abc");
assert.equal(v.linkLabel("https://www.youtube.com/watch?v=x"), "YouTube");
assert.equal(v.linkLabel("https://drive.google.com/file/d/1"), "Google Drive");

let { store, added } = v.addLink({}, "2026-12-02", "https://youtu.be/abc", "t");
assert.equal(added, true);
assert.equal(v.addLink(store, "2026-12-02", "https://youtu.be/abc").added, false, "duplicate links are skipped");
assert.equal(v.linksFor(store, "2026-12-02").length, 1);
assert.equal(v.linksFor(store, "2026-12-01").length, 0, "links belong to their own day only");
store = v.removeLink(store, "2026-12-02", "https://youtu.be/abc");
assert.equal("2026-12-02" in store, false, "removing the last link drops the day");

assert.ok(v.STORE_KEY.startsWith("tradingnote."), "links must use a synced key so the phone sees them");
const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /TradingNoteSessionVideos\.section\(normalizeDateValue\(trade\.date\)\)/, "trade detail shows the day's recordings");
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert.ok(html.indexOf("session-videos.js") < html.indexOf('src="app.js'), "module loads before app.js");

console.log("Session video tests passed");
