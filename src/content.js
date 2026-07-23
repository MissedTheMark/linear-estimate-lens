// Runs on linear.app. Linear is a SPA, so we poll the URL for the current
// issue identifier and (re)render a floating panel whenever it changes.

const PANEL_ID = "lel-panel";
let lastIdentifier = null;
let collapsed = false;

function currentIdentifier() {
  const m = location.pathname.match(/\/issue\/([A-Za-z0-9]+-\d+)/);
  return m ? m[1].toUpperCase() : null;
}

function fmtDuration(h, hoursPerDay) {
  if (h == null) return "-";
  const perDay = hoursPerDay || 8;
  if (h >= perDay) {
    const d = h / perDay;
    return `${d < 10 ? d.toFixed(1) : Math.round(d)}d`;
  }
  if (h < 1) return `${Math.round(h * 60)}m`;
  if (h < 10) return `${h.toFixed(1)}h`;
  return `${Math.round(h)}h`;
}

function ratioClass(ratio) {
  if (ratio == null) return "lel-neutral";
  if (ratio <= 1) return "lel-good";
  if (ratio <= 1.5) return "lel-warn";
  return "lel-bad";
}

function ensurePanel() {
  let el = document.getElementById(PANEL_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = PANEL_ID;
    document.body.appendChild(el);
  }
  return el;
}

function removePanel() {
  document.getElementById(PANEL_ID)?.remove();
}

function renderShell(bodyHtml) {
  const el = ensurePanel();
  el.className = collapsed ? "lel-collapsed" : "";
  el.innerHTML = `
    <div class="lel-head">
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
}

function renderLoading(identifier) {
  renderShell(`<div class="lel-muted">Analysing ${identifier}…</div>`);
}

function renderError(resp) {
  const openOpts =
    resp.error === "no-key"
      ? `<button class="lel-link" id="lel-open-options">Open options</button>`
      : "";
  renderShell(`<div class="lel-err">${resp.message || "Something went wrong"}</div>${openOpts}`);
  document.getElementById("lel-open-options")?.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "openOptions" });
  });
}

function renderResult(r) {
  const ratioTxt = r.ratio == null ? "no estimate" : `${Math.round(r.ratio * 100)}% of estimate`;
  const modeTxt = r.mode === "business" ? "business hrs" : "wall-clock";
  const fmt = (h) => fmtDuration(h, r.hoursPerDay);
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

setInterval(tick, 1000);
tick();
