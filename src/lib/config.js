export const CONFIG_KEY = "lelConfig";

// Estimate scale is unitless in Linear. `table` maps a specific estimate value
// to an expected duration; `perPoint` is the linear fallback for any value not
// in the table (expected = estimate * perPoint). `unit` says whether those
// numbers are days or hours; day values are converted to hours using
// `hoursPerDay`.
export const DEFAULT_CONFIG = {
  apiKey: "",
  progressStates: ["In Progress"],
  reviewStates: ["In Review"],
  businessHours: true,
  workdayStartHour: 9,
  workdayEndHour: 17,
  workdays: [1, 2, 3, 4, 5], // 0=Sun .. 6=Sat
  hoursPerDay: 8, // length of a working day, for day<->hour conversion + display
  displayUnit: "auto", // panel display: "auto" | "days" | "hours"
  boardIndicators: true, // show estimate-vs-actual dots on board cards
  mapping: {
    unit: "days", // "days" | "hours"
    table: {}, // empty -> every estimate uses the flat perPoint rate below
    perPoint: 1, // 1 point = 1 day
  },
};

export async function getConfig() {
  const stored = await chrome.storage.local.get(CONFIG_KEY);
  const cfg = stored[CONFIG_KEY] || {};
  return {
    ...DEFAULT_CONFIG,
    ...cfg,
    mapping: { ...DEFAULT_CONFIG.mapping, ...(cfg.mapping || {}) },
  };
}

export async function setConfig(cfg) {
  await chrome.storage.local.set({ [CONFIG_KEY]: cfg });
}
