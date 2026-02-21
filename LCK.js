// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: light-brown; icon-glyph: magic;
// ------------------------------------------------------------
// Scriptable Widget: LCK - 2 derniers + 2 prochains (ROBUST)
// Data source: getSchedule (past + live + upcoming)
// Premium UI v2 (smart date, highlight next, better abbreviations).
// ------------------------------------------------------------

const CONFIG = {
  leagueId: "98767991310872058", // LCK   [oai_citation:1‡GitHub](https://github.com/xadamxk/MMM-LOLESPORTS-STANDINGS?utm_source=chatgpt.com)
  hl: "fr-FR",
  apiKey: "0TvQnueqKa5mxJntVWt0w4LpLfEkrV1Ta8rQBb9Z", // may change
  baseUrl: "https://esports-api.lolesports.com/persisted/gw",
  cacheMinutes: 10,
  timezone: "Europe/Paris", // tu peux changer en "Asia/Seoul" si tu veux l'heure KR
  showTeamCodes: true,
  maxScanEvents: 250,
  showLiveInUpcoming: true,
};

// ===== MAIN =====
const w = new ListWidget();
applyGradientBackground(w);

try {
  const scheduleEvents = await getScheduleWithCache();
  const now = new Date();

  const events = scheduleEvents
    .map(e => ({ raw: e, start: new Date(e.startTime) }))
    .filter(x => isFinite(x.start))
    .sort((a, b) => a.start - b.start)
    .slice(-CONFIG.maxScanEvents);

  const last2 = pickLastN(events, now, 2);
  const next2 = pickNextN(events, now, 2);

  const family = config.widgetFamily || "medium";
  if (family === "small") renderSmallPremiumV2(w, last2, next2, now);
  else {
    w.setPadding(14, 14, 14, 14);
    addHeaderPremiumV2(w, next2);
    addListPremiumV2(w, last2, next2, family, now);
  }

  w.refreshAfterDate = new Date(Date.now() + 20 * 60 * 1000);

} catch (e) {
  w.setPadding(14, 14, 14, 14);
  const t = w.addText("Erreur de chargement");
  t.font = Font.semiboldSystemFont(13);
  t.textColor = new Color("#FF453A");
  w.addSpacer(4);
  const d = w.addText(String(e));
  d.font = Font.systemFont(10);
  d.textColor = new Color("#FFFFFF", 0.65);
  d.lineLimit = 6;
}

Script.setWidget(w);
Script.complete();
if (!config.runsInWidget) await w.presentMedium();


// =====================================================
// SELECTION (unchanged)
// =====================================================

function pickLastN(sortedEvents, now, n) {
  const past = sortedEvents.filter(e => e.start <= now);
  const played = past.filter(e => isCompleted(e.raw) || hasScore(e.raw));
  const base = played.length ? played : past;
  return base.slice(-n).map(x => x.raw);
}

function pickNextN(sortedEvents, now, n) {
  const live = CONFIG.showLiveInUpcoming
    ? sortedEvents.filter(e => isLive(e.raw)).map(e => e.raw)
    : [];
  const future = sortedEvents.filter(e => e.start > now).map(e => e.raw);

  const seen = new Set();
  const merged = [];
  for (const e of [...live, ...future]) {
    const id = e?.match?.id || e?.id || JSON.stringify(e).slice(0, 30);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(e);
    if (merged.length >= n) break;
  }
  return merged;
}

function isCompleted(event) {
  const s1 = (event?.state || "").toLowerCase();
  const s2 = (event?.match?.state || "").toLowerCase();
  return s1 === "completed" || s2 === "completed";
}

function isLive(event) {
  const s1 = (event?.state || "").toLowerCase();
  const s2 = (event?.match?.state || "").toLowerCase();
  return s1 === "inprogress" || s2 === "inprogress" || s1 === "in_progress" || s2 === "in_progress";
}

function hasScore(event) {
  const t = event?.match?.teams || [];
  const a = t[0]?.result?.gameWins;
  const b = t[1]?.result?.gameWins;
  return Number.isFinite(a) && Number.isFinite(b);
}


// =====================================================
// DATA (unchanged request; only cache path renamed)
// =====================================================

async function getScheduleWithCache() {
  const fm = FileManager.local();
  const cacheDir = fm.joinPath(fm.documentsDirectory(), "lck-widget-cache"); // <-- changed
  const cacheFile = fm.joinPath(cacheDir, "schedule_only.json");
  if (!fm.fileExists(cacheDir)) fm.createDirectory(cacheDir);

  if (fm.fileExists(cacheFile)) {
    const ageMin = (Date.now() - fm.modificationDate(cacheFile).getTime()) / 60000;
    if (ageMin < CONFIG.cacheMinutes) {
      try { return JSON.parse(fm.readString(cacheFile)); } catch (_) {}
    }
  }

  const url = `${CONFIG.baseUrl}/getSchedule?hl=${encodeURIComponent(CONFIG.hl)}&leagueId=${encodeURIComponent(CONFIG.leagueId)}`;
  const json = await fetchJson(url);
  const events = json?.data?.schedule?.events || [];

  fm.writeString(cacheFile, JSON.stringify(events));
  return events;
}

async function fetchJson(url) {
  const req = new Request(url);
  req.headers = { "x-api-key": CONFIG.apiKey, "accept": "application/json" };
  req.timeoutInterval = 15;
  return await req.loadJSON();
}


// =====================================================
// UI v2 (same as your script, just title "LCK")
// =====================================================

function renderSmallPremiumV2(widget, last2, next2, now) {
  widget.setPadding(10, 12, 10, 12);

  const top = widget.addStack();
  top.centerAlignContent();

  const left = top.addStack();
  left.centerAlignContent();
  const trophy = left.addText("🏆");
  trophy.font = Font.systemFont(12);
  left.addSpacer(6);

  const title = left.addText("LCK"); // <-- changed
  title.font = Font.boldSystemFont(13);
  title.textColor = Color.white();

  top.addSpacer();

  const liveNow = (next2 || []).some(e => isLive(e));
  if (liveNow) addPill(top, "LIVE", new Color("#FF453A"));

  widget.addSpacer(6);

  addSectionLabel(widget, "Derniers");
  addRowsSmall(widget, (last2 || []).slice(-2), "score", now);

  widget.addSpacer(5);
  addThinDivider(widget);
  widget.addSpacer(5);

  addSectionLabel(widget, "Prochains");
  addRowsSmall(widget, (next2 || []).slice(0, 2), "time", now, true);
}

function addHeaderPremiumV2(widget, next2) {
  const row = widget.addStack();
  row.centerAlignContent();

  const left = row.addStack();
  left.centerAlignContent();
  const trophy = left.addText("🏆");
  trophy.font = Font.systemFont(14);
  left.addSpacer(6);

  const title = left.addText("LCK"); // <-- changed
  title.font = Font.boldSystemFont(16);
  title.textColor = Color.white();

  row.addSpacer();

  const liveNow = (next2 || []).some(e => isLive(e));
  if (liveNow) addPill(row, "LIVE", new Color("#FF453A"));
  else addPill(row, "2+2", new Color("#2C2C2E"));

  widget.addSpacer(12);
}

function addListPremiumV2(widget, last2, next2, family, now) {
  const panel = widget.addStack();
  panel.layoutVertically();
  panel.setPadding(12, 12, 12, 12);
  panel.backgroundColor = new Color("#FFFFFF", 0.10);
  panel.cornerRadius = 16;

  addSectionLabel(panel, "Derniers");
  addRowsPanel(panel, last2, "score", now);

  panel.addSpacer(8);
  addThinDivider(panel);
  panel.addSpacer(8);

  addSectionLabel(panel, "Prochains");
  addRowsPanel(panel, next2, "time", now, true);

  if (family === "large") {
    widget.addSpacer(8);
    const foot = widget.addText("Heure: Europe/Paris");
    foot.font = Font.systemFont(10);
    foot.textColor = new Color("#FFFFFF", 0.65);
  }
}

function addRowsSmall(parent, list, mode, now, highlightFirst = false) {
  if (!list || !list.length) {
    const t = parent.addText("—");
    t.font = Font.systemFont(12);
    t.textColor = new Color("#FFFFFF", 0.75);
    return;
  }

  list.forEach((e, idx) => {
    const row = parent.addStack();
    row.centerAlignContent();

    if (highlightFirst && idx === 0) {
      const dot = row.addText("•");
      dot.font = Font.boldSystemFont(14);
      dot.textColor = new Color("#4DD0E1");
      row.addSpacer(6);
    }

    const left = row.addText(compactTeams(e));
    left.font = Font.semiboldSystemFont(12);
    left.textColor = Color.white();
    left.lineLimit = 1;
    left.minimumScaleFactor = 0.75;

    row.addSpacer();

    const rightText =
      mode === "score"
        ? compactScore(e)
        : (isLive(e) ? "LIVE" : smartDateTime(e.startTime, now));

    const right = row.addText(rightText);
    right.font = monoFont(mode === "time" ? 10 : 12, mode === "score" ? "bold" : "semibold");
    right.textColor = (rightText === "LIVE") ? new Color("#FF453A") : new Color("#FFFFFF", 0.75);
  });
}

function addRowsPanel(parent, list, mode, now, highlightFirst = false) {
  if (!list || !list.length) {
    const t = parent.addText("—");
    t.font = Font.systemFont(12);
    t.textColor = new Color("#FFFFFF", 0.75);
    return;
  }

  list.forEach((e, idx) => {
    const row = parent.addStack();
    row.centerAlignContent();

    if (highlightFirst && idx === 0) {
      const dot = row.addText("•");
      dot.font = Font.boldSystemFont(14);
      dot.textColor = new Color("#4DD0E1");
      row.addSpacer(6);
    }

    const left = row.addText(compactTeams(e));
    left.font = Font.systemFont(13);
    left.textColor = Color.white();
    left.lineLimit = 1;
    left.minimumScaleFactor = 0.75;

    row.addSpacer();

    const rightText =
      mode === "score"
        ? compactScore(e)
        : (isLive(e) ? "LIVE" : smartDateTime(e.startTime, now));

    const right = row.addText(rightText);
    right.font = monoFont(11, "semibold");
    right.textColor = (rightText === "LIVE") ? new Color("#FF453A") : new Color("#FFFFFF", 0.75);
  });
}

function addPill(parentStack, text, bgColor) {
  const pill = parentStack.addStack();
  pill.setPadding(3, 8, 3, 8);
  pill.backgroundColor = bgColor;
  pill.cornerRadius = 9;

  const t = pill.addText(text);
  t.font = Font.boldSystemFont(10);
  t.textColor = Color.white();
}

function addSectionLabel(parent, text) {
  const t = parent.addText(text.toUpperCase());
  t.font = Font.semiboldSystemFont(10);
  t.textColor = new Color("#FFFFFF", 0.75);
}

function addThinDivider(parent) {
  const d = parent.addStack();
  d.size = new Size(0, 1);
  d.backgroundColor = new Color("#FFFFFF", 0.18);
  d.cornerRadius = 1;
}

// =====================================================
// Formatting
// =====================================================

function teamLabel(teamSide) {
  if (!teamSide) return "?";
  if (CONFIG.showTeamCodes && teamSide.code) return teamSide.code;

  const name = teamSide.name || "?";
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.length > 6 ? name.slice(0, 6).toUpperCase() : name.toUpperCase();
}

function compactTeams(event) {
  const teams = event?.match?.teams || [];
  const a = teams[0] || {};
  const b = teams[1] || {};
  return `${teamLabel(a)}–${teamLabel(b)}`;
}

function compactScore(event) {
  const t = event?.match?.teams || [];
  const aw = t[0]?.result?.gameWins;
  const bw = t[1]?.result?.gameWins;
  return (Number.isFinite(aw) && Number.isFinite(bw)) ? `${aw}–${bw}` : "—";
}

// Smart date: today => "auj 20:30", else => "sam 21/02 20:30"
function smartDateTime(iso, now) {
  if (!iso) return "--:--";
  const d = new Date(iso);

  let day, month, hour, minute, weekday;
  try {
    const parts = new Intl.DateTimeFormat("fr-FR", {
      timeZone: CONFIG.timezone,
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(d);

    const get = (type) => (parts.find(p => p.type === type)?.value || "");
    weekday = get("weekday");
    day = get("day");
    month = get("month");
    hour = get("hour");
    minute = get("minute");
  } catch (_) {
    weekday = ["dim","lun","mar","mer","jeu","ven","sam"][d.getDay()];
    day = String(d.getDate()).padStart(2, "0");
    month = String(d.getMonth() + 1).padStart(2, "0");
    hour = String(d.getHours()).padStart(2, "0");
    minute = String(d.getMinutes()).padStart(2, "0");
  }

  const nowLocal = now || new Date();
  const nowDay = String(nowLocal.getDate()).padStart(2, "0");
  const nowMonth = String(nowLocal.getMonth() + 1).padStart(2, "0");

  const isToday = (day === nowDay && month === nowMonth);
  if (isToday) return `auj ${hour}:${minute}`;

  const wd = (weekday || "").replace(".", "").toLowerCase();
  return `${wd} ${day}/${month} ${hour}:${minute}`;
}

// =====================================================
// Font compatibility
// =====================================================

function monoFont(size, weight) {
  if (weight === "bold" && typeof Font.boldMonospacedSystemFont === "function") {
    return Font.boldMonospacedSystemFont(size);
  }
  if (weight === "semibold" && typeof Font.semiboldMonospacedSystemFont === "function") {
    return Font.semiboldMonospacedSystemFont(size);
  }
  if (typeof Font.mediumMonospacedSystemFont === "function") {
    return Font.mediumMonospacedSystemFont(size);
  }
  if (typeof Font.regularMonospacedSystemFont === "function") {
    return Font.regularMonospacedSystemFont(size);
  }
  return Font.systemFont(size);
}

// =====================================================
// Background gradient
// =====================================================

function applyGradientBackground(widget) {
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  // petite variation de gradient pour distinguer la LCK
  grad.colors = [new Color("#08131F"), new Color("#102A5E")];
  widget.backgroundGradient = grad;
}