import { DEFAULT_CONFIG, getConfig, setConfig } from "./lib/config.js";
import { fetchWorkflowStates } from "./lib/linear.js";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const $ = (id) => document.getElementById(id);

function unitSuffix() {
  return $("unit").value === "days" ? "d" : "h";
}

function unitWord() {
  return $("unit").value === "days" ? "days" : "hours";
}

// Reflect the chosen unit everywhere: row suffixes, the fallback label, and
// whether "hours per working day" is relevant (only when entering days).
function updateUnitLabels() {
  document
    .querySelectorAll(".unit-sfx")
    .forEach((el) => (el.textContent = unitSuffix()));
  document
    .querySelectorAll(".unit-word")
    .forEach((el) => (el.textContent = unitWord()));
  $("perDayWrap").style.display = $("unit").value === "days" ? "flex" : "none";
}

function renderMappingRows(table) {
  const el = $("mappingTable");
  el.innerHTML = "";
  const entries = Object.entries(table).sort(
    (a, b) => Number(a[0]) - Number(b[0])
  );
  if (entries.length === 0) entries.push(["", ""]);
  for (const [pts, val] of entries) addMappingRow(pts, val);
}

function addMappingRow(pts = "", val = "") {
  const el = $("mappingTable");
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td><input type="number" class="pts" min="0" step="1" value="${pts}" style="width:80px" /> pts</td>
    <td>→ <input type="number" class="val" min="0" step="0.5" value="${val}" style="width:90px" /> <span class="unit-sfx">${unitSuffix()}</span></td>
    <td><button type="button" class="secondary del">✕</button></td>
  `;
  tr.querySelector(".del").addEventListener("click", () => tr.remove());
  el.appendChild(tr);
}

function readMapping() {
  const table = {};
  for (const tr of $("mappingTable").querySelectorAll("tr")) {
    const pts = tr.querySelector(".pts").value.trim();
    const val = tr.querySelector(".val").value.trim();
    if (pts !== "" && val !== "") table[String(Number(pts))] = Number(val);
  }
  return { unit: $("unit").value, table, perPoint: Number($("perPoint").value) || 0 };
}

function renderWorkdays(selected) {
  const el = $("workdays");
  el.innerHTML = "";
  for (let d = 0; d < 7; d++) {
    const lbl = document.createElement("label");
    lbl.innerHTML = `<input type="checkbox" value="${d}" ${
      selected.includes(d) ? "checked" : ""
    } /> ${DAY_NAMES[d]}`;
    el.appendChild(lbl);
  }
}

function readWorkdays() {
  return [...$("workdays").querySelectorAll("input:checked")].map((i) => Number(i.value));
}

function parseList(str) {
  return str
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function load() {
  const cfg = await getConfig();
  $("apiKey").value = cfg.apiKey;
  $("progressStates").value = cfg.progressStates.join(", ");
  $("reviewStates").value = cfg.reviewStates.join(", ");
  $("businessHours").checked = cfg.businessHours;
  $("workdayStartHour").value = cfg.workdayStartHour;
  $("workdayEndHour").value = cfg.workdayEndHour;
  $("hoursPerDay").value = cfg.hoursPerDay;
  $("displayUnit").value = cfg.displayUnit || "auto";
  $("unit").value = cfg.mapping.unit || "hours";
  $("perPoint").value = cfg.mapping.perPoint;
  renderMappingRows(cfg.mapping.table);
  renderWorkdays(cfg.workdays);
  updateUnitLabels();
}

async function save() {
  const cfg = {
    ...DEFAULT_CONFIG,
    apiKey: $("apiKey").value.trim(),
    progressStates: parseList($("progressStates").value),
    reviewStates: parseList($("reviewStates").value),
    businessHours: $("businessHours").checked,
    workdayStartHour: Number($("workdayStartHour").value),
    workdayEndHour: Number($("workdayEndHour").value),
    hoursPerDay: Number($("hoursPerDay").value) || 8,
    displayUnit: $("displayUnit").value,
    workdays: readWorkdays(),
    mapping: readMapping(),
  };
  await setConfig(cfg);
  const s = $("status");
  s.textContent = "Saved ✓";
  setTimeout(() => (s.textContent = ""), 2000);
}

async function loadStates() {
  const status = $("statesStatus");
  const key = $("apiKey").value.trim();
  if (!key) {
    status.textContent = "Enter an API key first.";
    return;
  }
  status.textContent = "Loading…";
  try {
    const states = await fetchWorkflowStates(key);
    // De-dupe by name; note which teams use each.
    const byName = new Map();
    for (const s of states) {
      const entry = byName.get(s.name) || { name: s.name, type: s.type, teams: [] };
      if (s.team?.key) entry.teams.push(s.team.key);
      byName.set(s.name, entry);
    }
    const list = $("stateList");
    list.hidden = false;
    list.innerHTML = "";
    const started = [...byName.values()].filter((s) => s.type === "started");
    const others = [...byName.values()].filter((s) => s.type !== "started");
    const render = (arr, heading) => {
      if (arr.length === 0) return;
      const h = document.createElement("div");
      h.style.cssText = "font-weight:600;margin:6px 0;opacity:.6;font-size:12px";
      h.textContent = heading;
      list.appendChild(h);
      for (const s of arr) {
        const row = document.createElement("div");
        row.className = "state-row";
        const teams = s.teams.length ? ` (${[...new Set(s.teams)].join(", ")})` : "";
        row.innerHTML = `
          <span class="state-name">${s.name}<span class="pill">${s.type}</span><span class="hint">${teams}</span></span>
          <button type="button" class="secondary" data-name="${s.name}" data-bucket="progress">+ Progress</button>
          <button type="button" class="secondary" data-name="${s.name}" data-bucket="review">+ Review</button>
        `;
        list.appendChild(row);
      }
    };
    render(started, "Started states (usual candidates)");
    render(others, "Other states");
    status.textContent = `Loaded ${byName.size} states.`;
    list.querySelectorAll("button[data-bucket]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const field = btn.dataset.bucket === "progress" ? "progressStates" : "reviewStates";
        const current = parseList($(field).value);
        if (!current.some((c) => c.toLowerCase() === btn.dataset.name.toLowerCase())) {
          current.push(btn.dataset.name);
        }
        $(field).value = current.join(", ");
      })
    );
  } catch (e) {
    status.textContent = `Error: ${e.message}`;
  }
}

$("save").addEventListener("click", save);
$("addRow").addEventListener("click", () => addMappingRow());
$("loadStates").addEventListener("click", loadStates);
$("unit").addEventListener("change", updateUnitLabels);
load();
