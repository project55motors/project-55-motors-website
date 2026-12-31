/*************************************************
 * Project 55 Motors – Admin Dashboard
 * STOCK + ANALYTICS (KV)
 *************************************************/

const API = "/api";

/* ---------- DOM ---------- */

const table = document.getElementById("stockTable");
const loginModal = document.getElementById("loginModal");
const dashboard = document.getElementById("dashboard");
const logoutBtn = document.getElementById("logoutBtn");
const adminHomeLogo = document.getElementById("adminHomeLogo");

const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");

const loginBtn = document.getElementById("loginBtn");
const adminTabs = document.getElementById("adminTabs");
const refreshStockBtn = document.getElementById("refreshStockBtn");
const addCarBtn = document.getElementById("addCarBtn");

const stockFilters = document.getElementById("stockFilters");
const stockMobileFilter = document.getElementById("stockMobileFilter");
const stockMobileSearch = document.getElementById("stockMobileSearch");
const stockMobileList = document.getElementById("stockMobileList");
const stockMobileTitle = document.getElementById("stockMobileTitle");
const stockMobileFeedback = document.getElementById("stockMobileFeedback");
const stockMobileLayout = window.matchMedia("(max-width: 960px)");
let stockMobileId = null;
let stockMobileScroll = 0;
let stockMobileFeedbackTimer;

const stockView = document.getElementById("stockView");
const analyticsView = document.getElementById("analyticsView");

const analyticsRange = document.getElementById("analyticsRange");
const refreshAnalyticsBtn = document.getElementById("refreshAnalyticsBtn");
const exportAnalyticsBtn = document.getElementById("exportAnalyticsBtn");

// Settings (Sold vehicles)
const settingsView = document.getElementById("settingsView");
const reloadSettingsBtn = document.getElementById("reloadSettingsBtn");
const soldShowToggle = document.getElementById("soldShowToggle");
const soldKeepDays = document.getElementById("soldKeepDays");
const saveSoldSettingsBtn = document.getElementById("saveSoldSettingsBtn");
const soldSettingsNote = document.getElementById("soldSettingsNote");

const kpiTotal = document.getElementById("kpiTotal");
const kpiMeta = document.getElementById("kpiMeta");
const topPagesEl = document.getElementById("topPages");
const topCountriesEl = document.getElementById("topCountries");
const topEventsEl = document.getElementById("topEvents");
const dailyViewsEl = document.getElementById("dailyViews");

const topCarsEl = document.getElementById("topCars");
const topReferrersEl = document.getElementById("topReferrers");

const viewsChart = document.getElementById("viewsChart");
const viewsChartMeta = document.getElementById("viewsChartMeta");
const topPagesChart = document.getElementById("topPagesChart");
const topCountriesChart = document.getElementById("topCountriesChart");

/* Expandable editor overlay (admin-only) */
const descOverlay = document.getElementById("descOverlay");
const descTitle = document.getElementById("descTitle");
const descTextarea = document.getElementById("descTextarea");
const descCount = document.getElementById("descCount");
const descCloseBtn = document.getElementById("descCloseBtn");
const descCancelBtn = document.getElementById("descCancelBtn");
const descSaveBtn = document.getElementById("descSaveBtn");

/* AI review modal */
const aiReviewOverlay = document.getElementById("aiReviewOverlay");
const aiReviewTitle = document.getElementById("aiReviewTitle");
const aiReviewSubtitle = document.getElementById("aiReviewSubtitle");
const aiReviewCloseBtn = document.getElementById("aiReviewCloseBtn");
const aiReviewCancelBtn = document.getElementById("aiReviewCancelBtn");
const aiApproveBtn = document.getElementById("aiApproveBtn");
const aiCopyCazooBtn = document.getElementById("aiCopyCazooBtn");
const aiCopyFacebookBtn = document.getElementById("aiCopyFacebookBtn");
const aiReviewFull = document.getElementById("aiReviewFull");
const aiReviewShort = document.getElementById("aiReviewShort");
const aiReviewRisk = document.getElementById("aiReviewRisk");
const aiReviewCazoo = document.getElementById("aiReviewCazoo");
const aiReviewFacebook = document.getElementById("aiReviewFacebook");
const aiFullCount = document.getElementById("aiFullCount");

let activeDescTarget = null; // table textarea currently being edited
let activeAiReviewId = null;
let activeAiReviewCar = null;

let lastCars = [];
let lastAnalytics = null;
let lastEvents = null;

let newCarDraft = null; // in-table draft row for creating a new vehicle

let stockFilter = localStorage.getItem("p55_admin_stockFilter") || "All";

/* ---------- HELPERS ---------- */

/* ---------- Expandable editor overlay ---------- */

function setDescOverlayOpen(open) {
  if (!descOverlay) return;
  descOverlay.style.display = open ? "flex" : "none";
  descOverlay.setAttribute("aria-hidden", open ? "false" : "true");
  document.body.classList.toggle("admin-modal-open", !!open);
}

function updateDescCount() {
  if (!descTextarea || !descCount) return;
  const n = descTextarea.value.length;
  descCount.textContent = `${fmt.format(n)} character${n === 1 ? "" : "s"}`;
}

function openDescEditor(targetTextarea, title) {
  if (!descOverlay || !descTextarea) return;

  activeDescTarget = targetTextarea;
  if (descTitle) descTitle.textContent = title || "Edit description";

  descTextarea.value = targetTextarea?.value ?? "";
  updateDescCount();

  setDescOverlayOpen(true);

  setTimeout(() => {
    descTextarea.focus();
    const end = descTextarea.value.length;
    descTextarea.setSelectionRange(end, end);
  }, 0);
}

function closeDescEditor(apply) {
  if (!descOverlay) return;

  if (apply && activeDescTarget && descTextarea) {
    activeDescTarget.value = descTextarea.value;
    activeDescTarget.dispatchEvent(new Event("input", { bubbles: true }));
  }

  activeDescTarget = null;
  setDescOverlayOpen(false);
}

descTextarea?.addEventListener("input", updateDescCount);
descSaveBtn?.addEventListener("click", () => closeDescEditor(true));
descCancelBtn?.addEventListener("click", () => closeDescEditor(false));
descCloseBtn?.addEventListener("click", () => closeDescEditor(false));

descOverlay?.addEventListener("click", (e) => {
  if (e.target === descOverlay) closeDescEditor(false);
});

document.addEventListener("keydown", (e) => {
  if (!descOverlay || descOverlay.style.display !== "flex") return;

  if (e.key === "Escape") {
    e.preventDefault();
    closeDescEditor(false);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    closeDescEditor(true);
  }
});

/* ---------- AI review modal ---------- */

function setAiReviewOpen(open) {
  if (!aiReviewOverlay) return;
  aiReviewOverlay.style.display = open ? "flex" : "none";
  aiReviewOverlay.setAttribute("aria-hidden", open ? "false" : "true");
  document.body.classList.toggle("admin-modal-open", !!open || descOverlay?.style.display === "flex");
}

function updateAiFullCount() {
  if (!aiReviewFull || !aiFullCount) return;
  const n = aiReviewFull.value.length;
  aiFullCount.textContent = `${fmt.format(n)} character${n === 1 ? "" : "s"}`;
}

function openAiReview(id, data = {}) {
  const car = (lastCars || []).find(c => c.id === id) || {};
  activeAiReviewId = id;
  activeAiReviewCar = car;
  if (aiReviewTitle) aiReviewTitle.textContent = `AI Review${car.Registration ? ` · ${car.Registration}` : ""}`;
  if (aiReviewSubtitle) aiReviewSubtitle.textContent = car.Make_Model || "Review and edit the AI advert before approving it into the live website fields.";
  if (aiReviewFull) aiReviewFull.value = data.AI_Website_Full_Description || car.AI_Website_Full_Description || "";
  if (aiReviewShort) aiReviewShort.value = data.AI_Website_Short_Description || car.AI_Website_Short_Description || "";
  if (aiReviewRisk) aiReviewRisk.value = data.AI_Risk_Notes || car.AI_Risk_Notes || "";
  if (aiReviewCazoo) aiReviewCazoo.value = data.AI_Motors_Description || car.AI_Motors_Description || "";
  if (aiReviewFacebook) aiReviewFacebook.value = data.AI_Facebook_Post || car.AI_Facebook_Post || "";
  updateAiFullCount();
  setAiReviewOpen(true);
  setTimeout(() => aiReviewFull?.focus(), 0);
}

function closeAiReview() {
  activeAiReviewId = null;
  activeAiReviewCar = null;
  setAiReviewOpen(false);
}

async function copyTextToClipboard(text) {
  const value = String(text || "").trim();
  if (!value) return false;
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return true;
  }
  const ta = document.createElement("textarea");
  ta.value = value;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  return ok;
}

async function approveAiFromReview() {
  if (!activeAiReviewId) return;
  const shortDescription = aiReviewShort?.value?.trim() || "";
  const fullDescription = aiReviewFull?.value?.trim() || "";
  if (!shortDescription && !fullDescription) {
    alert("There is no AI website description to approve.");
    return;
  }
  const ok = confirm("Approve this AI advert into the live website description fields?");
  if (!ok) return;
  aiApproveBtn.disabled = true;
  aiApproveBtn.dataset.prevText = aiApproveBtn.textContent;
  aiApproveBtn.textContent = "Approving…";
  try {
    const res = await fetch(`/api/ai/approve/${encodeURIComponent(activeAiReviewId)}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ short_description: shortDescription, full_description: fullDescription })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) {
      alert(`Approve failed: ${out.error || "Unknown error"}`);
      return;
    }
    updateLocalCar(activeAiReviewId, {
      ...(out.approved || {}),
      Short_Description: shortDescription,
      Full_Description: fullDescription,
      AI_Website_Short_Description: shortDescription,
      AI_Website_Full_Description: fullDescription,
      AI_Approved: true
    });
    refreshPublicStockCache();
    closeAiReview();
    renderStockTable();
    alert("AI advert approved and copied into the live website fields.");
  } catch (err) {
    console.error(err);
    alert("Approve failed due to a network error.");
  } finally {
    aiApproveBtn.disabled = false;
    if (aiApproveBtn.dataset.prevText) {
      aiApproveBtn.textContent = aiApproveBtn.dataset.prevText;
      delete aiApproveBtn.dataset.prevText;
    }
  }
}

aiReviewFull?.addEventListener("input", updateAiFullCount);
aiReviewCloseBtn?.addEventListener("click", closeAiReview);
aiReviewCancelBtn?.addEventListener("click", closeAiReview);
aiApproveBtn?.addEventListener("click", approveAiFromReview);
aiCopyCazooBtn?.addEventListener("click", async () => {
  const ok = await copyTextToClipboard(aiReviewCazoo?.value || "");
  alert(ok ? "Cazoo description copied." : "Cazoo description is empty.");
});
aiCopyFacebookBtn?.addEventListener("click", async () => {
  const ok = await copyTextToClipboard(aiReviewFacebook?.value || "");
  alert(ok ? "Facebook post copied." : "Facebook post is empty.");
});
aiReviewOverlay?.addEventListener("click", (e) => {
  if (e.target === aiReviewOverlay) closeAiReview();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && aiReviewOverlay?.style.display === "flex") {
    e.preventDefault();
    closeAiReview();
  }
});

const num = v => (v === "" || v === null ? null : Number(v));
const txt = v => (v === "" ? null : v.trim());

const fuelOptions = ["Petrol", "Diesel", "Hybrid", "Electric"];
const transmissionOptions = ["Manual", "Automatic", "Semi-automatic"];
const statusOptions = ["Reserved", "Available", "In_prep", "Arriving_soon", "Sold", "Inactive", "Hidden"];

const fmt = new Intl.NumberFormat("en-GB");

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function toISODate(val) {
  const s = String(val || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";

  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/* ---------- CHART HELPERS (NO LIBS) ---------- */

function debounce(fn, ms = 150) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function bodyColor(alpha = 1) {
  const c = getComputedStyle(document.body).color || "rgb(255,255,255)";
  if (alpha >= 0.999) return c;
  const m = c.match(/\d+/g);
  if (!m || m.length < 3) return c;
  return `rgba(${m[0]}, ${m[1]}, ${m[2]}, ${alpha})`;
}

function prepareCanvas(canvas) {
  if (!canvas) return null;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, canvas.clientWidth || canvas.width || 1);
  const h = Math.max(1, canvas.clientHeight || canvas.height || 1);

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.font = "12px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  return { ctx, w, h };
}

function drawEmpty(canvas, message) {
  const p = prepareCanvas(canvas);
  if (!p) return;

  const { ctx, w, h } = p;
  ctx.fillStyle = bodyColor(0.65);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(message, w / 2, h / 2);
}

function drawLineChart(canvas, series, opts = {}) {
  if (!canvas) return;

  const p = prepareCanvas(canvas);
  if (!p) return;

  const { ctx, w, h } = p;
  const data = Array.isArray(series) ? series : [];
  if (data.length < 2) return drawEmpty(canvas, "Not enough data yet.");

  const padL = 42, padR = 12, padT = 10, padB = 26;
  const iw = Math.max(1, w - padL - padR);
  const ih = Math.max(1, h - padT - padB);

  const vals = data.map(d => Number(d.value || 0));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1, max - min);

  const xAt = (i) => padL + (iw * (i / (data.length - 1)));
  const yAt = (v) => padT + ih - (ih * ((v - min) / span));

  // grid
  ctx.strokeStyle = bodyColor(0.12);
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (ih * (i / 4));
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
  }

  // line
  ctx.strokeStyle = bodyColor(0.85);
  ctx.lineWidth = 2;
  ctx.beginPath();
  data.forEach((d, i) => {
    const x = xAt(i);
    const y = yAt(Number(d.value || 0));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // y labels
  ctx.fillStyle = bodyColor(0.70);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 4; i++) {
    const v = max - (span * (i / 4));
    const y = padT + (ih * (i / 4));
    ctx.fillText(fmt.format(Math.round(v)), padL - 8, y);
  }

  // x labels (first/last)
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(String(data[0].label || ""), padL, padT + ih + 8);
  ctx.textAlign = "right";
  ctx.fillText(String(data[data.length - 1].label || ""), w - padR, padT + ih + 8);
}

function drawBarChart(canvas, items) {
  if (!canvas) return;
  const p = prepareCanvas(canvas);
  if (!p) return;

  const { ctx, w, h } = p;
  const data = Array.isArray(items) ? items.slice(0, 8) : [];
  if (!data.length) return drawEmpty(canvas, "No data yet.");

  const padL = 110, padR = 12, padT = 8, padB = 16;
  const iw = Math.max(1, w - padL - padR);
  const ih = Math.max(1, h - padT - padB);

  const max = Math.max(...data.map(d => Number(d.value || 0)), 1);

  const rowH = ih / data.length;

  ctx.font = "12px system-ui, -apple-system, Segoe UI, Roboto, Arial";

  data.forEach((d, i) => {
    const y = padT + (i * rowH) + rowH * 0.15;
    const bh = rowH * 0.7;

    const v = Number(d.value || 0);
    const bw = (iw * (v / max));

    // label
    ctx.fillStyle = bodyColor(0.75);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(String(d.label || ""), padL - 10, y + bh / 2);

    // bar
    ctx.fillStyle = bodyColor(0.25);
    ctx.fillRect(padL, y, iw, bh);

    ctx.fillStyle = bodyColor(0.85);
    ctx.fillRect(padL, y, bw, bh);

    // value
    ctx.fillStyle = bodyColor(0.90);
    ctx.textAlign = "left";
    ctx.fillText(fmt.format(v), padL + bw + 8, y + bh / 2);
  });
}

/* ---------- TOP VEHICLES DERIVATION ---------- */

function deriveTopCarsFromPages(pages, stock) {
  const list = Array.isArray(pages) ? pages : [];
  const map = new Map();

  for (const p of list) {
    const raw = p?.key || "";
    const count = Number(p?.count || 0);
    if (!raw || !count) continue;

    let u;
    try {
      u = new URL(raw, location.origin);
    } catch {
      continue;
    }

    const path = (u.pathname || "").toLowerCase();

    const looksLikeVehicle =
      path.includes("vehicle") ||
      path.includes("car") ||
      path.includes("stock");

    if (!looksLikeVehicle) continue;

    const id =
      u.searchParams.get("id") ||
      u.searchParams.get("car") ||
      u.searchParams.get("record") ||
      "";

    if (!id) continue;

    const car = stock.find(c => c.id === id);
    const label = car
      ? `${car.Make_Model || "Vehicle"} • ${car.Registration || "—"}`
      : `Vehicle • ${id}`;

    map.set(label, (map.get(label) || 0) + count);
  }

  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .slice(0, 10);
}

function setActiveTab(view) {
  document.querySelectorAll(".admin-tab").forEach(b => {
    b.classList.toggle("is-active", b.dataset.view === view);
  });

  document.getElementById("vatStockView").style.display = view === "stockbook" ? "block" : "none";
  stockView.style.display = view === "stock" ? "block" : "none";
  analyticsView.style.display = view === "analytics" ? "block" : "none";
  if (settingsView) settingsView.style.display = view === "settings" ? "block" : "none";
}

/* ---------- PUBLIC STOCK CACHE REFRESH ---------- */

let publicStockRefresh = null;
let publicStockRefreshPending = false;

function requestPublicStockRefresh() {
  return fetch(`${API}/stock/refresh`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    signal: window.AbortSignal?.timeout?.(10000)
  });
}

function refreshPublicStockCache({ delayMs = 2500 } = {}) {
  publicStockRefreshPending = true;
  if (publicStockRefresh) return publicStockRefresh;

  const note = document.getElementById("publicStockRefreshNote");
  publicStockRefresh = (async () => {
    try {
      while (publicStockRefreshPending) {
        // Batch nearby edits and queue another refresh if an edit arrives while one runs.
        await new Promise(resolve => setTimeout(resolve, Math.max(0, Number(delayMs) || 0)));
        publicStockRefreshPending = false;

        try {
          let response = await requestPublicStockRefresh();
          if (response.status === 429) {
            const retryAfter = Number(response.headers.get("Retry-After"));
            if (retryAfter > 0 && retryAfter <= 5) {
              await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
              // The retry also covers any edits saved while we waited.
              publicStockRefreshPending = false;
              response = await requestPublicStockRefresh();
            }
          }

          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          if (note) note.textContent = "";
        } catch (err) {
          if (note) note.textContent = "The public stock refresh could not finish. The website may take longer to show recent edits.";
          console.warn("Public stock refresh failed", err);
        }
      }
    } finally {
      publicStockRefresh = null;
    }
  })();

  return publicStockRefresh;
}

/* ---------- AUTH ---------- */

async function checkLogin() {
  try {
    const r = await fetch(`${API}/login-check`, { credentials: "include" });
    const j = await r.json();
    j.loggedIn ? showDashboard() : showLogin();
  } catch {
    showLogin();
  }
}

async function login() {
  const r = await fetch(`${API}/login`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: usernameInput.value.trim(),
      password: passwordInput.value
    })
  });

  if (!r.ok) return alert("Login failed");
  showDashboard();
}

async function logout() {
  await fetch(`${API}/logout`, {
    method: "POST",
    credentials: "include"
  });
  location.reload();
}

logoutBtn.onclick = logout;
loginBtn.onclick = login;

// Logo: request a stock refresh before returning to the public site.
if (adminHomeLogo) {
  adminHomeLogo.addEventListener("click", async (e) => {
    e.preventDefault();
    try { await refreshPublicStockCache(); } catch (err) {}
    window.location.href = "/";
  });
}

/* ---------- UI ---------- */

function showLogin() {
  loginModal.style.display = "block";
  dashboard.style.display = "none";
  logoutBtn.style.display = "none";
  adminTabs.style.display = "none";
}

function showDashboard() {
  loginModal.style.display = "none";
  dashboard.style.display = "block";
  logoutBtn.style.display = "inline-block";
  adminTabs.style.display = "flex";

  setActiveTab("stock");
  syncStockFilterUI();
  loadStock();
}

/* ---------- NAV (TABS) ---------- */

adminTabs?.addEventListener("click", (e) => {
  const btn = e.target.closest(".admin-tab");
  if (!btn) return;

  const view = btn.dataset.view;
  setActiveTab(view);

  if (view === "analytics") loadAnalytics();
  if (view === "settings") loadSoldSettings();
  if (view === "stockbook") loadVatStock();
});

refreshStockBtn?.addEventListener("click", () => loadStock());

addCarBtn?.addEventListener("click", () => documentAssistant('purchase',true));

refreshAnalyticsBtn?.addEventListener("click", () => loadAnalytics());
exportAnalyticsBtn?.addEventListener("click", () => exportAnalyticsCsv());
analyticsRange?.addEventListener("change", () => loadAnalytics());

reloadSettingsBtn?.addEventListener("click", () => loadSoldSettings());


function exportAnalyticsCsv() {
  if (!lastAnalytics?.payload?.ok) {
    alert("Load analytics first, then export.");
    return;
  }
  const days = lastAnalytics.days || 30;
  const a = lastAnalytics.payload;

  const lines = [];
  const add = (row) => lines.push(row.map(v => {
    const s = String(v ?? "");
    // CSV escape
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }).join(","));

  add(["Project 55 Motors — Analytics export"]);
  add([`Range (days)`, days]);
  add([`Generated (UTC)`, new Date(a.generatedAt || Date.now()).toUTCString()]);
  add([]);

  add(["KPI", "Value"]);
  add(["Total views", a.total || 0]);
  add([]);

  const dumpList = (title, items) => {
    add([title]);
    add(["Key", "Count"]);
    (items || []).forEach(i => add([i.key, i.count || 0]));
    add([]);
  };

  dumpList("Top pages", a.topPages);
  dumpList("Top countries", a.topCountries);
  dumpList("Top referrers", a.topReferrers);
  dumpList("Top vehicles", a.topCars);

  if (lastEvents?.ok) dumpList("Lead actions", lastEvents.topEvents);

  add(["Daily views"]);
  add(["Date (UTC)", "Views"]);
  (a.daily || []).forEach(d => add([d.date, d.count || 0]));

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const aTag = document.createElement("a");
  aTag.href = url;
  aTag.download = `p55-analytics-${days}d.csv`;
  document.body.appendChild(aTag);
  aTag.click();
  aTag.remove();
  URL.revokeObjectURL(url);
}

saveSoldSettingsBtn?.addEventListener("click", () => saveSoldSettings());

/* ---------- STOCK FILTERS ---------- */

function normaliseStatus(s) {
  const raw = String(s ?? "").trim();
  if (!raw) return "Hidden";

  const v = raw.toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]+/g, "");
  if (v === "available") return "Available";
  if (v === "sold") return "Sold";
  if (v === "inactive") return "Inactive";
  if (v === "hidden") return "Hidden";
  if (v === "prep" || v === "in_prep" || v === "inprep") return "In_prep";
  if (v === "arriving_soon" || v === "arrivingsoon") return "Arriving_soon";

  // Pass through any future statuses you add in Airtable.
  return raw;
}

function setStockFilter(next) {
  stockFilter = next || "All";
  localStorage.setItem("p55_admin_stockFilter", stockFilter);
  syncStockFilterUI();
  renderStockTable();
}

function syncStockFilterUI() {
  if (!stockFilters) return;

  stockFilters.querySelectorAll("button[data-filter]").forEach(btn => {
    const f = btn.getAttribute("data-filter") || "All";
    const active = f === stockFilter;

    btn.classList.toggle("primary", active);
    btn.classList.toggle("ghost", !active);
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  if (stockMobileFilter) stockMobileFilter.value = stockFilter;
}

stockFilters?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-filter]");
  if (!btn) return;
  setStockFilter(btn.getAttribute("data-filter") || "All");
});

if (stockMobileFilter) {
  for (const button of stockFilters.querySelectorAll("button[data-filter]")) {
    const label = button.dataset.filter === "All" ? "All statuses" : button.textContent.trim();
    stockMobileFilter.add(new Option(label, button.dataset.filter));
  }
  stockMobileFilter.addEventListener("change", () => setStockFilter(stockMobileFilter.value));
}
stockMobileSearch?.addEventListener("input", () => renderMobileStockList(filteredCars()));

function stockStatusLabel(status) {
  if (status === "In_prep") return "In Prep";
  if (status === "Arriving_soon") return "Arriving Soon";
  return status;
}

function renderMobileStockList(cars) {
  if (!stockMobileList) return;
  const search = stockMobileSearch.value.trim().toLowerCase().replace(/\s+/g, "");
  const matches = cars.filter(car => [car.Make_Model, car.Registration, car.VIN ?? car.VIN_number ?? car["VIN number"] ?? car["VIN Number"]]
    .some(value => String(value ?? "").toLowerCase().replace(/\s+/g, "").includes(search)));
  document.getElementById("stockMobileCount").textContent = `${matches.length} ${matches.length === 1 ? "vehicle" : "vehicles"}`;
  stockMobileList.innerHTML = matches.map(car => {
    const status = normaliseStatus(car.Status);
    const image = car.Photos?.[0]?.url;
    const price = car.Price == null || car.Price === "" ? "" : `£${fmt.format(car.Price)}`;
    const meta = [car.Registration, price].filter(Boolean).join(" · ");
    return `<button type="button" class="stock-mobile-card" data-id="${escapeHtml(car.id)}">
      <span class="stock-mobile-card-photo" aria-hidden="true">${image ? `<img src="${escapeHtml(image)}" alt="" loading="lazy">` : ""}</span>
      <span class="stock-mobile-card-body">
        <span class="stock-mobile-card-name">${escapeHtml(car.Make_Model || "Vehicle")}</span>
        ${meta ? `<span class="stock-mobile-card-meta">${escapeHtml(meta)}</span>` : ""}
        <span class="stock-mobile-status" data-status="${escapeHtml(status)}">${escapeHtml(stockStatusLabel(status))}</span>
      </span>
      <span class="stock-mobile-card-chevron" aria-hidden="true">›</span>
    </button>`;
  }).join("") || '<p class="stock-mobile-empty">No vehicles match your search and status filter.</p>';
}

function stockRow(id) {
  return Array.from(table.rows).find(row => row.dataset.id === id);
}

function stockMobileEdits(row) {
  const edits = new Map();
  if (!row?.dataset.unsavedPurchaseEdits) return edits;
  for (const control of row.querySelectorAll("input, textarea, select")) {
    const initial = control instanceof HTMLSelectElement
      ? Array.from(control.options).find(option => option.defaultSelected)?.value ?? control.options[0]?.value
      : control.defaultValue;
    if (initial !== control.value) edits.set(control.closest("td").classList[0], control.value);
  }
  return edits;
}

function showMobileStockRow(row, car) {
  if (!row || !car) return;
  row.classList.add("stock-mobile-selected");
  stockView.classList.add("stock-mobile-editing");
  stockMobileTitle.textContent = car.Make_Model || "Vehicle";
  document.getElementById("stockMobileMeta").textContent = car.Registration || "";
  const status = normaliseStatus(car.Status);
  const badge = document.getElementById("stockMobileStatus");
  badge.dataset.status = status;
  badge.textContent = stockStatusLabel(status);

  if (row.querySelector(".stock-mobile-field-label")) return;
  const headings = Array.from(table.closest("table").tHead.rows[0].cells);
  const sections = new Map([
    ["col-make", "Vehicle identity"],
    ["col-price", "Pricing and specifications"],
    ["col-status", "Listing"],
  ]);
  for (const cell of row.cells) {
    const control = cell.querySelector("input, textarea, select");
    if (!control) continue;
    const column = cell.classList[0];
    const label = document.createElement("label");
    const heading = headings.find(element => element.classList.contains(column));
    label.className = "stock-mobile-field-label";
    label.textContent = heading.textContent.trim();
    control.id = `stock-${car.id}-${column}`;
    label.htmlFor = control.id;
    control.setAttribute("aria-label", label.textContent);
    cell.prepend(label);
    if (sections.has(column)) {
      const title = document.createElement("h3");
      title.className = "stock-mobile-section-label";
      title.textContent = sections.get(column);
      cell.prepend(title);
    }
    if (["col-registration", "col-vin"].includes(column)) {
      control.autocapitalize = "characters";
      control.autocomplete = "off";
      control.spellcheck = false;
    }
    if (["col-price", "col-engine", "col-mileage"].includes(column)) {
      control.inputMode = column === "col-mileage" ? "numeric" : "decimal";
    }
  }
}

stockMobileList?.addEventListener("click", event => {
  const card = event.target.closest("button[data-id]");
  if (!card) return;
  stockMobileId = card.dataset.id;
  stockMobileScroll = window.scrollY;
  showMobileStockRow(stockRow(stockMobileId), lastCars.find(car => car.id === stockMobileId));
  clearMobileStockFeedback();
  window.scrollTo(0, 0);
  stockMobileTitle.focus({ preventScroll: true });
});

document.getElementById("stockMobileBack")?.addEventListener("click", () => {
  const row = stockRow(stockMobileId);
  if (row?.querySelector(".stock-row-primary:disabled")) return;
  if (stockMobileEdits(row).size && !confirm("Discard your unsaved vehicle changes?")) return;
  const id = stockMobileId;
  stockMobileId = null;
  clearMobileStockFeedback();
  renderStockTable();
  const card = Array.from(stockMobileList.querySelectorAll("button[data-id]")).find(button => button.dataset.id === id);
  (card || stockMobileSearch).focus({ preventScroll: true });
  window.scrollTo(0, stockMobileScroll);
});

function clearMobileStockFeedback() {
  window.clearTimeout(stockMobileFeedbackTimer);
  if (stockMobileFeedback) stockMobileFeedback.textContent = "";
}

table?.addEventListener("click", event => {
  const trigger = event.target.closest(".stock-mobile-actions");
  if (!trigger) return;
  const cell = trigger.closest("td");
  const dialog = cell.querySelector(".stock-action-dialog");
  const secondary = cell.querySelector(".stock-row-secondary");
  const close = dialog.querySelector(".stock-action-dialog-close");
  dialog.append(secondary);
  for (const button of secondary.querySelectorAll("[data-mobile-label]")) {
    button.dataset.desktopLabel = button.textContent;
    button.textContent = button.dataset.mobileLabel;
  }
  dialog.addEventListener("close", () => {
    trigger.after(secondary);
    for (const button of secondary.querySelectorAll("[data-desktop-label]")) {
      if (button.disabled && button.dataset.prevText) button.dataset.prevText = button.dataset.desktopLabel;
      else button.textContent = button.dataset.desktopLabel;
      delete button.dataset.desktopLabel;
    }
  }, { once: true });
  dialog.showModal();
  close.focus();
});

stockMobileLayout.addEventListener("change", event => {
  if (!event.matches) table.querySelector(".stock-action-dialog[open]")?.close();
});

if (window.visualViewport) {
  const updateStockKeyboard = () => {
    const editingField = document.activeElement?.matches(".stock-mobile-selected input, .stock-mobile-selected textarea");
    stockView.classList.toggle("stock-mobile-keyboard", editingField && window.innerHeight - window.visualViewport.height > 120);
  };
  window.visualViewport.addEventListener("resize", updateStockKeyboard);
  table?.addEventListener("focusout", () => requestAnimationFrame(updateStockKeyboard));
}

function filteredCars() {
  const cars = Array.isArray(lastCars) ? lastCars : [];
  if (!stockFilter || stockFilter === "All") return cars;

  return cars.filter(c => normaliseStatus(c.Status) === stockFilter);
}

function updateLocalCar(id, patch) {
  const idx = (lastCars || []).findIndex(c => c.id === id);
  if (idx >= 0) lastCars[idx] = { ...lastCars[idx], ...patch };
}

function setRowBusy(btn, busy, labelWhileBusy = "Working…") {
  if (!btn) return;
  const group = btn.closest("td") || btn.parentElement;

  if (group) {
    group.querySelectorAll("button").forEach(b => (b.disabled = !!busy));
  } else {
    btn.disabled = !!busy;
  }

  if (busy) {
    btn.dataset.prevText = btn.textContent;
    btn.textContent = labelWhileBusy;
  } else if (btn.dataset.prevText) {
    btn.textContent = btn.dataset.prevText;
    delete btn.dataset.prevText;
  }
}

async function quickStatusUpdate(id, nextStatus, btn) {
  if (normaliseStatus(nextStatus) === 'Sold') return markSold(id, btn);
  setRowBusy(btn, true);

  try {
    const res = await fetch(`/api/update/${id}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ Status: nextStatus })
    });

    const out = await res.json().catch(() => ({}));

    if (!res.ok) {
      alert(`Update failed: ${out.error || "Unknown error"}`);
      return false;
    }

    updateLocalCar(id, { Status: nextStatus });
    // Schedule a refresh of public stock.
    refreshPublicStockCache();
    renderStockTable();
    return true;
  } catch (err) {
    console.error(err);
    alert("Update failed due to a network error.");
    return false;
  } finally {
    setRowBusy(btn, false);
  }
}

async function markSold(id, btn) {
  try {
    const tr=table?.querySelector(`tr[data-id="${id}"]`);
    return openVat(id,tr?collectFieldsFromRow(tr):{},'Sale');
  } catch(e) { alert(e.message); }
}

function markAvailable(id, btn) {
  return quickStatusUpdate(id, "Available", btn);
}

function markInactive(id, btn) {
  return quickStatusUpdate(id, "Inactive", btn);
}

// Open the per-car PDI form (stored in /admin/pdi-master.html in your repo)
function openPdi(id) {
  if (!id) return;
  window.open(`/admin/pdi-master.html?id=${encodeURIComponent(id)}`, "_blank", "noopener");
}

// Expose for inline onclick handlers
window.markSold = markSold;
window.markInactive = markInactive;
window.markAvailable = markAvailable;
window.openPdi = openPdi;

async function generateAI(id, btn) {
  if (!id) return;

  const ok = confirm(
    "Run the AI workflow for this vehicle?\n\nThis will run model research, generate AI advert fields, then open an editable review window. Nothing goes live until you approve it."
  );
  if (!ok) return;

  const dealerInsight = prompt(
    "Any key dealer insight to include in the advert?\n\nExamples:\n- Rare TSI 90 model, much better than MPI\n- Supplied by local VW dealer and same family owned\n- 4 new premium tyres fitted\n- Very clean example, no immediate spend required\n\nLeave blank if there is nothing extra."
  );

  if (dealerInsight === null) return;

  setRowBusy(btn, true, "AI working…");

  try {
    const researchRes = await fetch(`/api/ai/research/${encodeURIComponent(id)}`, {
      method: "POST",
      credentials: "include"
    });

    const researchOut = await researchRes.json().catch(() => ({}));
    if (!researchRes.ok || !researchOut.ok) {
      alert(`AI research failed: ${researchOut.error || "Unknown error"}`);
      return;
    }

    updateLocalCar(id, { AI_Model_Research: researchOut.research || "" });

    const res = await fetch(`/api/ai/generate/${encodeURIComponent(id)}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealer_insight: dealerInsight.trim() })
    });

    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) {
      alert(`AI generation failed: ${out.error || "Unknown error"}`);
      return;
    }

    const generated = out.generated || {};
    updateLocalCar(id, {
      ...generated,
      AI_Status: "Generated",
      AI_Last_Generated: new Date().toISOString(),
      AI_Approved: false
    });

    openAiReview(id, generated);
  } catch (err) {
    console.error(err);
    alert("AI workflow failed due to a network error.");
  } finally {
    setRowBusy(btn, false);
  }
}

window.generateAI = generateAI;

/* ---------- LOAD STOCK ---------- */

async function loadStock() {
  const r = await fetch(`${API}/all`, { credentials: "include" });
  if (!r.ok) return alert("Failed to load stock");

  const cars = await r.json();
  lastCars = Array.isArray(cars) ? cars : [];

  syncStockFilterUI();
  renderStockTable();
}

function renderStockTable({ preserveMobileEdits = true } = {}) {
  const before = stockRow(stockMobileId);
  const edits = preserveMobileEdits ? stockMobileEdits(before) : new Map();
  const wasBusy = before?.querySelector(".stock-row-primary:disabled");
  before?.querySelector(".stock-action-dialog[open]")?.close();
  table.innerHTML = "";
  const cars = filteredCars();
  const selected = lastCars.find(car => car.id === stockMobileId);
  if (!selected) stockMobileId = null;
  stockView.classList.toggle("stock-mobile-editing", !!selected);
  renderMobileStockList(cars);

  if (addCarBtn) addCarBtn.disabled = !!newCarDraft;

  if (newCarDraft) {
    const d = newCarDraft;

    const trNew = document.createElement("tr");
    trNew.dataset.newcar = "1";

    trNew.innerHTML = `
      <td class="col-photo"><div class="admin-muted">—</div></td>

      <td class="col-make"><input class="admin-cell-input col-make" value="${escapeHtml(d.Make_Model || "")}" placeholder="Make / Model"></td>
      <td class="col-registration"><input class="admin-cell-input col-registration" value="${escapeHtml(d.Registration || "")}" placeholder="Registration"></td>

      <td class="col-vin"><input class="admin-cell-input col-vin" value="${escapeHtml(d.VIN || "")}" placeholder="VIN"></td>
      <td class="col-v5c"><input class="admin-cell-input col-v5c" value="${escapeHtml(d.V5C_number || "")}" placeholder="V5C"></td>
      <td class="col-hpi"><input class="admin-cell-input col-hpi" value="${escapeHtml(d.HPI_report_number || "")}" placeholder="HPI"></td>

      <td class="col-price"><input class="admin-cell-input col-price" type="number" value="${escapeHtml(d.Price ?? "")}" placeholder="Price"></td>
      <td class="col-mileage"><input class="admin-cell-input col-mileage" type="number" value="${escapeHtml(d.Mileage ?? "")}" placeholder="Mileage"></td>
      <td class="col-mot"><input class="admin-cell-input col-mot" type="date" value="${escapeHtml(d.MOT_Date || "")}"></td>
      <td class="col-engine"><input class="admin-cell-input col-engine" type="number" step="0.1" value="${escapeHtml(d.Engine_size ?? "")}" placeholder="Engine"></td>

      <td class="col-fuel">
        <select class="admin-cell-select col-fuel">
          ${fuelOptions.map(f =>
            `<option value="${f}" ${txt(d.Fuel_type) === f ? "selected" : ""}>${f}</option>`
          ).join("")}
        </select>
      </td>

      <td class="col-transmission">
        <select class="admin-cell-select col-transmission">
          ${transmissionOptions.map(t =>
            `<option value="${t}" ${txt(d.Transmission) === t ? "selected" : ""}>${t}</option>`
          ).join("")}
        </select>
      </td>

      <td class="col-status">
        <select class="admin-cell-select col-status">
          ${statusOptions.map(s =>
            `<option value="${s}" ${normaliseStatus(d.Status) === s ? "selected" : ""}>${stockStatusLabel(s)}</option>`
          ).join("")}
        </select>
      </td>

      <td class="col-eta"><input class="admin-cell-input col-eta" type="date" value="${escapeHtml(toISODate(d.ETA_in_stock || ""))}"></td>

      <td class="col-shortdesc">
        <div class="admin-desc-cell">
          <button class="admin-btn tiny ghost admin-expand-btn" type="button" data-expand="desc" data-label="Short description">Expand</button>
          <textarea class="admin-cell-textarea" rows="3" placeholder="Short description">${escapeHtml(d.Short_Description || "")}</textarea>
        </div>
      </td>

      <td class="col-fulldesc">
        <div class="admin-desc-cell">
          <button class="admin-btn tiny ghost admin-expand-btn" type="button" data-expand="desc" data-label="Full description">Expand</button>
          <textarea class="admin-cell-textarea" rows="4" placeholder="Full description">${escapeHtml(d.Full_Description || "")}</textarea>
        </div>
      </td>

      <td class="col-actions">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="admin-btn tiny primary" onclick="createNewCar(this)">Create</button>
          <button class="admin-btn tiny ghost" onclick="cancelNewCar()">Cancel</button>
        </div>
      </td>
    `;

    table.appendChild(trNew);
  }

  const rows = selected && !cars.includes(selected) ? [...cars, selected] : cars;
  rows.forEach(c => {
    const img = c.Photos?.[0]?.url || "";

    const tr = document.createElement("tr");
    tr.dataset.id = c.id;
    tr.innerHTML = `      <td class="col-photo">${img ? `<img class="admin-thumb" src="${escapeHtml(img)}" alt="">` : ""}</td>

      <td class="col-make"><input class="admin-cell-input col-make" value="${escapeHtml(c.Make_Model || "")}"></td>
      <td class="col-registration"><input class="admin-cell-input col-registration" value="${escapeHtml(c.Registration || "")}"></td>

      <td class="col-vin"><input class="admin-cell-input col-vin" value="${escapeHtml((c.VIN ?? c.VIN_number ?? c['VIN number'] ?? c['VIN Number'] ?? '') || '')}"></td>
      <td class="col-v5c"><input class="admin-cell-input col-v5c" value="${escapeHtml((c.V5C_number ?? c.V5C ?? c['V5C number'] ?? c['V5C Number'] ?? '') || '')}"></td>
      <td class="col-hpi"><input class="admin-cell-input col-hpi" value="${escapeHtml((c.HPI_report_number ?? c['HPI report number'] ?? c['HPI Report Number'] ?? c['HPI report no'] ?? '') || '')}"></td>
      <td class="col-price"><input class="admin-cell-input col-price" type="number" value="${c.Price ?? ""}"></td>
      <td class="col-mileage"><input class="admin-cell-input col-mileage" type="number" value="${c.Mileage ?? ""}"></td>
      <td class="col-mot"><input class="admin-cell-input col-mot" type="date" value="${escapeHtml(c.MOT_Date || "")}"></td>
      <td class="col-engine"><input class="admin-cell-input col-engine" type="number" step="0.1" value="${c.Engine_size ?? ""}"></td>

      <td class="col-fuel">
        <select class="admin-cell-select col-fuel">
          ${fuelOptions.map(f =>
            `<option value="${f}" ${c.Fuel_type === f ? "selected" : ""}>${f}</option>`
          ).join("")}
        </select>
      </td>

      <td class="col-transmission">
        <select class="admin-cell-select col-transmission">
          ${transmissionOptions.map(t =>
            `<option value="${t}" ${c.Transmission === t ? "selected" : ""}>${t}</option>`
          ).join("")}
        </select>
      </td>

      <td class="col-status">
        <select class="admin-cell-select col-status">
          ${statusOptions.map(s =>
            `<option value="${s}" ${normaliseStatus(c.Status) === s ? "selected" : ""}>${stockStatusLabel(s)}</option>`
          ).join("")}
        </select>
      </td>

      <td class="col-eta"><input class="admin-cell-input col-eta" type="date" value="${escapeHtml(toISODate(c.ETA_in_stock || ""))}"></td>

      <td class="col-shortdesc">
        <div class="admin-desc-cell">
          <button class="admin-btn tiny ghost admin-expand-btn" type="button" data-expand="desc" data-label="Short description">Expand</button>
          <textarea class="admin-cell-textarea" rows="3">${escapeHtml(c.Short_Description || "")}</textarea>
        </div>
      </td>

      <td class="col-fulldesc">
        <div class="admin-desc-cell">
          <button class="admin-btn tiny ghost admin-expand-btn" type="button" data-expand="desc" data-label="Full description">Expand</button>
          <textarea class="admin-cell-textarea" rows="4">${escapeHtml(c.Full_Description || "")}</textarea>
        </div>
      </td>

      <td class="col-actions">
        <div class="stock-row-buttons" style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="admin-btn tiny primary stock-row-primary" type="button">Save</button>
          <button class="admin-btn ghost stock-mobile-actions" type="button" aria-haspopup="dialog">Actions</button>
          <div class="stock-row-secondary">
            <p class="stock-action-group-label">Documents and checks</p>
            <button class="admin-btn tiny ghost" type="button" data-stock-action="accounts">Accounts</button>
            ${normaliseStatus(c.Status) === "Sold" ? "" : '<button class="admin-btn tiny ghost" type="button" data-stock-action="scan">Scan document</button>'}
            <button class="admin-btn tiny ghost" type="button" data-stock-action="pdi" data-mobile-label="PDI checklist">PDI</button>
            <p class="stock-action-group-label">Advertising</p>
            <button class="admin-btn tiny ghost" type="button" data-stock-action="ai" data-mobile-label="Generate AI advert copy">AI</button>
            <p class="stock-action-group-label">Availability</p>
            <button class="admin-btn tiny ghost" type="button" data-stock-action="sold">Mark sold</button>
            <button class="admin-btn tiny ghost" type="button" data-stock-action="inactive" data-mobile-label="Mark inactive">Inactive</button>
            <button class="admin-btn tiny ghost" type="button" data-stock-action="available" data-mobile-label="Mark available">Revert</button>
          </div>
        </div>
        <dialog class="stock-action-dialog" aria-label="Vehicle actions">
          <header class="stock-action-dialog-head">
            <h2>Vehicle actions</h2>
            <form method="dialog"><button class="admin-btn ghost stock-action-dialog-close" type="submit" aria-label="Close vehicle actions">Close</button></form>
          </header>
        </dialog>
      </td>`;

    tr.querySelector(".stock-row-primary").addEventListener("click", event => save(c.id, event.currentTarget));
    tr.querySelector(".stock-row-secondary").addEventListener("click", event => {
      const button = event.target.closest("button[data-stock-action]");
      if (!button) return;
      const dialog = button.closest("dialog");
      dialog?.close();
      const actions = {
        accounts: () => openVat(c.id),
        scan: scanStockPurchase,
        pdi: openPdi,
        ai: generateAI,
        sold: markSold,
        inactive: markInactive,
        available: markAvailable,
      };
      if (dialog && button.dataset.stockAction === "inactive" && !confirm("Mark this vehicle inactive?")) return;
      actions[button.dataset.stockAction](c.id, button);
    });
    const dialog = tr.querySelector(".stock-action-dialog");
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });

    if (c === selected && !cars.includes(c)) tr.classList.add("stock-mobile-extra-row");
    table.appendChild(tr);
  });

  if (selected) {
    const row = stockRow(selected.id);
    showMobileStockRow(row, selected);
    for (const [column, value] of edits) row.querySelector(`td.${column} :is(input, textarea, select)`).value = value;
    if (edits.size) row.dataset.unsavedPurchaseEdits = "1";
    if (wasBusy && stockMobileLayout.matches && !preserveMobileEdits) {
      row.querySelector(".stock-row-primary").focus({ preventScroll: true });
    }
  }
}

/* Expand button handler (event delegation) */
table?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-expand='desc']");
  if (!btn) return;

  const cell = btn.closest(".admin-desc-cell");
  const ta = cell?.querySelector("textarea");
  if (!ta) return;

  const label = btn.getAttribute("data-label") || "Edit description";
  openDescEditor(ta, label);
});

// iOS / iPadOS friendly fallback: double-tap a description textarea to expand.
// (Useful if the button is obscured by a Safari/table rendering quirk.)
let __p55LastTap = { t: 0, el: null };
table?.addEventListener(
  "touchend",
  (e) => {
    if (stockMobileLayout.matches) return;
    const ta = e.target.closest?.("textarea.admin-cell-textarea");
    if (!ta) return;

    const now = Date.now();
    const sameEl = __p55LastTap.el === ta;
    const fast = now - __p55LastTap.t < 350;

    if (sameEl && fast) {
      const label =
        ta.closest(".admin-desc-cell")
          ?.querySelector("button[data-label]")
          ?.getAttribute("data-label") || "Edit description";

      openDescEditor(ta, label);
      __p55LastTap = { t: 0, el: null };
    } else {
      __p55LastTap = { t: now, el: ta };
    }
  },
  { passive: true }
);

// Desktop fallback: double-click textarea
table?.addEventListener("dblclick", (e) => {
  if (stockMobileLayout.matches) return;
  const ta = e.target.closest?.("textarea.admin-cell-textarea");
  if (!ta) return;
  const label =
    ta.closest(".admin-desc-cell")
      ?.querySelector("button[data-label]")
      ?.getAttribute("data-label") || "Edit description";
  openDescEditor(ta, label);
});

function collectFieldsFromRow(tr) {
  const valueIn = (colClass, selector = "input, textarea, select") => {
    const cell = tr.querySelector(`td.${colClass}`);
    const el = cell?.querySelector(selector);
    return el ? el.value : "";
  };

  const vinVal = txt(valueIn("col-vin"));
  const v5cVal = txt(valueIn("col-v5c"));
  const hpiVal = txt(valueIn("col-hpi"));

  const core = {
    Make_Model: txt(valueIn("col-make")),
    Registration: txt(valueIn("col-registration")),
    Price: num(valueIn("col-price")),
    Mileage: num(valueIn("col-mileage")),
    MOT_Date: txt(valueIn("col-mot")),
    Engine_size: num(valueIn("col-engine")),
    Fuel_type: txt(valueIn("col-fuel")),
    Transmission: txt(valueIn("col-transmission")),
    Status: txt(valueIn("col-status")),
    ETA_in_stock: txt(valueIn("col-eta")),
    Short_Description: txt(valueIn("col-shortdesc", "textarea")),
    Full_Description: txt(valueIn("col-fulldesc", "textarea"))
  };

  // Use exact Airtable field names.
  return {
    ...core,
    ...(vinVal !== null ? { VIN: vinVal } : {}),
    ...(v5cVal !== null ? { V5C_number: v5cVal } : {}),
    ...(hpiVal !== null ? { HPI_report_number: hpiVal } : {})
  };
}

async function createNewCar(btn) {
  const tr = btn.closest("tr");
  const fields = collectFieldsFromRow(tr);

  // Sensible defaults (avoid accidentally creating a Hidden record).
  if (!fields.Status) fields.Status = "Available";

  if (!fields.Make_Model) {
    alert("Make / Model is required to create a vehicle.");
    return;
  }

  beginVatPurchase(fields);
}

function cancelNewCar() {
  newCarDraft = null;
  renderStockTable();
}

// Expose for inline onclick handlers
window.createNewCar = createNewCar;
window.cancelNewCar = cancelNewCar;

/* ---------- SAVE ---------- */

async function save(id, btn) {
  const tr = btn.closest("tr");
  const fields = collectFieldsFromRow(tr);

  if (fields.Status === 'Reserved' && lastCars.find(car => car.id === id)?.Status !== 'Reserved') {
    // Keep the saved advert status until Record deposit & reserve succeeds.
    delete fields.Status;
    await openVat(id, fields, 'Deposit');
    return;
  }

  if (fields.Status === 'Sold') {
    await openVat(id, fields, 'Sale');
    return;
  }

  const mobileSave = !!stockMobileFeedback && stockMobileId === id && stockMobileLayout.matches;
  const inputs = mobileSave ? Array.from(tr.querySelectorAll(":is(input, textarea, select):enabled")) : [];
  inputs.forEach(input => { input.disabled = true; });
  if (mobileSave) clearMobileStockFeedback();
  setRowBusy(btn, true, "Saving…");
  try {
    const res = await fetch(`/api/update/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(fields)
    });

    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(`Save failed: ${out.error || "Unknown error"}`);
      return;
    }

    // Keep local dashboard state in sync immediately, including Status dropdown changes.
    updateLocalCar(id, {
      ...fields,
      Status: normaliseStatus(fields.Status)
    });

    // Schedule a refresh of public stock.
    refreshPublicStockCache();

    // Re-apply the current filter so status changes move rows immediately.
    renderStockTable({ preserveMobileEdits: stockMobileId !== id });
    if (mobileSave) {
      stockMobileFeedback.textContent = "Changes saved";
      stockMobileFeedbackTimer = window.setTimeout(clearMobileStockFeedback, 3200);
    }
    console.log("Saved", id);
  } catch (error) {
    console.error(error);
    alert("Save failed due to a network error. Your edits are still open.");
  } finally {
    inputs.forEach(input => { input.disabled = false; });
    setRowBusy(btn, false);
  }
}

/* ---------- ANALYTICS ---------- */
/* (rest of file unchanged from your current version) */


/* ---------- ANALYTICS ---------- */

function safeGet(id) {
  return document.getElementById(id);
}

function cleanAnalyticsPath(raw) {
  const s = String(raw || "").trim();
  if (!s) return "/";
  try {
    const u = new URL(s, location.origin);
    let pathname = u.pathname || "/";
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, "");
    return pathname || "/";
  } catch {
    return s.split("?")[0].split("#")[0] || "/";
  }
}

function aggregateCleanPages(items) {
  const map = new Map();
  (items || []).forEach(item => {
    const path = cleanAnalyticsPath(item?.key || "");
    const count = Number(item?.count || 0);
    if (!path || !count) return;
    map.set(path, (map.get(path) || 0) + count);
  });
  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => (b.count || 0) - (a.count || 0));
}

function normaliseForMatch(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\/+$/, "");
}

function stockPathForCar(car) {
  const slug = String(car?.Slug || car?.slug || "").trim();
  if (slug) return `/stock/${slug}`;
  return "";
}

function findCarForAnalyticsPath(path, stock) {
  const p = normaliseForMatch(path);
  if (!p.includes("/stock/")) return null;

  return (stock || []).find(car => {
    const id = String(car?.id || "").toLowerCase();
    const slug = normaliseForMatch(car?.Slug || car?.slug || "");
    const generatedPath = normaliseForMatch(stockPathForCar(car));

    return (
      (id && p.includes(id)) ||
      (slug && p.includes(slug)) ||
      (generatedPath && p === generatedPath)
    );
  }) || null;
}

function deriveVehicleViewRows(pageItems, stock, totalViews) {
  const byVehicle = new Map();
  const unmatched = [];

  (pageItems || []).forEach(item => {
    const path = cleanAnalyticsPath(item?.key || "");
    const count = Number(item?.count || 0);
    if (!path || !count) return;

    const car = findCarForAnalyticsPath(path, stock);
    if (!car) {
      unmatched.push({ key: path, count });
      return;
    }

    const key = car.id || path;
    const existing = byVehicle.get(key) || {
      key,
      car,
      path,
      count: 0
    };
    existing.count += count;
    byVehicle.set(key, existing);
  });

  const vehicles = [...byVehicle.values()]
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .map(row => ({
      ...row,
      pct: totalViews ? Math.round((row.count / totalViews) * 100) : 0
    }));

  const otherPages = unmatched
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .map(row => ({
      ...row,
      pct: totalViews ? Math.round((row.count / totalViews) * 100) : 0
    }));

  return { vehicles, otherPages };
}

function friendlyPathName(path) {
  const clean = cleanAnalyticsPath(path);
  if (clean === "/") return "Homepage";
  if (clean === "/index.html") return "Homepage";
  if (clean === "/stock") return "Stock overview";
  if (clean.startsWith("/stock/")) return "Stock page";
  return clean
    .replace(/^\//, "")
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, m => m.toUpperCase()) || "Page";
}

const COUNTRY_NAME_OVERRIDES = {
  GB: "United Kingdom",
  UK: "United Kingdom",
  US: "United States",
  RO: "Romania",
  IE: "Ireland",
  FR: "France",
  DE: "Germany",
  ES: "Spain",
  IT: "Italy",
  NL: "Netherlands",
  BE: "Belgium",
  PT: "Portugal",
  PL: "Poland"
};

function countryName(code) {
  const raw = String(code || "").trim();
  if (!raw) return "Unknown";
  const upper = raw.toUpperCase();
  if (COUNTRY_NAME_OVERRIDES[upper]) return COUNTRY_NAME_OVERRIDES[upper];

  try {
    if (typeof Intl !== "undefined" && Intl.DisplayNames) {
      const dn = new Intl.DisplayNames(["en"], { type: "region" });
      return dn.of(upper) || upper;
    }
  } catch {}

  return upper;
}

function friendlyEventName(key) {
  const raw = String(key || "").trim();
  const v = raw.toLowerCase().replace(/[\s-]+/g, "_");
  const map = {
    call: "Phone calls",
    phone: "Phone calls",
    phone_click: "Phone calls",
    call_click: "Phone calls",
    whatsapp: "WhatsApp clicks",
    whatsapp_click: "WhatsApp clicks",
    email: "Email clicks",
    email_click: "Email clicks",
    enquiry: "Enquiry clicks",
    enquiry_click: "Enquiry clicks",
    finance: "Finance clicks",
    finance_click: "Finance clicks",
    video: "Video plays",
    video_play: "Video plays",
    directions: "Directions clicks"
  };
  return map[v] || raw.replace(/[_-]/g, " ").replace(/\b\w/g, m => m.toUpperCase());
}

function friendlyReferrerName(key) {
  const raw = String(key || "").trim();
  if (!raw || raw.toLowerCase() === "direct") return "Direct / unknown";
  try {
    const u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return raw.replace(/^www\./, "");
  }
}

function formatShortDate(day) {
  if (!day) return "—";
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

function renderAnalyticsList(container, items, options = {}) {
  if (!container) return;
  const list = Array.isArray(items) ? items : [];
  const total = Number(options.total || 0);
  const max = Math.max(...list.map(i => Number(i.count || 0)), 1);
  const limit = options.limit || 6;

  if (!list.length) {
    container.innerHTML = `<div class="analytics-muted-panel">${escapeHtml(options.empty || "No data yet.")}</div>`;
    return;
  }

  container.innerHTML = list.slice(0, limit).map(item => {
    const count = Number(item.count || 0);
    const pct = total ? Math.round((count / total) * 100) : (item.pct || 0);
    const label = options.label ? options.label(item) : item.key;
    const sub = options.sub ? options.sub(item) : (pct ? `${pct}% of total` : "");
    const width = Math.max(3, Math.round((count / max) * 100));

    return `
      <div class="analytics-list-row">
        <div style="min-width:0">
          <div class="analytics-list-label">${escapeHtml(label)}</div>
          ${sub ? `<div class="analytics-list-sub">${escapeHtml(sub)}</div>` : ""}
          <div class="analytics-mini-bar" aria-hidden="true"><div class="analytics-mini-fill" style="width:${width}%"></div></div>
        </div>
        <div class="analytics-count">
          <strong>${fmt.format(count)}</strong>
          ${pct ? `<span>${pct}%</span>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

function renderTopVehicles(container, vehicles, totalViews) {
  if (!container) return;
  const list = Array.isArray(vehicles) ? vehicles : [];

  if (!list.length) {
    container.innerHTML = `<div class="analytics-muted-panel">No stock-page views could be matched to current vehicles yet.</div>`;
    return;
  }

  container.innerHTML = list.slice(0, 8).map(item => {
    const car = item.car || {};
    const img = car.Photos?.[0]?.url || "";
    const name = car.Make_Model || "Vehicle";
    const reg = car.Registration || "—";
    const count = Number(item.count || 0);
    const pct = totalViews ? Math.round((count / totalViews) * 100) : (item.pct || 0);
    const path = cleanAnalyticsPath(item.path || stockPathForCar(car));

    return `
      <div class="analytics-vehicle-row">
        ${img ? `<img class="analytics-vehicle-thumb" src="${escapeHtml(img)}" alt="">` : `<div class="analytics-vehicle-thumb" aria-hidden="true"></div>`}
        <div style="min-width:0">
          <div class="analytics-vehicle-name">${escapeHtml(name)}</div>
          <div class="analytics-vehicle-meta">${escapeHtml(reg)}${path ? ` · ${escapeHtml(path)}` : ""}</div>
        </div>
        <div class="analytics-count">
          <strong>${fmt.format(count)}</strong>
          <span>${pct}% of views</span>
        </div>
      </div>
    `;
  }).join("");
}

function dailySeries(payload) {
  return (payload?.series || payload?.daily || []).map(row => ({
    day: row.day || row.date || "",
    total: Number(row.total ?? row.count ?? 0)
  }));
}

function renderDailyViewsTable(series) {
  const body = safeGet("dailyViews");
  if (!body) return;
  const rows = (series || []).slice(-14);

  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="2">No daily view data yet.</td></tr>`;
    return;
  }

  body.innerHTML = rows.map(row => `
    <tr>
      <td>${escapeHtml(formatShortDate(row.day))}</td>
      <td>${fmt.format(row.total || 0)}</td>
    </tr>
  `).join("");
}

function renderCharts(state) {
  const j = state?.payload;
  if (!j) return;

  const series = dailySeries(j).map(r => ({
    label: formatShortDate(r.day),
    value: Number(r.total || 0)
  }));

  drawLineChart(viewsChart, series);

  if (viewsChartMeta) {
    const total = Number(j.total || 0);
    const avg = series.length ? (total / series.length) : 0;
    viewsChartMeta.textContent = `Avg ${fmt.format(Math.round(avg))} / day`;
  }
}

async function loadAnalytics() {
  const days = Number(analyticsRange?.value || 30);

  const setHtml = (id, html) => {
    const el = safeGet(id);
    if (el) el.innerHTML = html;
  };
  const setText = (id, text) => {
    const el = safeGet(id);
    if (el) el.textContent = text;
  };

  setText("kpiTotal", "—");
  setText("kpiMeta", "Loading…");
  setText("kpiLeadTotal", "—");
  setText("kpiLeadMeta", "Loading lead actions…");
  setText("kpiAverageViews", "—");
  setText("kpiAverageMeta", "—");
  setText("kpiBusiestViews", "—");
  setText("kpiBusiestMeta", "—");

  setHtml("topCars", `<div class="analytics-muted-panel">Loading…</div>`);
  setHtml("topCountries", `<div class="analytics-muted-panel">Loading…</div>`);
  setHtml("topEvents", `<div class="analytics-muted-panel">Loading…</div>`);
  setHtml("topReferrers", `<div class="analytics-muted-panel">Loading…</div>`);
  setHtml("topPages", `<div class="analytics-muted-panel">Loading…</div>`);
  renderDailyViewsTable([]);
  drawEmpty(viewsChart, "Loading…");

  const r = await fetch(`${API}/analytics?days=${days}`, { credentials: "include" });
  const j = await r.json().catch(() => null);

  if (!r.ok || !j?.ok) {
    setText("kpiMeta", j?.error ? `Error: ${j.error}` : "Failed to load analytics.");
    drawEmpty(viewsChart, "Failed to load.");
    return;
  }

  lastAnalytics = { days, payload: j };

  const totalViews = Number(j.total || 0);
  const series = dailySeries(j);
  const avg = series.length ? totalViews / series.length : 0;
  const busiest = series.reduce((best, row) => (row.total > (best?.total ?? -1) ? row : best), null);
  const generated = new Date(j.generatedAt || Date.now());

  setText("kpiTotal", fmt.format(totalViews));
  setText("kpiMeta", `${days} day window · Updated ${generated.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`);
  setText("kpiAverageViews", fmt.format(Math.round(avg)));
  setText("kpiAverageMeta", series.length ? `${series.length} days included` : "No daily data yet");
  setText("kpiBusiestViews", fmt.format(busiest?.total || 0));
  setText("kpiBusiestMeta", busiest?.day ? formatShortDate(busiest.day) : "No views yet");

  const cleanPages = Array.isArray(j.topCleanPages) && j.topCleanPages.length
    ? j.topCleanPages
    : aggregateCleanPages(j.topPages || []);

  const { vehicles, otherPages } = deriveVehicleViewRows(cleanPages, lastCars, totalViews);

  renderTopVehicles(safeGet("topCars"), vehicles, totalViews);

  renderAnalyticsList(safeGet("topCountries"), j.topCountries || [], {
    total: totalViews,
    limit: 6,
    empty: "No country data yet.",
    label: item => countryName(item.key),
    sub: item => `${String(item.key || "").toUpperCase()} country code`
  });

  const referrers = j.topReferrers || j.topReferrersDomains || j.topSources || [];
  renderAnalyticsList(safeGet("topReferrers"), referrers, {
    total: totalViews,
    limit: 6,
    empty: "No referrer data yet.",
    label: item => friendlyReferrerName(item.key),
    sub: item => item.key && String(item.key).toLowerCase() !== "direct" ? String(item.key) : "Typed address, bookmark, app browser, or privacy-protected traffic"
  });

  const usefulOtherPages = otherPages.filter(item => item.count > 0).slice(0, 8);
  renderAnalyticsList(safeGet("topPages"), usefulOtherPages, {
    total: totalViews,
    limit: 8,
    empty: "No other page views to show.",
    label: item => friendlyPathName(item.key),
    sub: item => cleanAnalyticsPath(item.key)
  });

  // Lead actions (conversion events)
  let eventPayload = null;
  try {
    const er = await fetch(`${API}/events?days=${days}`, { credentials: "include" });
    const ej = await er.json().catch(() => null);
    if (er.ok && ej?.ok) eventPayload = ej;
  } catch {}

  lastEvents = eventPayload;
  const leadTotal = Number(eventPayload?.total || 0);
  const leadRate = totalViews ? Math.round((leadTotal / totalViews) * 100) : 0;

  setText("kpiLeadTotal", fmt.format(leadTotal));
  setText("kpiLeadMeta", totalViews ? `${leadRate}% of page views generated an action` : "No page views yet");

  renderAnalyticsList(safeGet("topEvents"), eventPayload?.topEvents || [], {
    total: leadTotal || 1,
    limit: 6,
    empty: "No lead actions captured yet.",
    label: item => friendlyEventName(item.key),
    sub: item => "Buyer intent event"
  });

  renderDailyViewsTable(series);
  renderCharts(lastAnalytics);
}

function exportAnalyticsCsv() {
  if (!lastAnalytics?.payload?.ok) {
    alert("Load analytics first, then export.");
    return;
  }

  const days = lastAnalytics.days || 30;
  const a = lastAnalytics.payload;
  const totalViews = Number(a.total || 0);
  const cleanPages = Array.isArray(a.topCleanPages) && a.topCleanPages.length
    ? a.topCleanPages
    : aggregateCleanPages(a.topPages || []);
  const { vehicles, otherPages } = deriveVehicleViewRows(cleanPages, lastCars, totalViews);
  const series = dailySeries(a);

  const lines = [];
  const add = (row) => lines.push(row.map(v => {
    const s = String(v ?? "");
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }).join(","));

  add(["Project 55 Motors — Analytics export"]);
  add(["Range (days)", days]);
  add(["Generated (UTC)", new Date(a.generatedAt || Date.now()).toUTCString()]);
  add([]);

  add(["KPI", "Value"]);
  add(["Total page views", totalViews]);
  add(["Lead actions", lastEvents?.total || 0]);
  add([]);

  add(["Most viewed vehicles"]);
  add(["Vehicle", "Registration", "Views", "Share"]);
  vehicles.forEach(v => add([v.car?.Make_Model || "Vehicle", v.car?.Registration || "", v.count || 0, totalViews ? `${Math.round((v.count / totalViews) * 100)}%` : ""]));
  add([]);

  const dumpList = (title, items, mapper = i => i.key) => {
    add([title]);
    add(["Label", "Count"]);
    (items || []).forEach(i => add([mapper(i), i.count || 0]));
    add([]);
  };

  dumpList("Countries", a.topCountries, i => countryName(i.key));
  dumpList("Traffic sources", a.topReferrers, i => friendlyReferrerName(i.key));
  dumpList("Lead actions", lastEvents?.topEvents, i => friendlyEventName(i.key));
  dumpList("Other pages", otherPages, i => cleanAnalyticsPath(i.key));

  add(["Daily views"]);
  add(["Date", "Views"]);
  series.forEach(d => add([d.day, d.total || 0]));

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const aTag = document.createElement("a");
  aTag.href = url;
  aTag.download = `p55-analytics-${days}d.csv`;
  document.body.appendChild(aTag);
  aTag.click();
  aTag.remove();
  URL.revokeObjectURL(url);
}

/* ---------- SETTINGS (Sold vehicles) ---------- */

async function loadSoldSettings() {
  if (!soldSettingsNote) return;

  soldSettingsNote.textContent = "Loading…";
  const r = await fetch(`${API}/settings/sold`, { credentials: "include" });
  const j = await r.json().catch(() => ({}));

  if (!r.ok || !j.ok) {
    soldSettingsNote.textContent = `Error: ${j.error || "Failed to load."}`;
    return;
  }

  const sold = j.sold || {};
  if (soldShowToggle) soldShowToggle.checked = !!sold.showSold;
  if (soldKeepDays) soldKeepDays.value = String(sold.keepDays ?? 30);

  soldSettingsNote.textContent = sold.updatedAt
    ? `Last updated: ${new Date(sold.updatedAt).toLocaleString()}`
    : "—";
}

async function saveSoldSettings() {
  if (!soldSettingsNote) return;

  soldSettingsNote.textContent = "Saving…";

  const showSold = !!soldShowToggle?.checked;
  const keepDays = Number(soldKeepDays?.value || 30);

  const r = await fetch(`${API}/settings/sold`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ showSold, keepDays })
  });

  const j = await r.json().catch(() => ({}));

  if (!r.ok || !j.ok) {
    soldSettingsNote.textContent = `Error: ${j.error || "Failed to save."}`;
    return;
  }

  soldSettingsNote.textContent = `Saved: ${new Date(j.sold.updatedAt).toLocaleString()}`;
  refreshPublicStockCache();
}

/* ---------- INIT ---------- */

checkLogin();

// Redraw charts on resize (debounced)
window.addEventListener("resize", debounce(() => {
  if (lastAnalytics) renderCharts(lastAnalytics);
}, 200));


/* PRIVATE STOCK BOOK — no financial data is written to public car fields. */
let vatActive = null;
let vatRecords = [];
let vatRecovery = [];
let vatHistoricalCar = null;
let vatHistoricalReview = null;
let vatHistoricalDirty = false;
let vatNewFields = null;
let vatCreateKey = null;
let vatAdvert = {};
let vatDirty = false;
let vatSection = "Vehicle";
let vatRecoveringSold = false;
const vatDialog = document.getElementById('vatDialog');
const vatForm = document.getElementById('vatForm');
const vatNote = document.getElementById('vatNote');
const vatFields = [
 ['Vehicle','description','Make, model & variant','text',true],
 ['Vehicle','registration','Registration','text',false],['Vehicle','vin','Vehicle identification number (VIN)','text',true],
 ['Vehicle','unregistered','This vehicle is unregistered (VIN is used instead of a registration number).','check',false],
 ['Purchase','purchaseDate','Date purchased','date',true],
 ['Purchase','purchaseClass','Supplier VAT classification','class',true],
 ['Purchase','supplierType','Supplier type','supplier',true],
 ['Purchase','supplierName','Seller named on invoice','text',true],
 ['Purchase','supplierAddress','Seller address on purchase invoice','textarea',true],
 ['Purchase','purchaseInvoice','Purchase invoice / document number','text',true],
 ['Purchase','supplierStockNo','Supplier stock-book number (VAT-registered margin supplier)','text',false],
 ['Purchase','purchaseEvidence','Where the purchase invoice copy is retained','text',true],
 ['Purchase','purchasePrice','Purchase consideration, gross (£)','money',true],
 ['Purchase','purchaseVat','VAT shown separately on purchase invoice (£)','money',false],
 ['Purchase','purchaseInvoiceChecked','I hold and have checked the purchase invoice and required seller/buyer details.','check',true],
 ['Purchase','eligibilityConfirmed','Margin only: this is an eligible used vehicle, with no VAT charged separately, and the required Margin Scheme wording is on the VAT-registered seller’s invoice.','check',false],
 ['Deposit','depositDate','Deposit received on','date',false],['Deposit','depositAmount','Deposit received (£)','money',false],['Deposit','depositReference','Deposit payment reference','text',false],
 ['Sale','buyerName','Buyer’s full name / business','text',false],['Sale','buyerAddress','Buyer address on sales invoice','textarea',false],
 ['Sale','saleDate','Completed sale date','date',false],['Sale','salePrice','Total sale consideration, including any part exchange (£)','money',false],
 ['Sale','salesInvoice','Zoho sales invoice number','text',false],
 ['Sale','vatRecorded','VAT recorded in Zoho (£, optional penny-rounding check)','money',false],
 ['Sale','vatAdjustmentReason','Reason for a rounding difference (required if adjusted)','text',false],
 ['Sale','saleEvidence','Zoho invoice link / retained sale evidence reference','text',false],
 ['Sale','saleConfirmed','The completed sale matches the Zoho invoice. Required invoice details and Margin Scheme wording (where applicable) have been checked, copies are retained, and the total includes all consideration.','check',false]
];
function vatStatus(message, bad = false) { vatNote.textContent = message; vatNote.classList.toggle('vat-error',bad); }
async function vatRequest(path, body) {
 const r=await fetch('/api/vat/'+path,{method:body?'POST':'GET',credentials:'include',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});
 const j=await r.json();if(!r.ok){const e=new Error(j.error||'Stock-book request failed');e.fields=j.errors;throw e;}return j;
}
function vatControl(k,label,type,value,required) {
 if(type==='money' && /^\d{1,9}(\.\d{1,2})?$/.test(String(value??''))){const [whole,fraction='']=String(value).split('.');value=whole+'.'+fraction.padEnd(2,'0');}
 const id='vat-'+k, base=`id="${id}" name="${k}" aria-describedby="vat-error-${k}" data-kind="${type}" ${required?'required':''}`;
 if(type==='check')return `<label class="vat-check"><input type="checkbox" ${base} ${value===true?'checked':''}><span>${escapeHtml(label)}<small class="vat-field-error" id="vat-error-${k}" data-error="${k}"></small></span></label>`;
 let control='';
 if(type==='textarea')control=`<textarea ${base} rows="3" maxlength="4000">${escapeHtml(value??'')}</textarea>`;
 else if(['class','supplier','fuel','gearbox','availability'].includes(type)) {
  const extraOptions={fuel:fuelOptions.map(v=>[v,v]),gearbox:transmissionOptions.map(v=>[v,v]),availability:[['In_prep','In preparation'],['Available','Available'],['Arriving_soon','Arriving soon'],['Reserved','Reserved — deposit must be recorded'],['Inactive','Hidden / inactive'],...(vatActive?.completed_at||vatRecoveringSold?[['Sold',vatActive?.completed_at?'Sold — completed':'Sold — accounting review pending']]:[])]};
  const opts=extraOptions[type]||(type==='class'?[['','Select classification'],['margin','VAT Margin'],['qualifying','VAT qualifying — normal VAT'],['unconfirmed','Other / unconfirmed — cannot complete sale']]:[['','Select supplier type'],['vat_registered','VAT-registered business'],['private','Private seller'],['other','Other — check eligibility']]);
  control=`<select ${base}>${opts.map(([v,t])=>`<option value="${v}" ${value===v?'selected':''}>${t}</option>`).join('')}</select>`;
 }else control=`<input ${base} type="${type==='money'?'text':type}" ${type==='money'?'inputmode="decimal" placeholder="0.00"':''} maxlength="4000" value="${escapeHtml(value??'')}">`;
 return `<label class="vat-field" for="${id}"><span>${escapeHtml(label)}${required?' <b aria-label="required">*</b>':''}</span>${control}<small class="vat-field-error" id="vat-error-${k}" data-error="${k}"></small></label>`;
}
const vatAdvertFields = [
 ['Advert','Price','Advertised asking price (£)','money'],['Advert','Mileage','Mileage','text'],
 ['Advert','MOT_Date','MOT expiry date','date'],['Advert','Engine_size','Engine size (litres)','text'],
 ['Advert','Fuel_type','Fuel','fuel'],['Advert','Transmission','Transmission','gearbox'],
 ['Advert','V5C_number','V5C document reference','text'],['Advert','HPI_report_number','HPI report reference','text'],
 ['Advert','ETA_in_stock','Expected / actual stock arrival','date'],['Advert','Status','Website availability','availability'],
 ['Advert','Short_Description','Short advert description','textarea'],['Advert','Full_Description','Full advert description','textarea']
];
function vatAdvertCollect(){return Object.fromEntries(vatAdvertFields.map(([,k])=>[k,vatForm.elements.namedItem('advert_'+k)?.value??vatAdvert[k]??'']));}
function vatDraw(data={},isNew=false) {
 delete vatForm.dataset.imported;
 vatDialog.classList.toggle('vat-new',isNew);
 vatForm.innerHTML=['Vehicle','Purchase','Advert','Deposit','Sale'].filter(group=>!isNew||['Vehicle','Purchase','Advert'].includes(group)).map((g,i)=>`<fieldset id="vat-section-${g}" role="tabpanel" aria-labelledby="vat-tab-${g}"><legend><span>0${i+1}</span> ${g==='Sale'?'Sale stock-book check':g}</legend>${g==='Purchase'?'<p class="vat-help">Use the supplier invoice, not the auction listing. Enter eligible vehicle consideration; check auction fees against their invoice treatment. Exclude repair and preparation costs from the Margin Scheme purchase price. Retain the invoice copy for at least six years, and longer while unsold.</p>':''}${g==='Deposit'?'<p class="vat-help">A deposit reserves the vehicle; it does not complete the sale. Review its VAT tax point in Zoho when received.</p>':''}${g==='Sale'?'<p class="vat-help">Record the completed sale date, buyer, total consideration, Zoho invoice number and evidence reference. Invoices are managed in Zoho; this system checks the stock-book record. Use the agreed total, not the advertised price. Standard-rate UK transactions only. Other rates, imports, linked insurance and special cases need separate review.</p>':''}<div class="vat-grid">${g==='Advert'?vatAdvertFields.map(([,k,l,t])=>vatControl('advert_'+k,l,t,vatAdvert[k],false)).join(''):vatFields.filter(f=>f[0]===g).map(([,k,l,t,r])=>vatControl(k,l,t,data[k],r)).join('')}</div></fieldset>`).join('');
 document.getElementById('vatSections').innerHTML=['Vehicle','Purchase','Advert',...(!isNew?['Deposit','Sale']:[])].map(g=>`<button type="button" class="vat-section-link" id="vat-tab-${g}" role="tab" aria-controls="vat-section-${g}" data-section="${g}">${g}</button>`).join('');
 document.getElementById('vatSave').textContent=isNew?'Create car & purchase record':vatActive?.stock_no==null?'Record purchase for this vehicle':'Save vehicle record';
 document.getElementById('vatComplete').hidden=isNew||!!vatActive?.completed_at;
 document.getElementById('vatReserve').hidden=isNew||!!vatActive?.completed_at||vatRecoveringSold;
 document.getElementById('vatHistoricalReview').hidden=!vatRecoveringSold;
 document.getElementById('vatSave').hidden=!!vatActive?.completed_at;
 document.getElementById('vatSync').hidden=!vatActive?.completed_at||!!vatActive?.synced;
 if(!isNew){
  for(const k of ['description','registration','vin'])vatForm.elements.namedItem(k).readOnly=vatActive?.stock_no!=null||!!vatActive?.data[k];
  vatForm.elements.namedItem('unregistered').disabled=vatActive?.stock_no!=null||!!vatActive?.data.registration;
 }
 if(vatRecoveringSold)vatForm.elements.namedItem('advert_Status').disabled=true;
 if(vatActive?.completed_at)vatForm.querySelectorAll('input,select,textarea').forEach(e=>e.disabled=true);
 const preview=document.createElement('div');preview.id='vatCalculationPreview';preview.className='vat-help';vatForm.appendChild(preview);vatPreview();
 if(!vatActive?.completed_at){
   const panel=vatForm.querySelector('#vat-section-Purchase');
   if(panel){
     const button=document.createElement('button');
     button.type='button';button.className='admin-btn';button.textContent='Read purchase receipt or invoice';
     button.onclick=()=>documentAssistant('purchase');
     panel.querySelector('legend').after(button);
   }
 }
 vatActivateSection(vatSection,false);vatDateLimits();
 vatDirty=false;
}
function vatCollect(){const d={};for(const [,k,,t]of vatFields){const e=vatForm.elements.namedItem(k);if(e)d[k]=t==='check'?e.checked:e.value;}return d;}
function vatErrors(e){
 vatForm.querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));
 vatForm.querySelectorAll('[data-error]').forEach(el=>el.textContent='');
 let first;
 for(const [k,msg]of Object.entries(e.fields||{})){const el=vatForm.elements.namedItem(k);if(el){el.setAttribute('aria-invalid','true');first||=el;const hint=vatForm.querySelector(`[data-error="${k}"]`);if(hint)hint.textContent=msg;}}
 first=vatForm.querySelector('[aria-invalid=true]');
 if(first)vatActivateSection(first.closest('fieldset').id.replace('vat-section-',''),false);
 vatStatus(e.fields?`Please complete ${Object.keys(e.fields).length} highlighted detail${Object.keys(e.fields).length===1?'':'s'}. Your other entries are preserved.`:e.message,true);vatSectionErrors();first?.focus();
}
function vatShow(title){document.getElementById('vatTitle').textContent=title;vatDialog.showModal();vatForm.querySelector('fieldset:not([hidden]) input:not(:disabled),fieldset:not([hidden]) select:not(:disabled),fieldset:not([hidden]) textarea:not(:disabled)')?.focus();}
async function scanStockPurchase(id,button){
 const row=button.closest('tr');
 if(row.dataset.unsavedPurchaseEdits){
   alert('Save your stock row edits before scanning so the purchase form uses your latest details.');
   return;
 }
 button.disabled=true;
 try {await openVat(id,{},'Purchase',true);}
 finally {button.disabled=false;}
}
document.getElementById('stockTable')?.addEventListener('input',event=>{
 const row=event.target.closest('tr[data-id]');
 if(row)row.dataset.unsavedPurchaseEdits='1';
});
async function openVat(id, pendingFields = {}, section = 'Vehicle', scan=false) {
 try {
  const j=await vatRequest('car/'+id);
  const current={...(lastCars.find(c=>c.id===id)||{}),...(j.vehicle||{})};
  if(scan && (j.record?.completed_at || j.historicalReview?.active || normaliseStatus(current.Status)==='Sold')){
    alert('This vehicle is closed or sold. Use Accounts to review it.');return;
  }
  if(j.historicalReview?.active){await openHistoricalReview(id,j);return;}
  vatSection=section;
  vatActive=j.record||{car_id:id,stock_no:null,revision:null,completed_at:null,data:{description:current.Make_Model||'',registration:current.Registration||'',vin:current.VIN||''}};
  vatRecoveringSold=normaliseStatus(current.Status)==='Sold'&&!vatActive.completed_at;
  vatNewFields=null;
  vatAdvert={...current,...(j.record?.advert_pending?j.record.data.advert||{}:{}),...pendingFields};
  // A Sold selection opens the check; it never becomes a draft advert status.
  // An already-Sold recovery retains the actual website status throughout.
  if(vatRecoveringSold)vatAdvert.Status='Sold';
  else if(vatAdvert.Status==='Sold'&&!vatActive.completed_at)vatAdvert.Status=current.Status||'';
  vatDraw(vatActive.data);
  vatShow(vatActive.stock_no==null?`Record purchase · ${vatActive.data.description}`:`Stock ${String(vatActive.stock_no).padStart(6,'0')} · ${vatActive.data.description}`);
  if(scan)documentAssistant('purchase');
  vatStatus(vatActive.completed_at?`Stock-book entry completed · Zoho invoice ${vatActive.snapshot.salesInvoice}. ${vatActive.synced?'Website status synchronised.':'Website status sync pending — use Retry website sync.'}`:vatRecoveringSold?'Already Sold: verify the actual sale date against the invoice. For sales on or after 1 November 2026, record the original purchase and completed sale details. Earlier sales need separate historical review. Unknown facts stay blank; saving a purchase does not change the Sold status.':section==='Deposit'?(vatActive.stock_no==null?'Complete the original purchase details and deposit fields, then choose Record deposit & reserve.':'Enter the deposit date, amount and payment reference, then choose Record deposit & reserve.'):vatActive.stock_no==null?'This vehicle needs its original purchase details, even if acquired before the VAT upgrade. Enter verified invoice information; no accounting dates or prices have been assumed. Complete the sale check before marking Sold.':'Purchase recorded. Add sale details when ready; required fields are checked again before completion.');
 }catch(e){alert(e.message);}
}
window.openVat=openVat;
async function beginVatPurchase(fields) {
 vatSection='Vehicle';vatActive=null;vatRecoveringSold=false;vatNewFields=fields;vatAdvert={...fields};vatCreateKey=crypto.randomUUID();
 vatDraw({description:fields.Make_Model,registration:fields.Registration,vin:fields.VIN},true);
 vatShow('New acquisition');vatStatus('Complete the purchase record from the invoice. Advert details are carried across; dates, consideration and supplier classification must be entered.');
}
async function vatCommit(complete=false,reserve=false) {
 const buttons=vatDialog.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 try {
  const data=vatCollect();
  const vehicle={...vatAdvertCollect(),Make_Model:data.description,Registration:data.registration,VIN:data.vin};
  if(vatRecoveringSold)vehicle.Status='Sold';
  if(vatForm.dataset.imported){
    const original=JSON.stringify([data,vatAdvertCollect()]);
    const records=(await vatRequest('stock')).records;
    if(!vatDialog.open || original!==JSON.stringify([vatCollect(),vatAdvertCollect()]))throw Error('Form changed. Review and retry.');
    checkImportedDuplicates(data,records,lastCars,vatActive?.car_id);
    const summary=vatFields.filter(([,k])=>data[k]).map(([,k,label])=>label+' · '+data[k]);
    if(!confirm(['Approve saving these details after checking the original documents?',...summary].join('\n')))return;
  }
  if(complete&&!confirm(vatRecoveringSold?'Complete the accounting recovery using the original purchase records and verified Zoho sales invoice? The vehicle stays Sold and the stock-book record will be locked.':'Check this completed sale against its Zoho invoice and mark Sold? The stock-book record will be locked. No invoice will be created.'))return;
  let out;
  if(vatNewFields){
   const r=await fetch('/api/create',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields:vehicle,purchase:data,requestKey:vatCreateKey})});
   out=await r.json();if(!r.ok){const e=new Error(out.error||'Create failed');e.fields=out.errors;throw e;}
   newCarDraft=null;vatDirty=false;vatDialog.close();await loadStock();refreshPublicStockCache();await openVat(out.id);return;
  }
  if(vatActive.stock_no==null){
   out=await vatRequest(`car/${vatActive.car_id}/enrol`,{data,vehicle});
   if(out.alreadyEnrolled)throw new Error('Another request has already recorded this purchase. Your entries are still shown; copy any unsaved details, then reopen Accounts to review the current record.');
   vatActive=out.record;
   for(const key of ['description','registration','vin']){
    const field=vatForm.elements.namedItem(key);if(field)field.readOnly=true;
   }
   const unregistered=vatForm.elements.namedItem('unregistered');if(unregistered)unregistered.disabled=true;
   document.getElementById('vatSave').textContent='Save vehicle record';
   // Keep the form untouched until the sale passes validation. This preserves
   // typed sale details if purchase enrollment succeeds but completion fails.
   if(!complete&&!reserve){
    vatAdvert=vehicle;vatDirty=false;vatDraw(out.record.data);
    vatStatus(vatRecoveringSold?'Purchase recorded. The vehicle stays Sold; verify and complete the applicable sale details.':'Original purchase recorded. Complete the sale check when ready.');
    await loadStock();await loadVatStock();return;
   }
  }
  out=await vatRequest(`car/${vatActive.car_id}${complete?'/complete':''}`,{revision:vatActive.revision,data,vehicle});
  vatActive=out.record;vatAdvert=vehicle;vatDirty=false;vatDraw(out.record.data);
  if(reserve){const ok=await quickStatusUpdate(vatActive.car_id,'Reserved');if(!ok){vatStatus('Accounting details saved; reservation status was not updated. Check the deposit details and retry.',true);return;}}
  vatStatus(complete?`Stock-book entry completed · Zoho invoice ${vatActive.snapshot.salesInvoice}. ${out.synced?'Vehicle marked Sold.':'Website sync pending; use Retry website sync.'}`:reserve?'Deposit recorded. Vehicle reserved.':out.vehicleSynced===false?'Stock book saved; advert sync is pending. Reopen and save to retry.':'Vehicle and stock-book details saved.');
  await loadStock();await loadVatStock();if(complete)refreshPublicStockCache();
 }catch(e){vatErrors(e);}finally{buttons.forEach(b=>b.disabled=false);}
}
function vatClose(){if(vatDirty&&!confirm('Close without saving your accounting changes?'))return;vatDialog.close();vatDirty=false;}
vatForm?.addEventListener('input',()=>{vatDirty=true;vatPreview();vatDateLimits();});
vatForm?.addEventListener('submit',e=>{e.preventDefault();vatCommit();});
vatDialog?.addEventListener('cancel',e=>{e.preventDefault();vatClose();});
document.getElementById('vatClose')?.addEventListener('click',vatClose);
document.getElementById('vatSave')?.addEventListener('click',()=>vatCommit());
document.getElementById('vatReserve')?.addEventListener('click',()=>vatCommit(false,true));
document.getElementById('vatComplete')?.addEventListener('click',()=>vatCommit(true));
document.getElementById('vatSync')?.addEventListener('click',async()=>{try{await vatRequest(`car/${vatActive.car_id}/sync`,{});await openVatRefresh();await loadStock();refreshPublicStockCache();}catch(e){vatErrors(e);}});
async function openVatRefresh(){const j=await vatRequest('car/'+vatActive.car_id);vatActive=j.record;vatDraw(vatActive.data);vatStatus(vatActive.synced?'Website status synchronised.':'Still pending — check the Worker configuration and retry.',!vatActive.synced);}
window.addEventListener('beforeunload',e=>{if(vatDirty||vatHistoricalDirty){e.preventDefault();e.returnValue='';}});
function vatFilteredRecords(records){
 const from=document.getElementById('vatDateFrom').value,to=document.getElementById('vatDateTo').value,basis=document.getElementById('vatDateBasis').value,kind=document.getElementById('vatClassFilter').value;
 if(from&&to&&from>to)throw new Error('The From date must not be after the To date.');
 return records.filter(r=>{const d=r.snapshot?.data||r.data,date=basis==='saleDate'?(r.completed_at?d.saleDate:''):d.purchaseDate;return (!kind||d.purchaseClass===kind)&&(!from||date>=from)&&(!to||!!date&&date<=to)&&(basis!=='saleDate'||!!r.completed_at);});
}
function vatRangeLabel(){return `${document.getElementById('vatDateBasis').selectedOptions[0].textContent} · ${document.getElementById('vatDateFrom').value||'Beginning'} to ${document.getElementById('vatDateTo').value||'Present'} · ${document.getElementById('vatClassFilter').selectedOptions[0].textContent}`;}
function renderVatStock(){
 const el=document.getElementById('vatStockRows'),note=document.getElementById('vatReportNote');
 try{const records=vatFilteredRecords(vatRecords);note.textContent=`${records.length} entries · ${vatRangeLabel()}`;
 el.innerHTML=records.length?records.map(r=>`<button class="vat-ledger-row" onclick="openVat('${escapeHtml(r.car_id)}')"><span class="vat-number">${String(r.stock_no).padStart(6,'0')}</span><span><strong>${escapeHtml(r.data.description)}</strong><small>${escapeHtml(r.data.registration||r.data.vin)} · ${escapeHtml(r.data.supplierName)}</small></span><span>${r.data.purchaseClass==='margin'?'VAT Margin':r.data.purchaseClass==='qualifying'?'VAT qualifying':'Review required'}</span><span class="vat-pill">${r.completed_at?r.synced?'Completed':'Sync pending':'Purchased'}</span></button>`).join(''):'No stock-book entries match this selection. Review Sold vehicles below for missing accounting records.';
 }catch(e){el.textContent='';note.textContent=e.message;}
}
function renderVatRecovery(){
 const el=document.getElementById('vatRecoveryRows');if(!el)return;
 el.replaceChildren();
 if(!vatRecovery.length){el.textContent='No Sold vehicles are awaiting an accounting or historical-sale review.';return;}
 for(const item of vatRecovery){
  const card=document.createElement('article');card.className='vat-review-card';
  const name=document.createElement('strong');name.textContent=item.description||'Vehicle';
  const identity=document.createElement('p');identity.textContent=item.registration||item.vin||item.car_id;
  const reason=document.createElement('p');reason.className='admin-muted';reason.textContent=item.reason||'Verify the invoice sale date and applicable accounting records.';
  const actions=document.createElement('div');actions.className='vat-actions';
  const accounts=document.createElement('button');accounts.type='button';accounts.className='admin-btn primary';accounts.textContent='Record purchase and sale';accounts.addEventListener('click',()=>openVat(item.car_id,{},'Sale'));
  const historical=document.createElement('button');historical.type='button';historical.className='admin-btn ghost';historical.textContent='Review sale before VAT registration';historical.addEventListener('click',()=>openHistoricalReview(item.car_id));
  actions.append(accounts,historical);card.append(name,identity,reason,actions);el.appendChild(card);
 }
}
async function loadVatStock(){
 const el=document.getElementById('vatStockRows'),recovery=document.getElementById('vatRecoveryRows');
 el.textContent='Loading private stock book…';if(recovery)recovery.textContent='Checking all Sold vehicles…';
 try{const out=await vatRequest('stock');vatRecords=out.records||[];vatRecovery=out.recovery||[];renderVatStock();renderVatRecovery();}
 catch(e){vatRecords=[];vatRecovery=[];el.textContent=e.message;if(recovery)recovery.textContent='Recovery check unavailable. Refresh to retry; no complete audit is assumed.';}
}
function historicalReviewStatus(message,bad=false){
 const note=document.getElementById('vatHistoricalNote');note.textContent=message;note.classList.toggle('vat-error',bad);
}
function historicalReviewErrors(error){
 const form=document.getElementById('vatHistoricalForm');
 for(const field of form.querySelectorAll('[aria-invalid]'))field.removeAttribute('aria-invalid');
 for(const hint of form.querySelectorAll('[data-history-error]'))hint.textContent='';
 let first;
 for(const [key,message]of Object.entries(error.fields||{})){
  const field=form.elements.namedItem(key),hint=form.querySelector(`[data-history-error="${key}"]`);
  if(field){field.setAttribute('aria-invalid','true');first||=field;}if(hint)hint.textContent=message;
 }
 historicalReviewStatus(error.message||'Historical-sale review could not be saved.',true);first?.focus();
}
async function openHistoricalReview(id,loaded){
 try{
  const out=loaded||await vatRequest('car/'+id),vehicle=out.vehicle||lastCars.find(c=>c.id===id)||{};
  if(!out.historicalReview?.active&&(normaliseStatus(vehicle.Status)!=='Sold'||out.record?.completed_at)){alert('Historical-sale review is available only for a Sold vehicle without a completed VAT entry.');return;}
  vatHistoricalCar=id;vatHistoricalReview=out.historicalReview?.active?out.historicalReview:null;
  const dialog=document.getElementById('vatHistoryDialog'),form=document.getElementById('vatHistoricalForm');form.reset();
  for(const field of form.querySelectorAll('[aria-invalid]'))field.removeAttribute('aria-invalid');
  for(const hint of form.querySelectorAll('[data-history-error]'))hint.textContent='';
  document.getElementById('vatHistoricalTitle').textContent=`Historical sale review · ${vehicle.Make_Model||vehicle.Registration||id}`;
  document.getElementById('vatHistoricalEntry').hidden=!!vatHistoricalReview;
  document.getElementById('vatHistoricalOutcome').hidden=!vatHistoricalReview;
  document.getElementById('vatHistoricalSave').hidden=!!vatHistoricalReview;
  document.getElementById('vatHistoricalRevoke').hidden=!vatHistoricalReview;
  const facts=document.getElementById('vatHistoricalFacts');facts.replaceChildren();
  if(vatHistoricalReview){
   for(const [label,value]of [['Verified sale date',vatHistoricalReview.sale_date],['Retained evidence',vatHistoricalReview.evidence],['Reviewed by',vatHistoricalReview.actor],['Reviewed at',vatHistoricalReview.reviewed_at]]){
    const term=document.createElement('dt');term.textContent=label;const detail=document.createElement('dd');detail.textContent=value;facts.append(term,detail);
   }
  }
  historicalReviewStatus(vatHistoricalReview?.matchesCurrentIdentity===false?'The vehicle identity has changed since this active review. Revoke the review with a reason, then check the correct vehicle records before proceeding.':vatHistoricalReview?'This sale was reviewed as occurring before VAT registration. The review is retained separately from VAT stock-book entries and is excluded from VAT exports. Revoke it with a reason if the evidence or vehicle status needs correction.':'Enter the actual completed sale date and retained evidence reference. This action records a historical review only; it does not complete a VAT sale or change the website status.');
  vatHistoricalDirty=false;
  if(!dialog.open)dialog.showModal();
  document.getElementById(vatHistoricalReview?'vatHistoricalReason':'vatHistoricalSaleDate').focus();
 }catch(e){alert(e.message);}
}
async function saveHistoricalReview(){
 const dialog=document.getElementById('vatHistoryDialog'),form=document.getElementById('vatHistoricalForm'),buttons=dialog.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 try{
  const body={saleDate:form.elements.namedItem('saleDate').value,evidence:form.elements.namedItem('evidence').value,confirmed:form.elements.namedItem('confirmed').checked};
  await vatRequest(`car/${vatHistoricalCar}/historical-review`,body);
  vatHistoricalDirty=false;dialog.close();
  await loadVatStock();
  const note=document.getElementById('vatReportNote');note.textContent+=' Historical-sale review saved; the vehicle is excluded from VAT recovery.';
 }catch(e){historicalReviewErrors(e);}finally{buttons.forEach(b=>b.disabled=false);}
}
async function revokeHistoricalReview(){
 const form=document.getElementById('vatHistoricalForm'),reason=form.elements.namedItem('reason').value;
 if(!reason.trim()){historicalReviewErrors(Object.assign(new Error('Enter the reason for revoking this review.'),{fields:{reason:'Required'}}));return;}
 if(!confirm('Revoke this historical-sale review and return this vehicle to accounting review? The original review and this reason remain in the audit history.'))return;
 const dialog=document.getElementById('vatHistoryDialog'),buttons=dialog.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 try{
  await vatRequest(`car/${vatHistoricalCar}/historical-revoke`,{reviewId:vatHistoricalReview.review_id,reason});
  const id=vatHistoricalCar;vatHistoricalDirty=false;vatHistoricalReview=null;dialog.close();await loadVatStock();await openVat(id,{},'Sale');
 }catch(e){historicalReviewErrors(e);}finally{buttons.forEach(b=>b.disabled=false);}
}
function closeHistoricalReview(){
 if(vatHistoricalDirty&&!confirm('Close without saving your historical-sale review changes?'))return;
 document.getElementById('vatHistoryDialog').close();vatHistoricalDirty=false;
}
window.openHistoricalReview=openHistoricalReview;
document.getElementById('vatHistoricalReview')?.addEventListener('click',()=>{
 if(vatDirty&&!confirm('Open historical-sale review without saving these accounting changes?'))return;
 const id=vatActive.car_id;vatDirty=false;vatDialog.close();openHistoricalReview(id);
});
document.getElementById('vatHistoricalForm')?.addEventListener('input',()=>{vatHistoricalDirty=true;});
document.getElementById('vatHistoricalForm')?.addEventListener('submit',e=>{e.preventDefault();saveHistoricalReview();});
document.getElementById('vatHistoryDialog')?.addEventListener('cancel',e=>{e.preventDefault();closeHistoricalReview();});
document.getElementById('vatHistoricalClose')?.addEventListener('click',closeHistoricalReview);
document.getElementById('vatHistoricalSave')?.addEventListener('click',saveHistoricalReview);
document.getElementById('vatHistoricalRevoke')?.addEventListener('click',revokeHistoricalReview);
for(const id of ['vatDateFrom','vatDateTo','vatDateBasis','vatClassFilter'])document.getElementById(id)?.addEventListener('change',renderVatStock);
document.getElementById('vatClearRange')?.addEventListener('click',()=>{document.getElementById('vatDateFrom').value='';document.getElementById('vatDateTo').value='';renderVatStock();});
document.getElementById('vatRefresh')?.addEventListener('click',loadVatStock);
function vatDownload(name,text,type){const u=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function vatCsvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)&&! /^-?\d+(\.\d+)?$/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
document.getElementById('vatExport')?.addEventListener('click',async()=>{try{
 const records=vatFilteredRecords((await vatRequest('stock')).records);
 const headers=['Stock number','State','Zoho sales invoice','Purchase date','Seller','Seller address','Purchase invoice','Purchase evidence','Supplier class','Purchase gross GBP','Purchase VAT GBP','Registration','VIN','Description','Deposit date','Deposit GBP','Deposit reference','Sale date','Buyer','Buyer address','Sale GBP','Margin GBP','Output VAT GBP','Computed VAT GBP','VAT rounding adjustment GBP','Adjustment reason','Sale evidence'];
 const lines=[headers,...records.map(r=>{const d=r.snapshot?.data||r.data,c=r.snapshot?.calculation;return [r.stock_no,r.completed_at?'Completed':'Purchased',d.salesInvoice||'',d.purchaseDate,d.supplierName,d.supplierAddress,d.purchaseInvoice,d.purchaseEvidence,d.purchaseClass,d.purchasePrice,d.purchaseVat,d.registration,d.vin,d.description,d.depositDate,d.depositAmount,d.depositReference,d.saleDate,d.buyerName,d.buyerAddress,d.salePrice,c?(c.margin/100).toFixed(2):'',c?(c.vat/100).toFixed(2):'',c?((c.computedVat??c.vat)/100).toFixed(2):'',c?((c.adjustment||0)/100).toFixed(2):'',d.vatAdjustmentReason,d.saleEvidence];})];
 vatDownload('project55-private-stock-book.csv','\ufeff'+lines.map(l=>l.map(vatCsvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}catch(e){alert(e.message);}});


function vatPreview(){
 const el=document.getElementById('vatCalculationPreview');if(!el)return;
 const d=vatCollect(),parse=v=>/^\d{1,9}(\.\d{1,2})?$/.test(v||'')?Math.round(Number(v)*100):null;
 const purchase=parse(d.purchasePrice),sale=parse(d.salePrice);
 if(purchase===null||sale===null){el.textContent='';return;}
 const margin=sale-purchase,vat=Math.round((d.purchaseClass==='margin'?Math.max(0,margin):sale)/6);
 el.textContent=!['margin','qualifying'].includes(d.purchaseClass)?'Select and verify VAT treatment before completion.':`Private calculation · Purchase £${(purchase/100).toFixed(2)} · Sale £${(sale/100).toFixed(2)} · Margin £${(margin/100).toFixed(2)} · ${d.purchaseClass==='margin'?'VAT on positive margin':'Normal output VAT'} £${(vat/100).toFixed(2)}. Repairs and preparation are excluded from this margin.${d.vatRecorded?' Zoho amount entered: £'+d.vatRecorded+'; only a 1p explained rounding difference is accepted.':''}`;
}

document.getElementById('vatSections')?.addEventListener('click',e=>{const b=e.target.closest('[data-section]');if(b)vatActivateSection(b.dataset.section,true);});
table?.addEventListener('change',async e=>{
 if(!e.target.matches('td.col-status select')||e.target.value!=='Sold')return;
 const tr=e.target.closest('tr'),id=tr?.dataset.id;
 if(!id)return;
 const previous=normaliseStatus(lastCars.find(c=>c.id===id)?.Status||'Available');
 e.target.value=previous;
 await markSold(id);
});

function vatReportLines(r){
 const d=r.snapshot?.data||r.data,c=r.snapshot?.calculation,gbp=n=>'GBP '+(n/100).toFixed(2);
 return [
  `Stock ${String(r.stock_no).padStart(6,'0')} | ${d.description}`,
  `Registration: ${d.registration||'Unregistered'} | VIN: ${d.vin||'Not recorded'}`,
  `VAT treatment: ${d.purchaseClass} | State: ${r.completed_at?'Completed':'Purchased — no completed sale'}`,
  `Purchased: ${d.purchaseDate} | Invoice: ${d.purchaseInvoice} | Consideration: GBP ${d.purchasePrice}`,
  `Seller: ${d.supplierName}`,
  r.completed_at?`Sold: ${d.saleDate} | Zoho invoice: ${d.salesInvoice} | Consideration: GBP ${d.salePrice}`:'Sale: not completed',
  r.completed_at?`Buyer: ${d.buyerName}`:'Buyer: —',
  c?`Margin: ${gbp(c.margin)} | Output VAT: ${gbp(c.vat)} | VAT rate: ${c.rate}%${c.adjustment?' | Rounding: '+gbp(c.adjustment)+' — '+(d.vatAdjustmentReason||''):''}`:'Margin / VAT: not finalised'
 ];
}
async function vatReportRecords(){const records=vatFilteredRecords((await vatRequest('stock')).records);if(!records.length)throw new Error('No stock-book entries match the selected range.');return records;}
document.getElementById('vatPrint')?.addEventListener('click',async()=>{
 const w=window.open('','_blank');if(!w){alert('Allow the stock-book print window to open.');return;}
 w.document.write('<p>Preparing private stock-book report…</p>');
 try{const records=await vatReportRecords();w.document.open();w.document.write(`<!doctype html><html><head><title>Project 55 Motors — VAT stock book</title><style>body{font:13px Arial;color:#16263c;max-width:950px;margin:30px auto;padding:15px}h1{border-bottom:3px solid #2360a4;padding-bottom:20px}article{break-inside:avoid;border:1px solid #bdc8d6;border-radius:8px;padding:18px;margin:15px 0}p{line-height:1.6;white-space:pre-wrap}small{color:#506079}@media print{button{display:none}}</style></head><body><h1>PROJECT 55 MOTORS · VAT STOCK BOOK</h1><p>${escapeHtml(vatRangeLabel())}</p><small>Private accounting report · Generated ${escapeHtml(new Date().toISOString())} · ${records.length} entries · Not a sales invoice or VAT return</small>${records.map(r=>`<article>${vatReportLines(r).map((line,i)=>i===0?`<h2>${escapeHtml(line)}</h2>`:`<p>${escapeHtml(line)}</p>`).join('')}</article>`).join('')}<button onclick="window.print()">Print stock book</button></body></html>`);w.document.close();w.focus();w.print();}
 catch(e){w.close();alert(e.message);}
});
let vatPdfFont;
document.getElementById('vatPdf')?.addEventListener('click',async e=>{
 const button=e.currentTarget;button.disabled=true;
 try{
  const records=await vatReportRecords(),reportRange=vatRangeLabel();
  if(!window.jspdf?.jsPDF)throw new Error('The local PDF library is unavailable. Install the vendor assets with the dashboard.');
  if(!vatPdfFont){const r=await fetch('/vendor/DejaVuSans.ttf');if(!r.ok)throw new Error('The local PDF font is unavailable.');const bytes=new Uint8Array(await r.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));vatPdfFont=btoa(binary);}
  const doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});doc.addFileToVFS('DejaVuSans.ttf',vatPdfFont);doc.addFont('DejaVuSans.ttf','P55','normal');doc.setFont('P55');
  const heading=()=>{doc.setTextColor(20,38,65);doc.setFontSize(15);doc.text('PROJECT 55 MOTORS · VAT STOCK BOOK',15,18);doc.setFontSize(8);doc.text(doc.splitTextToSize(reportRange,180),15,26);doc.text('Private accounting report. Not a sales invoice or VAT return.',15,37);};
  heading();let y=48;
  for(const r of records){
   const lines=vatReportLines(r).flatMap((line,i)=>{doc.setFontSize(i===0?11:9);return doc.splitTextToSize(line,174);});
   const height=lines.length*5+12;
   if(y+height>275){doc.addPage();heading();y=48;}
   doc.setDrawColor(182,198,218);doc.roundedRect(13,y-5,184,Math.min(height,225),2,2);doc.setFontSize(9);
   for(const line of lines){if(y>275){doc.addPage();heading();y=48;}doc.text(line,18,y);y+=5;}y+=15;
  }
  const pages=doc.getNumberOfPages();for(let n=1;n<=pages;n++){doc.setPage(n);doc.setFontSize(8);doc.text(`Generated ${new Date().toISOString()} · Page ${n} of ${pages}`,15,290);}
  doc.save('project55-vat-stock-book.pdf');
 }catch(error){alert(error.message);}finally{button.disabled=false;}
});

function vatActivateSection(section,focus=false){
 const panels=[...vatForm.querySelectorAll('fieldset')];
 if(!panels.some(p=>p.id==='vat-section-'+section))section='Vehicle';
 vatSection=section;
 for(const p of panels)p.hidden=p.id!=='vat-section-'+section;
 for(const button of document.querySelectorAll('#vatSections [data-section]')){
  const selected=button.dataset.section===section;button.classList.toggle('is-active',selected);button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
 }
 const preview=document.getElementById('vatCalculationPreview');if(preview)preview.hidden=section!=='Sale';
 const body=vatDialog.querySelector('.vat-body');if(body)body.scrollTop=0;
 if(focus)document.getElementById('vat-tab-'+section)?.focus();
}
function vatSectionErrors(){for(const b of document.querySelectorAll('#vatSections [data-section]')){
 const n=document.getElementById('vat-section-'+b.dataset.section)?.querySelectorAll('[aria-invalid=true]').length||0;
 b.classList.toggle('has-errors',n>0);b.textContent=b.dataset.section+(n?' · '+n:'');
}}
document.getElementById('vatSections')?.addEventListener('keydown',e=>{
 const buttons=[...document.querySelectorAll('#vatSections [data-section]')],i=buttons.indexOf(e.target);if(i<0)return;
 let n;if(e.key==='ArrowRight')n=(i+1)%buttons.length;else if(e.key==='ArrowLeft')n=(i-1+buttons.length)%buttons.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=buttons.length-1;else return;
 e.preventDefault();vatActivateSection(buttons[n].dataset.section,true);
});
function vatDateLimits(){
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/London'});
 for(const key of ['purchaseDate','saleDate','depositDate']){const el=vatForm.elements.namedItem(key);if(el)el.max=today;}
 const sale=vatForm.elements.namedItem('saleDate'),purchase=vatForm.elements.namedItem('purchaseDate');
 if(sale)sale.min=purchase?.value&&purchase.value>'2026-11-01'?purchase.value:'2026-11-01';
}
vatForm?.addEventListener('focusout',e=>{
 const el=e.target;if(!el.name||el.disabled||el.readOnly)return;
 if(el.name==='registration'||el.name==='vin'){el.value=el.value.trim().toUpperCase().replace(/\s+/g,el.name==='vin'?'':' ');}
 if(el.dataset.kind==='money'){
  const raw=el.value.trim(),clean=raw.replace(/^£\s*/, '');
  if(/^\d{1,9}(\.\d{1,2})?$/.test(clean)||/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(clean)){
   const [whole,fraction='']=clean.replaceAll(',','').split('.');el.value=whole+'.'+fraction.padEnd(2,'0');
  }
 }
 let message='';
 if(el.required&&(el.type==='checkbox'?!el.checked:!el.value.trim()))message='Required';
 else if(el.dataset.kind==='money'&&el.value&&!/^\d{1,9}(\.\d{1,2})?$/.test(el.value))message='Use pounds and pence, for example 6750.00';
 else if(el.type==='date'&&el.value&&(el.max&&el.value>el.max||el.min&&el.value<el.min))message='Choose a date within the permitted range';
 // Keep contextual server errors until the record is submitted again; do not
 // clear an eligibility or rounding error just because its field is non-empty.
 const previousHint=vatForm.querySelector(`[data-error="${el.name}"]`);
 if(!message && previousHint?.textContent==='Required'){el.removeAttribute('aria-invalid');previousHint.textContent='';}
 if(message){el.setAttribute('aria-invalid','true');const hint=vatForm.querySelector(`[data-error="${el.name}"]`);if(hint)hint.textContent=message;}
 vatSectionErrors();vatPreview();
});
function checkImportedDuplicates(data, records, cars, id) {
  const same=(a,b)=>!!documentKey(a)&&documentKey(a)===documentKey(b);
  if (!id && cars.some(c=>same(data.vin,c.VIN)||same(data.registration,c.Registration)))
    throw Error('Vehicle already in stock history. Check Accounts on the existing vehicle before continuing.');
  for(const row of records){
    if(id && row.car_id===id)continue;
    const other=row.data;
    if(!other)throw Error('Unable to check stock book.');
    if(same(data.salesInvoice,other.salesInvoice) ||
       (same(data.purchaseInvoice,other.purchaseInvoice)&&same(data.supplierName,other.supplierName)))
      throw Error('Invoice already in stock book. Review the existing entry.');
  }
}

function documentKey(value) {
  return String(value || '').toUpperCase().replace(/\s/g,'');
}
function documentPence(value) {
  return /^\d{1,8}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value)*100) : null;
}
function checkDocument(kind, draft, current) {
  const errors = [];
  for (const k of ['registration','vin']) {
    if (current[k] && draft[k] && documentKey(current[k]) !== documentKey(draft[k]))
      errors.push('Vehicle mismatch: '+k+'. Check the document.');
  }
  if(kind!=='purchase')return ['Purchase documents only.'];
  if (kind==='purchase' && (draft.hammer || draft.fees || /British Car Auctions|\bBCA\b/i.test(draft.supplierName))) {
    const [hammer,fees,total]=[draft.hammer,draft.fees,draft.purchasePrice].map(documentPence);
    if ([hammer,fees,total].includes(null) || hammer+fees!==total)
      errors.push('Check hammer, fees and total manually. The figures are incomplete or do not balance.');
  }
  return errors;
}
function documentAssistant(kind, adding=false) {
  if(kind!=='purchase')return;
  const modal=document.createElement('dialog');
  modal.style.cssText='width:min(900px,94vw);box-sizing:border-box;max-height:90dvh;overflow:auto;background:#101b30;color:#eef5ff;border:1px solid #475974;border-radius:16px;padding:22px';
  modal.innerHTML='<h2></h2><p>Upload a purchase receipt or invoice to fill in the vehicle and purchase details, or enter them manually.</p>'+
    '<p>PDF, JPEG or PNG · up to 5 MiB. Reading sends the entire file, including personal details, to the OpenAI API. Only send documents you are authorised to share. Keep the original separately.</p>'+
    '<input type="file" aria-label="Vehicle document" accept="application/pdf,image/jpeg,image/png" style="max-width:100%">'+
    '<p role="status"></p><div style="display:flex;gap:16px;flex-wrap:wrap"><div style="flex:1 1 280px;min-width:0"></div><div style="flex:1 1 280px;overflow-wrap:anywhere"></div></div>'+
    '<footer style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px"><button class="admin-btn primary">Send to OpenAI & read</button><button class="admin-btn primary" hidden>Fill selected fields</button><button class="admin-btn">Enter manually</button></footer>';
  const close=document.createElement('button');close.className='admin-btn';close.textContent='Cancel';close.onclick=()=>modal.close();modal.querySelector('footer').append(close);
  const [read,apply,manual]=modal.querySelectorAll('button');
  const file=modal.querySelector('input'), note=modal.querySelector('[role=status]');
  const footer=modal.querySelector('footer');
  footer.style.cssText='position:sticky;bottom:-22px;background:#101b30;padding:12px 0;display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid #475974;z-index:2';
  note.style.cssText='width:100%;margin:0;font-size:14px;line-height:1.4';
  footer.prepend(note);
  const [preview,review]=modal.querySelector('div').children;
  modal.querySelector('h2').textContent='Purchase receipt or invoice';
  const field=k=>vatForm.elements.namedItem(k);
  const current=adding?{}:vatCollect();
  if(!adding){
    modal.querySelector('h2').textContent='Scan document · '+(current.registration||current.description||'Purchase');
    modal.querySelector('p').textContent='Select a purchase receipt or invoice. Only empty fields can be filled. Review your changes before saving.';
  }
  let url, choices=[];
  const cancel=new AbortController();
  modal.onclose=()=>{cancel.abort();if(url)URL.revokeObjectURL(url);modal.remove();};
  manual.onclick=()=>{modal.close();if(adding)beginVatPurchase({Status:'In_prep'});};
  file.onchange=()=>{
    if(url)URL.revokeObjectURL(url);
    read.hidden=false;review.oninput=null;
    review.replaceChildren();preview.replaceChildren();apply.hidden=true;read.disabled=true;
    const f=file.files[0];
    if(!f || !f.size || f.size>5242880 || !['application/pdf','image/jpeg','image/png'].includes(f.type)){
      note.textContent='Choose a PDF, JPEG or PNG up to 5 MiB.';return;
    }
    url=URL.createObjectURL(f);
    const pdf=f.type==='application/pdf';
    const view=document.createElement(pdf?'iframe':'img');
    if(pdf)view.setAttribute('sandbox','');
    view.src=url;view.title='Original document';view.style.cssText='width:100%;height:48vh;object-fit:contain;border:0';
    const link=document.createElement('a');
    link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open original separately';link.style.color='#95ccff';
    preview.append(view,link);read.disabled=false;note.textContent='Check that the original is legible before sending.';
  };
  read.disabled=true;
  read.onclick=async()=>{
    file.disabled=read.disabled=true;apply.hidden=true;choices=[];review.replaceChildren();
    note.textContent='Reading document…';
    try {
      const encoded=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(Error('File unavailable.'));reader.readAsDataURL(file.files[0]);
      });
      const r=await fetch('/api/document-draft',{method:'POST',credentials:'same-origin',signal:cancel.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,file:encoded})});
      const out=await r.json();
      if(!r.ok || !out.draft)throw Error(out.error||'Reading unavailable. Use manual entry.');
      const raw=out.draft, d={...raw};
      const bca=/\bBCA\b|British Car Auctions/i.test(d.supplierName||'');
      const line=text=>{const p=document.createElement('p');p.textContent=text;review.append(p);return p;};
      const same=(a,b)=>!!documentKey(a)&&documentKey(a)===documentKey(b);
      const item=bca && (d.vehicleLine||'').trim().match(/^([A-Z0-9]{4,12}\/[A-Z0-9]{3,12})\s+([A-Z]{2}\d{2}\s?[A-Z]{3})\b/i);
      if(bca){
        if(d.vehicleLine)line('Item line read by AI · '+d.vehicleLine);
        if(item && (!d.registration || same(d.registration,item[1].split('/')[0]))){
          line('Registration read as '+(d.registration||'missing')+'. The item line suggests '+item[2]+'. Check against the invoice.');
          d.registration=item[2];
        }
        line('Check the supplier reference against the vehicle item line. Exclude the buyer account. Scanned: '+(raw.supplierStockNo||'—'));
        d.supplierStockNo=item?item[1]:'';
      }
      if(d.warning)line('Check against original · '+d.warning);
      if(d.vatWording)line('Check VAT wording · '+d.vatWording);
      const identity=item && raw.registration && !same(raw.registration,d.registration)?raw:d;
      const errors=checkDocument(kind,identity,current);
      const vinMatches=same(current.vin,d.vin)&&/^[A-HJ-NPR-Z0-9]{17}$/i.test(documentKey(current.vin));
      const conflict=current.registration && identity.registration && !same(current.registration,identity.registration);
      const correction=conflict && vinMatches;
      if(correction){
        const index=errors.findIndex(s=>s.startsWith('Vehicle mismatch: registration'));
        if(index>=0)errors.splice(index,1);
      }
      if(!adding && (current.registration || current.vin) &&
          !['registration','vin'].some(k=>same(current[k],d[k])) && !errors.length)
        errors.push('No matching registration or VIN. Check the vehicle and invoice.');
      if(d.hammer || d.fees)line('Hammer £'+(d.hammer||'—')+' + fees £'+(d.fees||'—')+' · Gross £'+(d.purchasePrice||'withheld'));
      function editor(title,value){
        const label=document.createElement('label'), input=document.createElement('input');
        label.textContent=title;input.value=value||'';
        input.style.cssText='display:block;width:100%;box-sizing:border-box;background:#091327;color:white;border:1px solid #7194bc;border-radius:7px;padding:9px;font-size:16px;margin:6px 0';
        label.append(input);review.append(label);return input;
      }
      let corrected,verified;
      if(correction){
        line('VIN matches. The scanned registration differs. Check both identifiers on the original. The saved registration will stay unchanged.');
        corrected=editor('Type the registration printed on the invoice','');
        const label=document.createElement('label');
        verified=document.createElement('input');verified.type='checkbox';
        label.append(verified,' I checked both the registration and VIN against the invoice.');review.append(label);
      }
      const allowed=['Vehicle','Purchase'];
      const fields=vatFields.filter(([group,k,,type])=>allowed.includes(group) &&
        !['check','class','supplier'].includes(type) && !/Evidence|AdjustmentReason/.test(k));
      for(const [group,k,label,type] of vatAdvertFields)
        if(['Mileage','MOT_Date','Engine_size'].includes(k))fields.push([group,'advert_'+k,label,type]);
      for(const [,k,label,type] of fields){
        const value=d[k];
        const stock=bca && k==='supplierStockNo';
        if(!value && !stock)continue;
        const el=adding?null:field(k);
        if(!adding && (!el || el.disabled || el.readOnly || el.value.trim())){
          const saved=el?.value||'—';
          const row=line(label+' · Keeping '+saved+'\nInvoice suggestion · '+(value||'—'));
          row.style.whiteSpace='pre-wrap';
          if(k==='registration'||k==='vin')row.style.color=same(saved,value)?'#8ce4c0':'#ffd68b';
          continue;
        }
        if((type==='money' && documentPence(value)===null) ||
           (type==='date' && (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value)) ||
           (k==='advert_Mileage' && !/^\d{1,7}$/.test(value)) ||
           (k==='advert_Engine_size' && !/^\d{1,2}(\.\d{1,3})?$/.test(value))){
          line(label+' · check manually: '+value);continue;
        }
        const row=document.createElement('label'), box=document.createElement('input');
        row.style.cssText='display:block;padding:10px 0;border-bottom:1px solid #34445d;white-space:pre-wrap';
        box.type='checkbox';box.checked=!stock;
        row.append(box,' '+label+' · '+(value||'verify manually'));review.append(row);
        const edit=stock||k==='registration'||k==='purchaseInvoice'||k==='description'?editor('Proposed '+label,value):null;
        if(stock)line('Tick only after checking this reference. Otherwise leave it for manual entry.');
        choices.push({box,k,get value(){return edit?edit.value.trim():value;}});
      }
      const refresh=()=>{
        const selected=choices.filter(c=>c.box.checked);
        const reason=errors.join(' ') ||
          (correction && (!same(corrected.value,current.registration)||!verified.checked)?'Registration differs. Verify the original above to continue.':'') ||
          (!choices.length?'No empty fields available. Return to the form for manual review.':'') ||
          (!selected.length?'Select at least one field.':'') ||
          (selected.some(c=>!c.value)?'Complete or untick empty selections.':'');
        apply.disabled=!!reason;
        note.textContent='Nothing saved. '+(reason||selected.length+' selected. Fill the draft, then review and approve in Accounts.');
        note.style.color=reason?'#ffdb95':'#b5f5df';
      };
      review.oninput=refresh;
      apply.hidden=false;read.hidden=true;refresh();
      modal.scrollTop=0;
    } catch(e){note.textContent=e.message;}
    finally{file.disabled=read.disabled=false;}
  };
  apply.onclick=()=>{
    review.oninput?.();if(apply.disabled)return;
    const chosen=choices.filter(c=>c.box.checked);
    if(!chosen.length)return;
    modal.close();
    if(adding)beginVatPurchase({Status:'In_prep'});
    for(const {k,value} of chosen){
      const el=field(k);
      if(el && !el.disabled && !el.readOnly && !el.value.trim())el.value=value;
    }
    for(const k of ['purchaseInvoiceChecked','eligibilityConfirmed']){
      if(field(k))field(k).checked=false;
    }
    vatForm.dataset.imported='yes';
    vatDirty=true;vatPreview();vatDateLimits();
    vatActivateSection(adding?'Vehicle':'Purchase',false);
    vatStatus('Nothing saved yet. Review Vehicle, Purchase and Advert, check the evidence and VAT treatment, then choose “'+document.getElementById('vatSave').textContent+'” and confirm.');
  };
  document.body.append(modal);modal.showModal();
}
