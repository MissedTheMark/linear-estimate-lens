import assert from "node:assert";
import { analyzeIssue, businessMsBetween, expectedHoursFor } from "../src/lib/compute.js";

const cfg = {
  progressStates: ["In Progress"],
  reviewStates: ["In Review"],
  businessHours: false,
  workdayStartHour: 9,
  workdayEndHour: 17,
  workdays: [1, 2, 3, 4, 5],
  mapping: { table: { "1": 4, "2": 8, "3": 16 }, perPoint: 8 },
};

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log("  ok -", name);
};

// --- expectedHoursFor ---
check("mapping table hit", () => assert.equal(expectedHoursFor(3, cfg.mapping), 16));
check("mapping fallback perPoint", () => assert.equal(expectedHoursFor(5, cfg.mapping), 40));
check("no estimate -> null", () => assert.equal(expectedHoursFor(null, cfg.mapping), null));
check("zero estimate -> null", () => assert.equal(expectedHoursFor(0, cfg.mapping), null));

// --- businessMsBetween ---
check("business hours within one workday", () => {
  // Wed 2026-07-22 10:00 -> 14:00 = 4h
  const s = new Date(2026, 6, 22, 10, 0, 0).getTime();
  const e = new Date(2026, 6, 22, 14, 0, 0).getTime();
  assert.equal(businessMsBetween(s, e, cfg) / 3600000, 4);
});
check("business hours skip the weekend", () => {
  // Fri 16:00 -> Mon 10:00: 1h Fri (16-17) + 1h Mon (9-10) = 2h
  const s = new Date(2026, 6, 24, 16, 0, 0).getTime(); // Fri
  const e = new Date(2026, 6, 27, 10, 0, 0).getTime(); // Mon
  assert.equal(businessMsBetween(s, e, cfg) / 3600000, 2);
});

// --- analyzeIssue: wall-clock, completed issue ---
check("time-in-state from history (wall clock)", () => {
  const iso = (d) => d.toISOString();
  const created = new Date(2026, 6, 20, 9, 0, 0);
  const started = new Date(2026, 6, 20, 12, 0, 0); // -> In Progress
  const review = new Date(2026, 6, 20, 18, 0, 0); // -> In Review (6h in progress)
  const done = new Date(2026, 6, 20, 20, 0, 0); // -> Done (2h in review)
  const issue = {
    identifier: "MAS-1",
    title: "t",
    url: "u",
    estimate: 3,
    createdAt: iso(created),
    completedAt: iso(done),
    state: { id: "s4", name: "Done", type: "completed" },
    history: {
      nodes: [
        { createdAt: iso(started), fromState: { id: "s1", name: "Todo", type: "unstarted" }, toState: { id: "s2", name: "In Progress", type: "started" } },
        { createdAt: iso(review), fromState: { id: "s2", name: "In Progress", type: "started" }, toState: { id: "s3", name: "In Review", type: "started" } },
        { createdAt: iso(done), fromState: { id: "s3", name: "In Review", type: "started" }, toState: { id: "s4", name: "Done", type: "completed" } },
      ],
    },
  };
  const r = analyzeIssue(issue, cfg, Date.now());
  assert.equal(r.progressHours, 6);
  assert.equal(r.reviewHours, 2);
  assert.equal(r.totalActiveHours, 8);
  assert.equal(r.expectedHours, 16);
  assert.equal(r.ratio, 0.5);
});

// --- analyzeIssue: no history, currently in progress, uses `now` ---
check("no history, in-flight uses now", () => {
  const created = new Date(2026, 6, 20, 9, 0, 0);
  const now = new Date(2026, 6, 20, 12, 0, 0).getTime(); // 3h later
  const issue = {
    identifier: "MAS-2",
    title: "t",
    url: "u",
    estimate: 2,
    createdAt: created.toISOString(),
    completedAt: null,
    state: { id: "s2", name: "In Progress", type: "started" },
    history: { nodes: [] },
  };
  const r = analyzeIssue(issue, cfg, now);
  assert.equal(r.progressHours, 3);
  assert.equal(r.reviewHours, 0);
  assert.equal(r.ratio, 3 / 8);
});

console.log(`\n${passed} checks passed`);
