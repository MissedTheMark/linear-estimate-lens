// Runs on linear.app. Linear is a SPA, so we poll the URL for the current
// issue identifier and (re)render a floating panel whenever it changes.

const PANEL_ID = "lel-panel";
const POS_KEY = "lelPanelPos";
let lastIdentifier = null;
let collapsed = false;
let panelPos = null; // { left, top } once the user has dragged it

function currentIdentifier() {
  const m = location.pathname.match(/\/issue\/([A-Za-z0-9]+-\d+)/);
  return m ? m[1].toUpperCase() : null;
}

function fmtDuration(h, hoursPerDay, displayUnit) {
  if (h == null) return "-";
  const perDay = hoursPerDay || 8;
  const asDays = () => {
    const d = h / perDay;
    return `${d < 10 ? d.toFixed(1) : Math.round(d)}d`;
  };
  const asHours = () => {
    if (h < 1) return `${Math.round(h * 60)}m`;
    if (h < 10) return `${h.toFixed(1)}h`;
    return `${Math.round(h)}h`;
  };
  if (displayUnit === "days") return asDays();
  if (displayUnit === "hours") return asHours();
  return h >= perDay ? asDays() : asHours(); // "auto"
}

function ratioClass(ratio) {
  if (ratio == null) return "lel-neutral";
  if (ratio <= 1) return "lel-good";
  if (ratio <= 1.5) return "lel-warn";
  return "lel-bad";
}

function applyPos(el) {
  if (!panelPos) return;
  const maxL = Math.max(0, window.innerWidth - el.offsetWidth);
  const maxT = Math.max(0, window.innerHeight - el.offsetHeight);
  el.style.left = `${Math.min(Math.max(0, panelPos.left), maxL)}px`;
  el.style.top = `${Math.min(Math.max(0, panelPos.top), maxT)}px`;
  el.style.right = "auto";
  el.style.bottom = "auto";
}

function ensurePanel() {
  let el = document.getElementById(PANEL_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = PANEL_ID;
    document.body.appendChild(el);
  }
  applyPos(el);
  return el;
}

function removePanel() {
  document.getElementById(PANEL_ID)?.remove();
}

function attachDrag(el) {
  const head = el.querySelector(".lel-head");
  head.addEventListener("mousedown", (e) => {
    if (e.target.closest(".lel-toggle")) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const offX = e.clientX - rect.left;
    const offY = e.clientY - rect.top;
    const onMove = (ev) => {
      panelPos = { left: ev.clientX - offX, top: ev.clientY - offY };
      applyPos(el);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      if (panelPos) chrome.storage.local.set({ [POS_KEY]: panelPos });
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  });
}

function renderShell(bodyHtml) {
  const el = ensurePanel();
  el.className = collapsed ? "lel-collapsed" : "";
  el.innerHTML = `
    <div class="lel-head" title="Drag to move">
      <span class="lel-title">Estimate Lens</span>
      <button class="lel-toggle" title="Collapse">${collapsed ? "+" : "–"}</button>
    </div>
    <div class="lel-body">${bodyHtml}</div>
  `;
  el.querySelector(".lel-toggle").addEventListener("click", () => {
    collapsed = !collapsed;
    el.className = collapsed ? "lel-collapsed" : "";
    el.querySelector(".lel-toggle").textContent = collapsed ? "+" : "–";
  });
  attachDrag(el);
}

function renderLoading(identifier) {
  renderShell(`<div class="lel-muted"></div>`);
  // identifier is regex-constrained, but keep it out of innerHTML regardless.
  document.getElementById(PANEL_ID).querySelector(".lel-muted").textContent =
    `Analysing ${identifier}…`;
}

function renderError(resp) {
  renderShell(`<div class="lel-err"></div>`);
  const el = document.getElementById(PANEL_ID);
  // resp.message can originate from Linear API error text - never innerHTML it.
  el.querySelector(".lel-err").textContent = resp.message || "Something went wrong";
  if (resp.error === "no-key") {
    const btn = document.createElement("button");
    btn.className = "lel-link";
    btn.textContent = "Open options";
    btn.addEventListener("click", () => chrome.runtime.sendMessage({ type: "openOptions" }));
    el.querySelector(".lel-body").appendChild(btn);
  }
}

function renderResult(r) {
  const ratioTxt = r.ratio == null ? "no estimate" : `${Math.round(r.ratio * 100)}% of estimate`;
  const modeTxt = r.mode === "business" ? "business hrs" : "wall-clock";
  const fmt = (h) => fmtDuration(h, r.hoursPerDay, r.displayUnit);
  renderShell(`
    <div class="lel-row lel-badge ${ratioClass(r.ratio)}">
      <span>${ratioTxt}</span>
    </div>
    <div class="lel-grid">
      <div class="lel-k">Estimate</div>
      <div class="lel-v">${r.estimate == null ? "–" : r.estimate + " pts"} → ${fmt(r.expectedHours)} expected</div>
      <div class="lel-k">In Progress</div>
      <div class="lel-v">${fmt(r.progressHours)}</div>
      <div class="lel-k">In Review</div>
      <div class="lel-v">${fmt(r.reviewHours)}</div>
      <div class="lel-k">Active total</div>
      <div class="lel-v"><strong>${fmt(r.totalActiveHours)}</strong></div>
    </div>
    <div class="lel-foot">${r.completed ? "completed" : "in flight"} · ${modeTxt}</div>
  `);
}

function analyze(identifier) {
  renderLoading(identifier);
  chrome.runtime.sendMessage({ type: "analyze", identifier }, (resp) => {
    if (chrome.runtime.lastError) {
      renderError({ message: chrome.runtime.lastError.message });
      return;
    }
    if (!resp || resp.error) renderError(resp || { message: "No response" });
    else renderResult(resp.result);
  });
}

function tick() {
  const id = currentIdentifier();
  if (id === lastIdentifier) return;
  lastIdentifier = id;
  if (id) analyze(id);
  else removePanel();
}

chrome.storage.local.get(POS_KEY).then((stored) => {
  if (stored && stored[POS_KEY]) {
    panelPos = stored[POS_KEY];
    const el = document.getElementById(PANEL_ID);
    if (el) applyPos(el);
  }
});

setInterval(tick, 1000);
tick();
