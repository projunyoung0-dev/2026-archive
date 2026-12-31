// Unit tests for js/core.js — run with:  node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const Core = require("../js/core.js");
const DATA = JSON.parse(readFileSync(path.join(here, "../data/archive-2026.json"), "utf8"));

test("archive data: 365 days of 2026 and the contribution totals", () => {
  assert.equal(DATA.contributions.days.length, 365);
  assert.equal(DATA.contributions.days[0].date, "2026-01-01");
  assert.equal(DATA.contributions.days[364].date, "2026-12-31");
  assert.equal(DATA.contributions.days.reduce((a, d) => a + d.count, 0), 78);
  assert.equal(DATA.contributions.total, 78);
  assert.equal(DATA.contributions.active_days, 10);
  assert.equal(DATA.repos.length, 16);
  assert.equal(DATA.writing.length, 1);
});

test("computeStats: the headline numbers", () => {
  const s = Core.computeStats(DATA);
  assert.equal(s.projects, 15);
  assert.equal(s.forks, 1);
  assert.equal(s.contributions, 78);
  assert.equal(s.commits, 58);
  assert.equal(s.activeDays, 10);
  assert.equal(s.posts, 1);
  assert.equal(s.firstActiveDay, "2026-12-22");
  assert.equal(s.lastActiveDay, "2026-12-31");
  assert.equal(s.busiestDay.date, "2026-12-26");
  assert.equal(s.busiestDay.count, 21);
  assert.deepEqual(s.longestStreak, { start: "2026-12-22", end: "2026-12-31", length: 10 });
  assert.equal(s.peakHour.hour, 18);
  assert.equal(s.peakHour.count, 25);
  assert.equal(s.commitsAnalysed, 74);
  assert.equal(s.nightShare.night, 21);
  assert.equal(s.weekendShare.weekend, 21);
});

test("language mix counts the 15 original repos and drops the fork", () => {
  const s = Core.computeStats(DATA);
  const names = s.languages.map((l) => l.lang);
  assert.deepEqual(names, ["HTML", "Python", "JavaScript", "CSS"]);
  assert.ok(Math.abs(s.languages[0].share - 0.3607) < 0.002);
  assert.ok(!names.includes("C#"));
  const total = s.languages.reduce((a, l) => a + l.share, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
});

test("heatmap grid: 53 week columns, 7 rows, every day exactly once", () => {
  const hm = Core.buildHeatmap(DATA.contributions.days);
  assert.equal(hm.weeks.length, 53);
  hm.weeks.forEach((w) => assert.equal(w.length, 7));
  const flat = hm.weeks.flat().filter(Boolean);
  assert.equal(flat.length, 365);
  assert.equal(new Set(flat.map((d) => d.date)).size, 365);
  // Jan 1, 2026 is a Thursday → row 4 (Sun = 0) of the first column.
  assert.equal(hm.weeks[0][4].date, "2026-01-01");
  assert.equal(hm.monthLabels[0].label, "Jan");
  assert.equal(hm.monthLabels[hm.monthLabels.length - 1].label, "Dec");
  // The active cells all live in the last columns.
  const activeCols = hm.weeks.map((w, i) => [i, w.filter(Boolean).some((d) => d.count > 0)]).filter((x) => x[1]).map((x) => x[0]);
  assert.ok(activeCols.every((c) => c >= 48), "active columns " + activeCols.join(","));
});

test("heatLevel buckets", () => {
  assert.equal(Core.heatLevel(0, 21), 0);
  assert.equal(Core.heatLevel(5, 21), 1);
  assert.equal(Core.heatLevel(10, 21), 2);
  assert.equal(Core.heatLevel(15, 21), 3);
  assert.equal(Core.heatLevel(21, 21), 4);
  assert.equal(Core.heatLevel(1, 1), 4);
});

test("December sprint: ten days, all 78 contributions and all 16 repos", () => {
  const days = Core.sprintDays(DATA);
  assert.equal(days.length, 10);
  assert.equal(days[0].date, "2026-12-22");
  assert.equal(days[0].weekday, "Tue");
  assert.equal(days[9].date, "2026-12-31");
  assert.equal(days.reduce((a, d) => a + d.contributions, 0), 78);
  assert.equal(days.reduce((a, d) => a + d.repos.length, 0), 16);
  const dec25 = days.find((d) => d.dayNum === 25);
  assert.deepEqual(dec25.repos.map((r) => r.name), ["flick-or-flop", "signback-iris5", "zombie-hide-seek"]);
  const dec24 = days.find((d) => d.dayNum === 24);
  assert.equal(dec24.repos.length, 0);
  assert.equal(dec24.contributions, 2);
  assert.equal(days.find((d) => d.dayNum === 26).contributions, 21);
});

test("commitsByDay sums to the 74 commit timestamps", () => {
  const byDay = Core.commitsByDay(DATA.commit_times_kst);
  const total = Object.values(byDay).reduce((a, b) => a + b, 0);
  assert.equal(total, 74);
  assert.equal(DATA.commit_hours_kst.reduce((a, b) => a + b, 0), 74);
  assert.equal(DATA.commit_hours_kst[18], 25);
});

test("insights: six cards with real notes", () => {
  const cards = Core.insights(DATA);
  assert.equal(cards.length, 6);
  const labels = cards.map((c) => c.label).join(" | ");
  assert.match(labels, /busiest day/);
  assert.match(labels, /golden hour/);
  assert.ok(cards.every((c) => c.value && c.note));
});

test("compactForPrompt is small, complete and leaks nothing private", () => {
  const c = Core.compactForPrompt(DATA);
  assert.equal(c.year, 2026);
  assert.equal(c.projects.length, 15);
  assert.equal(c.fork.length, 1);
  assert.equal(c.github_contributions_2026.total, 78);
  assert.equal(c.github_contributions_2026.by_active_day.length, 10);
  const text = JSON.stringify(c);
  assert.ok(text.length < 9000, "prompt payload is " + text.length + " chars");
  assert.ok(!/gmail|@|phone|3111/i.test(text.replace(/devto/g, "")), "no private identifiers in the prompt payload");
});

test("date helpers", () => {
  assert.equal(Core.formatDay("2026-12-22"), "Tue, Dec 22");
  assert.equal(Core.formatDay("2026-12-31"), "Thu, Dec 31");
  assert.equal(Core.weekdayName("2026-12-26"), "Sat");
  assert.equal(Core.fmtNumber(12345), "12,345");
});

test("longestStreak on a synthetic series", () => {
  const days = [
    { date: "2026-01-01", count: 1 },
    { date: "2026-01-02", count: 2 },
    { date: "2026-01-03", count: 0 },
    { date: "2026-01-04", count: 5 },
    { date: "2026-01-05", count: 1 },
    { date: "2026-01-06", count: 1 },
  ];
  assert.deepEqual(Core.longestStreak(days), { start: "2026-01-04", end: "2026-01-06", length: 3 });
});
