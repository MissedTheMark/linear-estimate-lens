export const CONFIG_KEY = "lelConfig";

// Estimate scale is unitless in Linear. `table` maps a specific estimate value
// to expected business hours; `perPoint` is the linear fallback for any value
// not in the table (expected = estimate * perPoint).
export const DEFAULT_CONFIG = {
  apiKey: "",
  progressStates: ["In Progress"],
  reviewStates: ["In Review"],
  businessHours: true,
  workdayStartHour: 9,
  workdayEndHour: 17,
  workdays: [1, 2, 3, 4, 5], // 0=Sun .. 6=Sat
  mapping: {
    table: { "1": 4, "2": 8, "3": 16, "5": 32, "8": 64 },
    perPoint: 8,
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
