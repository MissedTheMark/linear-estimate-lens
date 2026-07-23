const MS_PER_HOUR = 1000 * 60 * 60;

function norm(name) {
  return (name || "").trim().toLowerCase();
}

function classify(stateName, cfg) {
  const n = norm(stateName);
  if (cfg.progressStates.some((s) => norm(s) === n)) return "progress";
  if (cfg.reviewStates.some((s) => norm(s) === n)) return "review";
  return null;
}

// Milliseconds of configured business time within [start, end].
export function businessMsBetween(startMs, endMs, cfg) {
  if (endMs <= startMs) return 0;
  const { workdayStartHour, workdayEndHour, workdays } = cfg;
  let total = 0;
  const cursor = new Date(startMs);
  cursor.setHours(0, 0, 0, 0);
  while (cursor.getTime() <= endMs) {
    if (workdays.includes(cursor.getDay())) {
      const winStart = new Date(cursor);
      winStart.setHours(workdayStartHour, 0, 0, 0);
      const winEnd = new Date(cursor);
      winEnd.setHours(workdayEndHour, 0, 0, 0);
      const s = Math.max(startMs, winStart.getTime());
      const e = Math.min(endMs, winEnd.getTime());
      if (e > s) total += e - s;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return total;
}

function durationMs(startMs, endMs, cfg) {
  return cfg.businessHours
    ? businessMsBetween(startMs, endMs, cfg)
    : Math.max(0, endMs - startMs);
}

// Reconstruct the ordered list of state segments the issue passed through.
function buildSegments(issue, nowMs) {
  const createdMs = new Date(issue.createdAt).getTime();
  const events = (issue.history?.nodes || [])
    .filter((h) => h.toState && (!h.fromState || h.fromState.id !== h.toState.id))
    .map((h) => ({
      at: new Date(h.createdAt).getTime(),
      from: h.fromState,
      to: h.toState,
    }))
    .sort((a, b) => a.at - b.at);

  const endMs = issue.completedAt ? new Date(issue.completedAt).getTime() : nowMs;
  const segments = [];

  if (events.length === 0) {
    segments.push({ state: issue.state, startMs: createdMs, endMs });
    return segments;
  }

  // Before the first recorded transition the issue sat in that event's `from`
  // state (fall back to the transition target if `from` is missing).
  segments.push({
    state: events[0].from || events[0].to,
    startMs: createdMs,
    endMs: events[0].at,
  });
  for (let i = 0; i < events.length; i++) {
    const segEnd = i + 1 < events.length ? events[i + 1].at : endMs;
    segments.push({ state: events[i].to, startMs: events[i].at, endMs: segEnd });
  }
  return segments;
}

export function analyzeIssue(issue, cfg, nowMs) {
  const segments = buildSegments(issue, nowMs);

  let progressMs = 0;
  let reviewMs = 0;
  const breakdown = [];

  for (const seg of segments) {
    const bucket = classify(seg.state?.name, cfg);
    if (!bucket) continue;
    const ms = durationMs(seg.startMs, seg.endMs, cfg);
    if (ms <= 0) continue;
    if (bucket === "progress") progressMs += ms;
    else reviewMs += ms;
    breakdown.push({
      state: seg.state?.name,
      bucket,
      hours: ms / MS_PER_HOUR,
      startMs: seg.startMs,
      endMs: seg.endMs,
    });
  }

  const progressHours = progressMs / MS_PER_HOUR;
  const reviewHours = reviewMs / MS_PER_HOUR;
  const totalActiveHours = progressHours + reviewHours;
  const expectedHours = expectedHoursFor(issue.estimate, cfg);

  return {
    identifier: issue.identifier,
    title: issue.title,
    url: issue.url,
    estimate: issue.estimate ?? null,
    currentState: issue.state?.name || null,
    completed: !!issue.completedAt,
    expectedHours,
    progressHours,
    reviewHours,
    totalActiveHours,
    ratio: expectedHours ? totalActiveHours / expectedHours : null,
    mode: cfg.businessHours ? "business" : "wallclock",
    hoursPerDay: cfg.hoursPerDay || 8,
    displayUnit: cfg.displayUnit || "auto",
    breakdown,
  };
}

// Cheap board metric: elapsed active time from first start to completion (or
// now), with no state history. Coarser than analyzeIssue - it does not split
// In Progress vs In Review and counts all time after the first "started" - but
// it needs only fields available in a single bulk query, so it scales to a
// whole board's worth of cards.
export function analyzeIssueLite(issue, cfg, nowMs) {
  const startMs = issue.startedAt ? new Date(issue.startedAt).getTime() : null;
  const endMs = issue.completedAt ? new Date(issue.completedAt).getTime() : nowMs;
  let activeHours = null;
  if (startMs != null) {
    const ms = cfg.businessHours
      ? businessMsBetween(startMs, endMs, cfg)
      : Math.max(0, endMs - startMs);
    activeHours = ms / MS_PER_HOUR;
  }
  const expectedHours = expectedHoursFor(issue.estimate, cfg);
  const ratio =
    expectedHours && activeHours != null ? activeHours / expectedHours : null;
  return {
    identifier: issue.identifier,
    estimate: issue.estimate ?? null,
    started: startMs != null,
    completed: !!issue.completedAt,
    activeHours,
    expectedHours,
    ratio,
    hoursPerDay: cfg.hoursPerDay || 8,
    displayUnit: cfg.displayUnit || "auto",
  };
}

export function expectedHoursFor(estimate, cfg) {
  if (estimate == null || estimate === 0) return null;
  const mapping = cfg.mapping || {};
  const hoursPerDay = cfg.hoursPerDay || 8;
  const toHours = (v) => (mapping.unit === "days" ? v * hoursPerDay : v);
  const fromTable = mapping.table?.[String(estimate)];
  if (fromTable != null) return toHours(fromTable);
  if (mapping.perPoint != null) return toHours(estimate * mapping.perPoint);
  return null;
}
