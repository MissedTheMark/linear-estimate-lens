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
  $("mappingTable").replaceChildren();
  const entries = Object.entries(table).sort(
    (a, b) => Number(a[0]) - Number(b[0])
  );
  if (entries.length === 0) entries.push(["", ""]);
  for (const [pts, val] of entries) addMappingRow(pts, val);
}

function addMappingRow(pts = "", val = "") {
  const tr = document.createElement("tr");

  const ptsCell = document.createElement("td");
  const ptsInput = document.createElement("input");
  Object.assign(ptsInput, { type: "number", className: "pts num", min: "0", step: "1" });
  ptsInput.value = pts;
  ptsCell.append(ptsInput, " pts");

  const valCell = document.createElement("td");
  const valInput = document.createElement("input");
  Object.assign(valInput, { type: "number", className: "val num", min: "0", step: "0.5" });
  valInput.value = val;
  const sfx = document.createElement("span");
  sfx.className = "unit-sfx";
  sfx.textContent = unitSuffix();
  valCell.append("→ ", valInput, " ", sfx);

  const delCell = document.createElement("td");
  const del = document.createElement("button");
  Object.assign(del, { type: "button", className: "btn icon", textContent: "✕", title: "Remove row" });
  del.addEventListener("click", () => tr.remove());
  delCell.append(del);

  tr.append(ptsCell, valCell, delCell);
  $("mappingTable").appendChild(tr);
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
  el.replaceChildren();
  for (let d = 0; d < 7; d++) {
    const lbl = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = String(d);
    cb.checked = selected.includes(d);
    lbl.append(cb, ` ${DAY_NAMES[d]}`);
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
  $("boardIndicators").checked = cfg.boardIndicators !== false;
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
    boardIndicators: $("boardIndicators").checked,
    workdays: readWorkdays(),
    mapping: readMapping(),
  };
  await setConfig(cfg);
  const s = $("status");
  s.textContent = "Saved ✓";
  s.classList.add("ok");
  setTimeout(() => {
    s.textContent = "";
    s.classList.remove("ok");
  }, 2000);
}

function addStateToField(bucket, name) {
  const field = bucket === "progress" ? "progressStates" : "reviewStates";
  const current = parseList($(field).value);
  if (!current.some((c) => c.toLowerCase() === name.toLowerCase())) current.push(name);
  $(field).value = current.join(", ");
}

// State names, types and team keys are free-text from the Linear API and could
// contain HTML, so every value here goes in via textContent - never innerHTML.
function renderStateGroup(list, arr, heading) {
  if (arr.length === 0) return;
  const h = document.createElement("div");
  h.className = "state-group";
  h.textContent = heading;
  list.appendChild(h);

  for (const s of arr) {
    const row = document.createElement("div");
    row.className = "state-row";

    const name = document.createElement("span");
    name.className = "state-name";
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = s.name;
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = s.type;
    name.append(label, pill);
    if (s.teams.length) {
      const teams = document.createElement("span");
      teams.className = "state-teams";
      teams.textContent = [...new Set(s.teams)].join(", ");
      name.append(teams);
    }

    const mkBtn = (bucket, text) => {
      const b = document.createElement("button");
      Object.assign(b, { type: "button", className: "btn ghost mini", textContent: text });
      b.addEventListener("click", () => addStateToField(bucket, s.name));
      return b;
    };
    row.append(name, mkBtn("progress", "+ Progress"), mkBtn("review", "+ Review"));
    list.appendChild(row);
  }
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
    list.replaceChildren();
    const all = [...byName.values()];
    renderStateGroup(list, all.filter((s) => s.type === "started"), "Started states (usual candidates)");
    renderStateGroup(list, all.filter((s) => s.type !== "started"), "Other states");
    status.textContent = `Loaded ${byName.size} states.`;
  } catch (e) {
    status.textContent = `Error: ${e.message}`;
  }
}

$("save").addEventListener("click", save);
$("addRow").addEventListener("click", () => addMappingRow());
$("loadStates").addEventListener("click", loadStates);
$("unit").addEventListener("change", updateUnitLabels);
load();
