import assert from "node:assert";
import {
  analyzeIssue,
  analyzeIssueLite,
  businessMsBetween,
  expectedHoursFor,
} from "../src/lib/compute.js";

const cfg = {
  progressStates: ["In Progress"],
  reviewStates: ["In Review"],
  businessHours: false,
  workdayStartHour: 9,
  workdayEndHour: 17,
  workdays: [1, 2, 3, 4, 5],
  hoursPerDay: 8,
  mapping: { unit: "hours", table: { "1": 4, "2": 8, "3": 16 }, perPoint: 8 },
};

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log("  ok -", name);
};

// --- expectedHoursFor (hours unit) ---
check("mapping table hit", () => assert.equal(expectedHoursFor(3, cfg), 16));
check("mapping fallback perPoint", () => assert.equal(expectedHoursFor(5, cfg), 40));
check("no estimate -> null", () => assert.equal(expectedHoursFor(null, cfg), null));
check("zero estimate -> null", () => assert.equal(expectedHoursFor(0, cfg), null));

// --- expectedHoursFor (days unit) ---
const daysCfg = {
  ...cfg,
  hoursPerDay: 8,
  mapping: { unit: "days", table: { "3": 2 }, perPoint: 1 },
};
check("days table hit -> hours", () => assert.equal(expectedHoursFor(3, daysCfg), 16)); // 2d * 8h
check("days fallback: 1 day per point", () => assert.equal(expectedHoursFor(5, daysCfg), 40)); // 5 * 1d * 8h
check("days honours hoursPerDay=7.5", () =>
  assert.equal(expectedHoursFor(2, { ...daysCfg, hoursPerDay: 7.5 }), 15)); // 2 * 1d * 7.5h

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

// --- analyzeIssueLite (board metric) ---
const liteCfg = {
  businessHours: true,
  workdayStartHour: 9,
  workdayEndHour: 17,
  workdays: [1, 2, 3, 4, 5],
  hoursPerDay: 8,
  displayUnit: "auto",
  // 1 point = 1 day (the shipped default)
  mapping: { unit: "days", table: {}, perPoint: 1 },
};

check("lite: started+completed, exactly on estimate", () => {
  const issue = {
    identifier: "MAS-10",
    estimate: 1, // 1 day = 8 business hours expected
    startedAt: new Date(2026, 6, 20, 9, 0, 0).toISOString(), // Mon 09:00
    completedAt: new Date(2026, 6, 20, 17, 0, 0).toISOString(), // Mon 17:00 = 8 business h
    state: { name: "Done", type: "completed" },
  };
  const r = analyzeIssueLite(issue, liteCfg, Date.now());
  assert.equal(r.activeHours, 8);
  assert.equal(r.expectedHours, 8);
  assert.equal(r.ratio, 1);
  assert.equal(r.completed, true);
});

check("lite: over estimate (2 business days spent, 1 estimated)", () => {
  const issue = {
    identifier: "MAS-11",
    estimate: 1,
    startedAt: new Date(2026, 6, 20, 9, 0, 0).toISOString(), // Mon 09:00
    completedAt: new Date(2026, 6, 21, 17, 0, 0).toISOString(), // Tue 17:00 = 16 business h
    state: { name: "Done", type: "completed" },
  };
  const r = analyzeIssueLite(issue, liteCfg, Date.now());
  assert.equal(r.activeHours, 16);
  assert.equal(r.ratio, 2);
});

check("lite: in-flight uses now", () => {
  const now = new Date(2026, 6, 20, 13, 0, 0).getTime(); // Mon 13:00
  const issue = {
    identifier: "MAS-12",
    estimate: 1,
    startedAt: new Date(2026, 6, 20, 9, 0, 0).toISOString(), // 4 business h ago
    completedAt: null,
    state: { name: "In Progress", type: "started" },
  };
  const r = analyzeIssueLite(issue, liteCfg, now);
  assert.equal(r.activeHours, 4);
  assert.equal(r.ratio, 0.5);
  assert.equal(r.completed, false);
});

check("lite: not started -> no ratio", () => {
  const r = analyzeIssueLite(
    { identifier: "MAS-13", estimate: 3, startedAt: null, completedAt: null, state: { name: "Todo", type: "unstarted" } },
    liteCfg,
    Date.now()
  );
  assert.equal(r.started, false);
  assert.equal(r.activeHours, null);
  assert.equal(r.ratio, null);
});

check("lite: no estimate -> no ratio", () => {
  const r = analyzeIssueLite(
    { identifier: "MAS-14", estimate: null, startedAt: new Date(2026, 6, 20, 9, 0, 0).toISOString(), completedAt: null, state: { name: "In Progress", type: "started" } },
    liteCfg,
    new Date(2026, 6, 20, 13, 0, 0).getTime()
  );
  assert.equal(r.expectedHours, null);
  assert.equal(r.ratio, null);
});

console.log(`\n${passed} checks passed`);
