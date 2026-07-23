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

// ---------------------------------------------------------------------------
// Board indicators
//
// Linear virtualises its board, so only ~visible cards exist in the DOM at any
// time. We find issue cards by their /issue/ links (obfuscated class names are
// not reliable), batch the visible ones into a single bulk query per team, and
// render a dot + ratio at the card's bottom-right. Hovering fetches that one
// issue's full history for the precise breakdown. Everything is cached by
// identifier, so scrolling back never refetches.
// ---------------------------------------------------------------------------

const CARD_MARK = "data-lel-id";
const ISSUE_LINK = 'a[href*="/issue/"]';
const boardCache = new Map(); // identifier -> lite result (or {missing:true})
const pending = new Set(); // identifiers awaiting a batch fetch
let boardEnabled = true;
let io = null;
let mo = null;
let scanTimer = null;
let fetchTimer = null;

function onIssuePage() {
  return /\/issue\/[A-Za-z0-9]+-\d+/.test(location.pathname);
}

function idFromHref(href) {
  const m = href && href.match(/\/issue\/([A-Za-z0-9]+-\d+)/);
  return m ? m[1].toUpperCase() : null;
}

// Climb from the issue link to the outermost ancestor that still represents a
// single card (i.e. stop before an ancestor that contains other issue links).
function cardContainerFor(anchor) {
  let el = anchor;
  while (el.parentElement && el.parentElement !== document.body) {
    if (el.parentElement.querySelectorAll(ISSUE_LINK).length !== 1) break;
    el = el.parentElement;
  }
  return el;
}

function isInViewport(el) {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}

function boardRatioText(data) {
  return data.ratio == null ? "" : `${data.ratio.toFixed(1)}×`;
}

function renderBadge(card, id, data) {
  const existing = card.querySelector(":scope > .lel-board-badge");
  // Only badge issues we can actually compare (started + estimated).
  if (!data || data.missing || data.ratio == null) {
    existing?.remove();
    return;
  }
  const badge = existing || document.createElement("div");
  if (!existing) {
    badge.className = "lel-board-badge";
    attachBoardHover(badge, id);
    card.appendChild(badge);
  }
  badge.classList.remove("lel-good", "lel-warn", "lel-bad");
  badge.classList.add(ratioClass(data.ratio));
  const dot = document.createElement("span");
  dot.className = "lel-dot";
  const txt = document.createElement("span");
  txt.className = "lel-ratio";
  txt.textContent = boardRatioText(data);
  badge.replaceChildren(dot, txt);
}

function refresh(card, id) {
  if (boardCache.has(id)) {
    renderBadge(card, id, boardCache.get(id));
  } else if (isInViewport(card)) {
    pending.add(id);
    scheduleFetch();
  }
}

function scheduleFetch() {
  if (fetchTimer) return;
  fetchTimer = setTimeout(flushFetch, 200);
}

function flushFetch() {
  fetchTimer = null;
  const ids = [...pending];
  pending.clear();
  for (let i = 0; i < ids.length; i += 60) {
    const chunk = ids.slice(i, i + 60);
    chrome.runtime.sendMessage({ type: "analyzeBoard", identifiers: chunk }, (resp) => {
      if (chrome.runtime.lastError || !resp || resp.error) return; // stay silent on the board
      const results = resp.results || {};
      for (const id of chunk) boardCache.set(id, results[id] || { missing: true });
      renderAllVisible();
    });
  }
}

function renderAllVisible() {
  for (const card of document.querySelectorAll(`[${CARD_MARK}]`)) {
    const id = card.getAttribute(CARD_MARK);
    if (boardCache.has(id)) renderBadge(card, id, boardCache.get(id));
  }
}

function scanBoard() {
  scanTimer = null;
  if (!boardEnabled || onIssuePage() || !io) return;
  for (const anchor of document.querySelectorAll(ISSUE_LINK)) {
    const id = idFromHref(anchor.getAttribute("href"));
    if (!id) continue;
    const card = cardContainerFor(anchor);
    if (card.getAttribute(CARD_MARK) !== id) {
      card.setAttribute(CARD_MARK, id);
      if (getComputedStyle(card).position === "static") card.style.position = "relative";
      io.observe(card);
    }
    refresh(card, id);
  }
}

function scheduleScan() {
  if (scanTimer) return;
  scanTimer = setTimeout(scanBoard, 250);
}

// --- hover -> full breakdown tooltip ---
let tipEl = null;
let hoverTimer = null;

function tooltip() {
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.className = "lel-board-tip";
    tipEl.style.display = "none";
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

function positionTip(t, anchor) {
  const r = anchor.getBoundingClientRect();
  const tr = t.getBoundingClientRect();
  let top = r.top - tr.height - 8;
  if (top < 8) top = r.bottom + 8;
  let left = Math.min(r.right - tr.width, innerWidth - tr.width - 8);
  t.style.left = `${Math.max(8, left)}px`;
  t.style.top = `${top}px`;
}

function renderTip(t, r) {
  const fmt = (h) => fmtDuration(h, r.hoursPerDay, r.displayUnit);
  t.replaceChildren();
  const line = (k, v, strong) => {
    const row = document.createElement("div");
    row.className = "lel-tip-row";
    const kk = document.createElement("span");
    kk.className = "lel-tip-k";
    kk.textContent = k;
    const vv = document.createElement("span");
    vv.className = "lel-tip-v";
    if (strong) vv.style.fontWeight = "600";
    vv.textContent = v;
    row.append(kk, vv);
    return row;
  };
  const head = document.createElement("div");
  head.className = "lel-tip-head";
  head.textContent = r.identifier;
  const ratio = document.createElement("div");
  ratio.className = `lel-tip-badge ${ratioClass(r.ratio)}`;
  ratio.textContent = r.ratio == null ? "no estimate" : `${Math.round(r.ratio * 100)}% of estimate`;
  t.append(head, ratio);
  t.append(
    line("Estimate", r.estimate == null ? "–" : `${r.estimate} pts → ${fmt(r.expectedHours)}`),
    line("In Progress", fmt(r.progressHours)),
    line("In Review", fmt(r.reviewHours)),
    line("Active total", fmt(r.totalActiveHours), true)
  );
}

function attachBoardHover(badge, id) {
  badge.addEventListener("mouseenter", () => {
    hoverTimer = setTimeout(() => {
      const t = tooltip();
      t.style.display = "block";
      t.textContent = "Loading…";
      positionTip(t, badge);
      chrome.runtime.sendMessage({ type: "analyze", identifier: id }, (resp) => {
        if (t.style.display === "none") return; // moved away already
        if (chrome.runtime.lastError || !resp || resp.error) {
          t.textContent = resp?.message || "Unavailable";
          return;
        }
        renderTip(t, resp.result);
        positionTip(t, badge);
      });
    }, 300);
  });
  badge.addEventListener("mouseleave", () => {
    clearTimeout(hoverTimer);
    if (tipEl) tipEl.style.display = "none";
  });
}

function initBoard() {
  if (io) {
    scheduleScan();
    return;
  }
  io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) refresh(e.target, e.target.getAttribute(CARD_MARK));
      }
    },
    { rootMargin: "120px" }
  );
  mo = new MutationObserver(scheduleScan);
  mo.observe(document.body, { childList: true, subtree: true });
  scheduleScan();
}

function teardownBoard() {
  mo?.disconnect();
  io?.disconnect();
  io = null;
  mo = null;
  document.querySelectorAll(".lel-board-badge").forEach((b) => b.remove());
  document.querySelectorAll(`[${CARD_MARK}]`).forEach((c) => c.removeAttribute(CARD_MARK));
  if (tipEl) tipEl.style.display = "none";
}

function applyBoardConfig(cfg) {
  boardEnabled = (cfg || {}).boardIndicators !== false;
  if (boardEnabled) initBoard();
  else teardownBoard();
}

chrome.storage.local.get(POS_KEY).then((stored) => {
  if (stored && stored[POS_KEY]) {
    panelPos = stored[POS_KEY];
    const el = document.getElementById(PANEL_ID);
    if (el) applyPos(el);
  }
});

chrome.storage.local.get("lelConfig").then((s) => applyBoardConfig(s.lelConfig));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.lelConfig) applyBoardConfig(changes.lelConfig.newValue);
});

setInterval(tick, 1000);
tick();
