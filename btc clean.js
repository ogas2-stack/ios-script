// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: light-gray; icon-glyph: magic;
// BTC Widget (LARGE) — V18.1 PACKAGED (ABCD + 3 + 4)
// - CG chart (150j) -> SMA20/SMA50/RSI14
// - Binance weekly (1w) -> W200 (cache 12h, inclut bougie en cours)
// - Binance spot -> ΔW200 + regime dot (cache 3 min)
// - Labels: W200 snap top/bottom si hors range ; S20 label masqué si trop proche S50

// ---------- CONFIG ----------
const CFG = {
  COIN_ID: "bitcoin",
  VS: "usd",
  DISPLAY_DAYS: 60,
  FETCH_DAYS_CHART: 150,
  SMA_FAST: 20,
  SMA_SLOW: 50,
  CACHE_TTL_MIN: 15,
  REFRESH_MIN: 15,
  CG_COOLDOWN_MIN: 5,
  FNG_TTL_MIN: 360,

  BINANCE_BASE: "https://api.binance.com",
  BINANCE_SYMBOL: "BTCUSDT",
  BINANCE_INTERVAL: "1w",
  BINANCE_LIMIT: 260,
  W200_VALUE_TTL_MIN: 12 * 60,

  BINANCE_SPOT_TTL_MIN: 3,
  BINANCE_SPOT_SOFT_COOLDOWN_SEC: 30,

  // (3) label heuristics
  S20_HIDE_IF_CLOSE_TO_S50_PCT: 0.45,
  LABEL_STACK_LIMIT: 4
};

// ---------- COLORS ----------
const C = {
  BG: new Color("#111111"),
  GRID: new Color("#333333", 0.22),

  PRICE_LINE: new Color("#FFFFFF", 0.95),
  SMA20: new Color("#FFD700"),

  UP_SEG: Color.green(),
  DOWN_SEG: Color.red(),

  PRICE_DASH: new Color("#00FF88", 0.65),
  PRICE_LABEL: new Color("#00FF88"),

  SMA50_L_UP: new Color("#33DD88"),
  SMA50_L_DOWN: new Color("#FF4D4D"),

  RSI: new Color("#00BFFF"),
  W200: new Color("#AA66FF"),

  REG_UP: new Color("#33DD88"),
  REG_DOWN: new Color("#FF4D4D"),

  PILL_BG: new Color("#000000", 0.45),

  BADGE_BG: new Color("#000000", 0.45),
  BADGE_LIVE: new Color("#00FF88"),
  BADGE_CACHE: new Color("#FFD700"),

  TIME: new Color("#FFFFFF", 0.55),
  LEADER: new Color("#FFFFFF", 0.25),

  HDR_UP: new Color("#33DD88"),
  HDR_DOWN: new Color("#FF4D4D"),

  FNG_TREND: new Color("#ffffff", 0.85),
  FNG_HALO: new Color("#000000", 0.50),
  FNG_BOX: new Color("#000000", 0.18),

  STAT_BG: new Color("#000000", 0.40),
  STAT_TXT: new Color("#FFFFFF", 0.80),

  MONTH: new Color("#FFFFFF", 0.45)
};

// ---------- UI / LAYOUT ----------
const UI = {
  // chart label layout
  VERTICAL_PADDING_PCT: 0.04,
  RIGHT_LABEL_PAD: 6,
  LEADER_LEN: 6,
  SCALE_FONT: 13,
  ONCHART_FONT: 13,
  FONT_H: 15,

  PILL_PAD_X: 4,
  PILL_PAD_Y: 2,
  PILL_RADIUS: 6,

  BADGE_FONT: 11,
  BADGE_H: 14,
  BADGE_RADIUS: 6,

  TIME_FONT: 10,

  // footer
  FNG_VALUE_FONT: 34,
  FNG_LABEL_FONT: 18,
  FNG_FALLBACK: 50,
  FNG_DYNAMIC_BAR_HEIGHT: true,
  FNG_DYNAMIC_PADDING: 0.07,

  STAT_FONT: 12,
  STAT_PILL_RADIUS: 8,

  MONTH_FONT: 10
};

function getLargeLayout() {
  const w = 460, h = 460;
  const headerH = 62, footerH = 150, midH = 240;
  const header = { x: 0, y: 0, w, h: headerH };
  const mid = { x: 0, y: headerH + Math.floor((h - headerH - footerH - midH) / 2), w, h: midH };
  const footer = { x: 0, y: h - footerH, w, h: footerH };
  const chart = { w: mid.w, h: mid.h, left: 10, right: 125, top: 14, bottom: 28 };
  return { w, h, header, mid, footer, chart };
}
const L = getLargeLayout();

// ---------- WIDGET ----------
let widget = new ListWidget();
widget.setPadding(10, 10, 10, 10);

// ---------- CACHE ----------
const fm = FileManager.local();
const cacheDir = fm.joinPath(fm.documentsDirectory(), "cg-cache");
function ensureDir(path) { if (!fm.fileExists(path)) fm.createDirectory(path, true); }
function readCacheFreshObj(path, ttlMin) {
  try {
    if (!fm.fileExists(path)) return null;
    const obj = JSON.parse(fm.readString(path));
    if (!obj?.savedAt || obj?.json == null) return null;
    if (Date.now() - obj.savedAt > ttlMin * 60 * 1000) return null;
    return obj;
  } catch { return null; }
}
function readCacheAnyObj(path) {
  try {
    if (!fm.fileExists(path)) return null;
    const obj = JSON.parse(fm.readString(path));
    if (obj?.json == null) return null;
    return obj;
  } catch { return null; }
}
function writeCache(path, json) {
  try {
    ensureDir(cacheDir);
    fm.writeString(path, JSON.stringify({ savedAt: Date.now(), json }));
  } catch {}
}

const FILES = {
  chart: fm.joinPath(cacheDir, `cg-${CFG.COIN_ID}-${CFG.VS}-chart-${CFG.FETCH_DAYS_CHART}.json`),
  fng: fm.joinPath(cacheDir, `fng.json`),
  bw: fm.joinPath(cacheDir, `binance-${CFG.BINANCE_SYMBOL}-${CFG.BINANCE_INTERVAL}-${CFG.BINANCE_LIMIT}.json`),
  w200: fm.joinPath(cacheDir, `w200-binance-value.json`),
  spot: fm.joinPath(cacheDir, `binance-spot-${CFG.BINANCE_SYMBOL}.json`)
};

function readW200ValueFresh() {
  try {
    if (!fm.fileExists(FILES.w200)) return null;
    const obj = JSON.parse(fm.readString(FILES.w200));
    if (!obj?.savedAt || !Number.isFinite(obj?.value)) return null;
    if (Date.now() - obj.savedAt > CFG.W200_VALUE_TTL_MIN * 60 * 1000) return null;
    return obj;
  } catch { return null; }
}
function readW200ValueAny() {
  try {
    if (!fm.fileExists(FILES.w200)) return null;
    const obj = JSON.parse(fm.readString(FILES.w200));
    if (!obj?.savedAt || !Number.isFinite(obj?.value)) return null;
    return obj;
  } catch { return null; }
}
function writeW200Value(value) {
  try {
    ensureDir(cacheDir);
    fm.writeString(FILES.w200, JSON.stringify({ savedAt: Date.now(), value }));
  } catch {}
}

// ---------- NET ----------
function mkReq(url) {
  const r = new Request(url);
  r.headers = { "accept": "application/json", "User-Agent": "Scriptable" };
  return r;
}

async function fetchMarketChart(days, cacheFile, ttlMin) {
  const fresh = readCacheFreshObj(cacheFile, ttlMin);
  if (fresh) return { json: fresh.json, source: "cache", updatedAt: fresh.savedAt };

  const any = readCacheAnyObj(cacheFile);
  if (any?.savedAt && (Date.now() - any.savedAt) < CFG.CG_COOLDOWN_MIN * 60 * 1000) {
    return { json: any.json, source: "cache", updatedAt: any.savedAt };
  }

  const url =
    `https://api.coingecko.com/api/v3/coins/${CFG.COIN_ID}/market_chart` +
    `?vs_currency=${encodeURIComponent(CFG.VS)}&days=${encodeURIComponent(String(days))}&interval=daily`;

  try {
    const json = await mkReq(url).loadJSON();
    if (!json?.prices?.length || !Array.isArray(json.prices)) throw new Error("cg_no_prices");
    writeCache(cacheFile, json);
    return { json, source: "live", updatedAt: Date.now() };
  } catch {
    if (any?.json?.prices?.length) return { json: any.json, source: "cache", updatedAt: any.savedAt ?? Date.now() };
    throw new Error("cg_fetch_failed");
  }
}

async function fetchSimplePrice() {
  const url =
    `https://api.coingecko.com/api/v3/simple/price` +
    `?ids=${encodeURIComponent(CFG.COIN_ID)}&vs_currencies=${encodeURIComponent(CFG.VS)}&include_last_updated_at=true`;
  try {
    const json = await mkReq(url).loadJSON();
    const price = json?.[CFG.COIN_ID]?.[CFG.VS];
    const updatedAtSec = json?.[CFG.COIN_ID]?.last_updated_at;
    if (!Number.isFinite(price)) return null;
    return { price, updatedAtMs: Number(updatedAtSec) ? Number(updatedAtSec) * 1000 : Date.now() };
  } catch { return null; }
}

async function fetchFNG() {
  const fresh = readCacheFreshObj(FILES.fng, CFG.FNG_TTL_MIN);
  if (fresh) return { json: fresh.json, source: "cache" };

  const url = `https://api.alternative.me/fng/?limit=200&format=json`;
  try {
    const json = await mkReq(url).loadJSON();
    if (json?.data?.length) writeCache(FILES.fng, json);
    return { json, source: "live" };
  } catch {
    const any = readCacheAnyObj(FILES.fng);
    if (any) return { json: any.json, source: "cache" };
    return { json: null, source: "none" };
  }
}

async function fetchBinanceWeeklyKlines() {
  const fresh = readCacheFreshObj(FILES.bw, CFG.W200_VALUE_TTL_MIN);
  if (fresh) return { json: fresh.json, source: "cache", updatedAt: fresh.savedAt };

  const any = readCacheAnyObj(FILES.bw);
  if (any?.savedAt && (Date.now() - any.savedAt) < 30 * 60 * 1000) {
    return { json: any.json, source: "cache", updatedAt: any.savedAt };
  }

  const url =
    `${CFG.BINANCE_BASE}/api/v3/klines` +
    `?symbol=${encodeURIComponent(CFG.BINANCE_SYMBOL)}` +
    `&interval=${encodeURIComponent(CFG.BINANCE_INTERVAL)}` +
    `&limit=${encodeURIComponent(String(CFG.BINANCE_LIMIT))}`;

  try {
    const json = await mkReq(url).loadJSON();
    if (!Array.isArray(json) || json.length < 210) throw new Error("binance_klines_invalid");
    writeCache(FILES.bw, json);
    return { json, source: "live", updatedAt: Date.now() };
  } catch {
    if (any?.json && Array.isArray(any.json)) return { json: any.json, source: "cache", updatedAt: any.savedAt ?? Date.now() };
    throw new Error("binance_fetch_failed");
  }
}

async function fetchBinanceSpotPrice() {
  const fresh = readCacheFreshObj(FILES.spot, CFG.BINANCE_SPOT_TTL_MIN);
  if (fresh && Number.isFinite(fresh.json?.price)) return { price: fresh.json.price, source: "cache", updatedAt: fresh.savedAt };

  const any = readCacheAnyObj(FILES.spot);
  if (any?.savedAt && (Date.now() - any.savedAt) < CFG.BINANCE_SPOT_SOFT_COOLDOWN_SEC * 1000 && Number.isFinite(any.json?.price)) {
    return { price: any.json.price, source: "cache", updatedAt: any.savedAt };
  }

  const url = `${CFG.BINANCE_BASE}/api/v3/ticker/price?symbol=${encodeURIComponent(CFG.BINANCE_SYMBOL)}`;
  try {
    const json = await mkReq(url).loadJSON();
    const p = parseFloat(json?.price);
    if (!Number.isFinite(p) || p <= 0) throw new Error("binance_spot_invalid");
    writeCache(FILES.spot, { price: p });
    return { price: p, source: "live", updatedAt: Date.now() };
  } catch {
    if (any?.json && Number.isFinite(any.json.price)) return { price: any.json.price, source: "cache", updatedAt: any.savedAt ?? Date.now() };
    return { price: null, source: "none", updatedAt: Date.now() };
  }
}

// ---------- MATH / FORMAT ----------
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function normalize(v, min, max, top, bottom) {
  if (max === min) return (top + bottom) / 2;
  const ratio = (v - min) / (max - min);
  return top + (bottom - top) * (1 - ratio);
}
function formatUSDCompact(x) {
  const v = Math.round(x);
  const abs = Math.abs(v);
  if (abs >= 1_000_000_000) return "$" + (v / 1_000_000_000).toFixed(1).replace(".0", "") + "B";
  if (abs >= 1_000_000)     return "$" + (v / 1_000_000).toFixed(1).replace(".0", "") + "M";
  if (abs >= 10_000)        return "$" + Math.round(v / 1_000) + "k";
  return "$" + v.toLocaleString();
}
function formatUSDFull(x) {
  const v = Math.round(x);
  const sign = v < 0 ? "-" : "";
  return sign + "$" + Math.abs(v).toLocaleString();
}
function formatPct(p) {
  const s = (p >= 0 ? "+" : "") + p.toFixed(2) + "%";
  return s.replace("+0.00%", "0.00%");
}
function formatTimeHM(ms) {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function SMA(series, period) {
  const out = new Array(series.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < series.length; i++) {
    sum += series[i];
    if (i >= period) sum -= series[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}
function RSI(series, period = 14) {
  const out = new Array(series.length).fill(null);
  if (series.length <= period) return out;

  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = series[i] - series[i - 1];
    if (diff >= 0) gain += diff;
    else loss += -diff;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;

  let rs = avgLoss === 0 ? 999999 : (avgGain / avgLoss);
  out[period] = 100 - (100 / (1 + rs));

  for (let i = period + 1; i < series.length; i++) {
    const diff = series[i] - series[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;

    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;

    rs = avgLoss === 0 ? 999999 : (avgGain / avgLoss);
    out[i] = 100 - (100 / (1 + rs));
  }
  return out;
}
function dayKeyUTC(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${da}`;
}
function dayKeyLocal(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${da}`;
}
function msFromUnix(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n)) return null;
  return (n > 1e12) ? n : (n * 1000);
}
function rsiTrendArrow(rsiArr) {
  const n = rsiArr.length;
  let last = null, prev = null;
  for (let i = n - 1; i >= 0; i--) { if (Number.isFinite(rsiArr[i])) { last = rsiArr[i]; break; } }
  if (last == null) return { arrow: "→", last: null, prev: null };
  for (let i = n - 2; i >= 0; i--) { if (Number.isFinite(rsiArr[i])) { prev = rsiArr[i]; break; } }
  if (prev == null) return { arrow: "→", last, prev: null };
  const d = last - prev;
  if (d > 0.2) return { arrow: "↗︎", last, prev };
  if (d < -0.2) return { arrow: "↘︎", last, prev };
  return { arrow: "→", last, prev };
}

// ---------- DRAW PRIMITIVES ----------
function drawHLine(ctx, x1, x2, y, color, width = 1) {
  const p = new Path();
  p.move(new Point(x1, y));
  p.addLine(new Point(x2, y));
  ctx.addPath(p);
  ctx.setStrokeColor(color);
  ctx.setLineWidth(width);
  ctx.strokePath();
}
function drawDot(ctx, x, y, r, fill, stroke = null, sw = 1) {
  ctx.setFillColor(fill);
  ctx.fillEllipse(new Rect(x - r, y - r, 2 * r, 2 * r));
  if (stroke) {
    ctx.setStrokeColor(stroke);
    ctx.setLineWidth(sw);
    ctx.strokeEllipse(new Rect(x - r, y - r, 2 * r, 2 * r));
  }
}
function strokePathWithHalo(ctx, path, color, mainW, haloW = null) {
  const hw = (haloW == null) ? (mainW + 2) : haloW;
  ctx.addPath(path);
  ctx.setStrokeColor(new Color("#000000", 0.55));
  ctx.setLineWidth(hw);
  ctx.strokePath();

  ctx.addPath(path);
  ctx.setStrokeColor(color);
  ctx.setLineWidth(mainW);
  ctx.strokePath();
}
function fillRoundRect(ctx, rect, radius, color) {
  const r = Math.min(radius, rect.width / 2, rect.height / 2);
  const x = rect.x, y = rect.y, w = rect.width, h = rect.height;

  const p = new Path();
  p.move(new Point(x + r, y));
  p.addLine(new Point(x + w - r, y));
  p.addQuadCurve(new Point(x + w, y), new Point(x + w, y + r));
  p.addLine(new Point(x + w, y + h - r));
  p.addQuadCurve(new Point(x + w, y + h), new Point(x + w - r, y + h));
  p.addLine(new Point(x + r, y + h));
  p.addQuadCurve(new Point(x, y + h), new Point(x, y + h - r));
  p.addLine(new Point(x, y + r));
  p.addQuadCurve(new Point(x, y), new Point(x + r, y));
  p.closeSubpath();

  ctx.addPath(p);
  ctx.setFillColor(color);
  ctx.fillPath();
}
function estTextW(text, isBold) {
  const charW = isBold ? 6.7 : 6.2;
  return Math.max(32, text.length * charW);
}
function drawRightPill(ctx, xText, xLeaderFrom, yTarget, text, color, clampTop, clampBottom, usedY, isBold = true) {
  let y = clamp(yTarget, clampTop, clampBottom);

  const gap = 15;
  for (let tries = 0; tries < 10; tries++) {
    let collide = false;
    for (const u of usedY) {
      if (Math.abs(y - u) < gap) { collide = true; break; }
    }
    if (!collide) break;
    const step = (tries % 2 === 0) ? gap : -gap;
    y = clamp(y + step, clampTop, clampBottom);
  }

  ctx.setStrokeColor(C.LEADER);
  ctx.setLineWidth(1);
  const lp = new Path();
  lp.move(new Point(xLeaderFrom, y + 7));
  lp.addLine(new Point(xLeaderFrom + UI.LEADER_LEN, y + 7));
  ctx.addPath(lp);
  ctx.strokePath();

  const w = estTextW(text, isBold);
  const pillRect = new Rect(
    xText - UI.PILL_PAD_X,
    y - UI.PILL_PAD_Y,
    w + UI.PILL_PAD_X * 2,
    UI.FONT_H + UI.PILL_PAD_Y * 2
  );
  fillRoundRect(ctx, pillRect, UI.PILL_RADIUS, C.PILL_BG);

  ctx.setTextColor(color);
  ctx.drawText(text, new Point(xText, y));

  usedY.push(y);
  return y;
}
function drawBadgePill(ctx, text, color, x, y) {
  ctx.setFont(Font.boldSystemFont(UI.BADGE_FONT));
  const w = estTextW(text, true);
  const r = new Rect(x, y, w + 10, UI.BADGE_H);
  fillRoundRect(ctx, r, UI.BADGE_RADIUS, C.BADGE_BG);
  ctx.setTextColor(color);
  ctx.drawText(text, new Point(x + 5, y + 0));
}
function drawStatPill(ctx, x, y, text, color) {
  ctx.setFont(Font.semiboldSystemFont(UI.STAT_FONT));
  const w = Math.max(58, text.length * 6.2) + 12;
  const h = 18;
  const r = new Rect(x, y, w, h);
  fillRoundRect(ctx, r, UI.STAT_PILL_RADIUS, C.STAT_BG);
  ctx.setTextColor(color);
  ctx.drawText(text, new Point(x + 6, y + 2));
}

// ---------- FNG HELPERS ----------
function fngColorFor(v) {
  if (v <= 25) return Color.red();
  if (v >= 75) return Color.green();
  return Color.orange();
}
function fngLabelFR(v) {
  if (v <= 24) return "Peur extrême";
  if (v <= 49) return "Peur";
  if (v <= 54) return "Neutre";
  if (v <= 74) return "Cupidité";
  return "Cupidité extrême";
}
function stretchToDays(values, days) {
  const clean = values.filter(v => Number.isFinite(v));
  if (clean.length === 0) return Array(days).fill(UI.FNG_FALLBACK);

  const out = [];
  while (out.length < days) {
    for (let i = 0; i < clean.length && out.length < days; i++) out.push(clean[i]);
  }
  return out.slice(out.length - days);
}
function drawFngBarsIntoRect(ctx, rect, values) {
  const pad = 8;
  const x0 = rect.x + pad;
  const y0 = rect.y + pad;
  const w = rect.width - pad * 2;
  const h = rect.height - pad * 2;

  const numeric = values.filter(v => Number.isFinite(v));
  if (numeric.length < 4) return;

  let scaleMin, scaleMax;
  if (UI.FNG_DYNAMIC_BAR_HEIGHT) {
    const min = Math.min(...numeric);
    const max = Math.max(...numeric);
    const range = Math.max(1, max - min);
    const p = range * UI.FNG_DYNAMIC_PADDING;
    scaleMin = Math.max(0, min - p);
    scaleMax = Math.min(100, max + p);
    if (scaleMax - scaleMin < 1) { scaleMin = Math.max(0, min - 1); scaleMax = Math.min(100, max + 1); }
  } else {
    scaleMin = 0; scaleMax = 100;
  }

  const denom = Math.max(1, scaleMax - scaleMin);
  const usableH = Math.max(1, h - 2);
  function normH(v) { return clamp((v - scaleMin) / denom, 0, 1) * usableH; }

  const barW = w / values.length;

  for (let i = 0; i < values.length; i++) {
    const vv = values[i];
    if (!Number.isFinite(vv)) continue;
    const bh = normH(vv);
    ctx.setFillColor(fngColorFor(vv));
    ctx.fill(new Rect(x0 + i * barW, y0 + (h - bh), Math.max(1, barW - 0.4), bh));
  }

  const path = new Path();
  let started = false;
  for (let i = 0; i < values.length; i++) {
    const vv = values[i];
    if (!Number.isFinite(vv)) continue;
    const cx = x0 + i * barW + barW / 2;
    const cy = y0 + (h - normH(vv));
    if (!started) { path.move(new Point(cx, cy)); started = true; }
    else path.addLine(new Point(cx, cy));
  }

  if (started) {
    ctx.addPath(path);
    ctx.setStrokeColor(C.FNG_HALO);
    ctx.setLineWidth(2);
    ctx.strokePath();

    ctx.addPath(path);
    ctx.setStrokeColor(C.FNG_TREND);
    ctx.setLineWidth(1);
    ctx.strokePath();
  }
}

// ---------- MAIN DATA ----------
let cgChart, source = "cache", btcUpdatedAt = Date.now();
try {
  cgChart = await fetchMarketChart(CFG.FETCH_DAYS_CHART, FILES.chart, CFG.CACHE_TTL_MIN);
  source = cgChart.source;
  btcUpdatedAt = cgChart.updatedAt;
} catch {
  const sp = await fetchSimplePrice();
  widget.backgroundColor = C.BG;

  if (sp) {
    const t1 = widget.addText(`₿ ${formatUSDFull(sp.price)}`);
    t1.textColor = Color.white(); t1.font = Font.boldSystemFont(24);

    const t2 = widget.addText(`CoinGecko: rate-limit (graphe indisponible)`);
    t2.textColor = new Color("#FFFFFF", 0.65); t2.font = Font.systemFont(12);

    const t3 = widget.addText(`Maj: ${formatTimeHM(sp.updatedAtMs)}`);
    t3.textColor = new Color("#FFFFFF", 0.55); t3.font = Font.systemFont(11);

    widget.refreshAfterDate = new Date(Date.now() + CFG.REFRESH_MIN * 60 * 1000);
    Script.setWidget(widget); Script.complete(); return;
  } else {
    const t = widget.addText("API Error (no cache)");
    t.textColor = Color.white(); t.font = Font.boldSystemFont(14);
    Script.setWidget(widget); Script.complete(); return;
  }
}

const fng = await fetchFNG();
const data = cgChart.json;

if (!data?.prices?.length) {
  widget.backgroundColor = C.BG;
  const t = widget.addText("CG: no prices");
  t.textColor = Color.white(); t.font = Font.boldSystemFont(14);
  Script.setWidget(widget); Script.complete(); return;
}

const cgPoints = data.prices
  .map(p => ({ ms: p[0], price: p[1] }))
  .filter(x => Number.isFinite(x.ms) && Number.isFinite(x.price))
  .sort((a, b) => a.ms - b.ms);

if (cgPoints.length < CFG.DISPLAY_DAYS + 2) {
  widget.backgroundColor = C.BG;
  const t = widget.addText("Not enough data");
  t.textColor = Color.white(); t.font = Font.boldSystemFont(14);
  Script.setWidget(widget); Script.complete(); return;
}

const currentClose = cgPoints[cgPoints.length - 1].price;
const prevClose = cgPoints[cgPoints.length - 2].price;
const changeAbs = currentClose - prevClose;
const changePct = (prevClose !== 0) ? (changeAbs / prevClose * 100) : 0;

const startIdx = cgPoints.length - CFG.DISPLAY_DAYS;
const windowPoints = cgPoints.slice(startIdx);
const prices = windowPoints.map(x => x.price);

const dayKeysUTC = windowPoints.map(x => dayKeyUTC(x.ms));
const dayKeysLocal = windowPoints.map(x => dayKeyLocal(x.ms));

const closesFull = cgPoints.map(x => x.price);
const sma20full = SMA(closesFull, CFG.SMA_FAST);
const sma50full = SMA(closesFull, CFG.SMA_SLOW);
const rsi14full = RSI(closesFull, 14);

const sma20 = sma20full.slice(startIdx);
const sma50 = sma50full.slice(startIdx);

const currentPrice = prices[prices.length - 1];
const lastSma20 = sma20[sma20.length - 1];
const lastSma50 = sma50[sma50.length - 1];

const rsiInfo = rsiTrendArrow(rsi14full);
const rsiColor = (v) => Number.isFinite(v) ? C.RSI : C.STAT_TXT;

// --- W200 ---
let lastW200 = null, w200Source = "none";
const w200Fresh = readW200ValueFresh();
if (w200Fresh) { lastW200 = w200Fresh.value; w200Source = "cache"; }
else {
  try {
    const bw = await fetchBinanceWeeklyKlines();
    const weeklyCloses = bw.json.map(k => parseFloat(k?.[4])).filter(v => Number.isFinite(v));
    const w200series = SMA(weeklyCloses, 200);
    for (let i = w200series.length - 1; i >= 0; i--) {
      if (Number.isFinite(w200series[i])) { lastW200 = w200series[i]; break; }
    }
    if (Number.isFinite(lastW200)) { writeW200Value(lastW200); w200Source = "live"; }
  } catch {
    const any = readW200ValueAny();
    if (any) { lastW200 = any.value; w200Source = "stale"; }
    else { lastW200 = null; w200Source = "none"; }
  }
}

const spot = await fetchBinanceSpotPrice();
const priceForW200 = Number.isFinite(spot?.price) ? spot.price : currentClose;

let deltaS50pct = null;
if (Number.isFinite(lastSma50) && lastSma50 !== 0) deltaS50pct = (currentClose / lastSma50 - 1) * 100;

let deltaS20pct = null;
if (Number.isFinite(lastSma20) && lastSma20 !== 0) deltaS20pct = (currentClose / lastSma20 - 1) * 100;

let deltaW200pct = null;
if (Number.isFinite(lastW200) && lastW200 !== 0 && Number.isFinite(priceForW200)) deltaW200pct = (priceForW200 / lastW200 - 1) * 100;

const regime =
  (Number.isFinite(lastW200) && Number.isFinite(priceForW200))
    ? (priceForW200 >= lastW200 ? "up" : "down")
    : "none";

// (3) show/hide S20 label
let showS20Label = true;
if (Number.isFinite(lastSma20) && Number.isFinite(lastSma50) && Number.isFinite(currentPrice) && currentPrice > 0) {
  const distPct = (Math.abs(lastSma20 - lastSma50) / currentPrice) * 100;
  if (distPct < CFG.S20_HIDE_IF_CLOSE_TO_S50_PCT) showS20Label = false;
}

// --- FNG aligned ---
let fngLatestReal = null, fngVals = null;

if (fng?.json?.data?.length) {
  const sortedDesc = fng.json.data.slice().sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
  const v0 = parseInt(sortedDesc[0]?.value, 10);
  if (Number.isFinite(v0)) fngLatestReal = v0;
}

if (fng?.json?.data?.length) {
  const mapUTC = {}, mapLocal = {}, rawValsNewestFirst = [];
  for (const d of fng.json.data) {
    const v = parseInt(d.value, 10);
    if (!Number.isFinite(v) || v < 0 || v > 100) continue;
    rawValsNewestFirst.push(v);

    const ms = msFromUnix(d.timestamp);
    if (!ms) continue;

    mapUTC[dayKeyUTC(ms)] = v;
    mapLocal[dayKeyLocal(ms)] = v;
  }

  let aligned = dayKeysUTC.map(k => (mapUTC[k] != null ? mapUTC[k] : null));
  const utcMatches = aligned.filter(v => Number.isFinite(v)).length;
  if (utcMatches < Math.floor(CFG.DISPLAY_DAYS * 0.5)) aligned = dayKeysLocal.map(k => (mapLocal[k] != null ? mapLocal[k] : null));

  const known = aligned.filter(v => Number.isFinite(v));
  if (known.length > 0) {
    let last = null;
    for (let i = 0; i < aligned.length; i++) {
      if (Number.isFinite(aligned[i])) last = aligned[i];
      else if (Number.isFinite(last)) aligned[i] = last;
    }
    const firstKnown = aligned.find(v => Number.isFinite(v));
    for (let i = 0; i < aligned.length; i++) if (!Number.isFinite(aligned[i])) aligned[i] = firstKnown;
    fngVals = aligned;
  } else {
    const oldestToNewest = rawValsNewestFirst.slice().reverse();
    fngVals = stretchToDays(oldestToNewest, CFG.DISPLAY_DAYS);
  }
}
if (!fngVals || fngVals.length !== CFG.DISPLAY_DAYS) fngVals = Array(CFG.DISPLAY_DAYS).fill(UI.FNG_FALLBACK);
if (!Number.isFinite(fngLatestReal)) {
  const lastAligned = fngVals[fngVals.length - 1];
  fngLatestReal = Number.isFinite(lastAligned) ? lastAligned : UI.FNG_FALLBACK;
}

// ---------- CANVAS ----------
const ctx = new DrawContext();
ctx.size = new Size(L.w, L.h);
ctx.opaque = false;
ctx.respectScreenScale = true;

ctx.setFillColor(C.BG);
ctx.fill(new Rect(0, 0, L.w, L.h));

// ---------- HEADER ----------
(function drawHeader() {
  const leftW = 70, rightW = 92;
  const midX0 = leftW, midW = L.w - leftW - rightW;
  const centerY = Math.floor(L.header.h / 2);

  ctx.setFont(Font.boldSystemFont(30));
  ctx.setTextColor(new Color("#FFFFFF", 0.90));
  ctx.drawText("₿", new Point(Math.floor((leftW - 22) / 2), centerY - 16));

  const badgeText = (source === "live") ? "LIVE" : "CACHE";
  const badgeColor = (source === "live") ? C.BADGE_LIVE : C.BADGE_CACHE;
  const badgeW = estTextW(badgeText, true) + 10;
  const badgeX = L.w - rightW + Math.floor((rightW - badgeW) / 2);
  const badgeY = centerY - Math.floor(UI.BADGE_H / 2) - 6;
  drawBadgePill(ctx, badgeText, badgeColor, badgeX, badgeY);

  // (4) regime dot
  if (regime !== "none") {
    const dotX = badgeX - 10;
    const dotY = badgeY + 7;
    drawDot(ctx, dotX, dotY, 3.2, (regime === "up") ? C.REG_UP : C.REG_DOWN, new Color("#000000", 0.55), 1);
  }

  const t = formatTimeHM(btcUpdatedAt);
  ctx.setFont(Font.mediumSystemFont(UI.TIME_FONT));
  ctx.setTextColor(C.TIME);
  const timeW = Math.max(20, t.length * (UI.TIME_FONT * 0.55));
  const timeX = (L.w - rightW) + Math.max(0, (rightW - timeW) / 2);
  const timeY = badgeY + UI.BADGE_H + 4;
  ctx.drawText(t, new Point(timeX, timeY));

  const c = (changeAbs >= 0) ? C.HDR_UP : C.HDR_DOWN;
  const priceText = formatUSDFull(currentClose);
  const changeText = `${formatPct(changePct)} (${(changeAbs >= 0 ? "+" : "") + formatUSDFull(changeAbs)})`;

  let pf = 32, cf = 16;
  function estW(txt, bold, size) { return Math.max(10, txt.length * size * (bold ? 0.62 : 0.58)); }

  while (pf > 24) {
    const total = estW(priceText, true, pf) + 14 + estW(changeText, true, cf);
    if (total <= midW) break;
    pf -= 1; if (cf > 13) cf -= 0.5;
  }

  const totalW = estW(priceText, true, pf) + 14 + estW(changeText, true, cf);
  const startX = midX0 + Math.max(0, (midW - totalW) / 2);

  ctx.setFont(Font.boldSystemFont(pf));
  ctx.setTextColor(Color.white());
  ctx.drawText(priceText, new Point(startX, centerY - Math.floor(pf * 0.52)));

  const priceW = estW(priceText, true, pf);
  ctx.setFont(Font.boldSystemFont(cf));
  ctx.setTextColor(c);
  ctx.drawText(changeText, new Point(startX + priceW + 14, centerY - Math.floor(cf * 0.52) + 1));
})();

// ---------- MIDDLE CHART ----------
(function drawMiddleChart() {
  const originX = L.mid.x, originY = L.mid.y;
  const chartW = L.chart.w - L.chart.left - L.chart.right;
  const chartH = L.chart.h - L.chart.top - L.chart.bottom;

  const xL = originX + L.chart.left;
  const xR = originX + L.chart.left + chartW;
  const yTop = originY + L.chart.top;
  const yBot = originY + L.chart.top + chartH;

  const minRaw = Math.min(...prices);
  const maxRaw = Math.max(...prices);

  let minPrice = minRaw, maxPrice = maxRaw;
  const range = Math.max(1, maxPrice - minPrice);
  const pad = range * UI.VERTICAL_PADDING_PCT;
  minPrice -= pad; maxPrice += pad;

  const midRaw = (minRaw + maxRaw) / 2;
  const yMin = normalize(minRaw, minPrice, maxPrice, yTop, yBot);
  const yMid = normalize(midRaw, minPrice, maxPrice, yTop, yBot);
  const yMax = normalize(maxRaw, minPrice, maxPrice, yTop, yBot);

  drawHLine(ctx, xL, xR, yMax, C.GRID);
  drawHLine(ctx, xL, xR, yMid, new Color("#FFFFFF", 0.12));
  drawHLine(ctx, xL, xR, yMin, C.GRID);

  const yLabelMin = yTop;
  const yLabelMax = yBot - UI.FONT_H;
  const xLeaderFrom = xR;
  const scaleXText = xR + UI.RIGHT_LABEL_PAD;

  ctx.setFont(Font.systemFont(UI.SCALE_FONT));
  const scaleUsed = [];
  drawRightPill(ctx, scaleXText, xLeaderFrom, yMax - 7, formatUSDCompact(maxRaw), new Color("#FFFFFF", 0.80), yLabelMin, yLabelMax, scaleUsed, false);
  drawRightPill(ctx, scaleXText, xLeaderFrom, yMid - 7, formatUSDCompact(midRaw), new Color("#FFFFFF", 0.65), yLabelMin, yLabelMax, scaleUsed, false);
  drawRightPill(ctx, scaleXText, xLeaderFrom, yMin - 7, formatUSDCompact(minRaw), new Color("#FFFFFF", 0.80), yLabelMin, yLabelMax, scaleUsed, false);

  function xAt(i, n) { return xL + (i / (n - 1)) * chartW; }

  // Price path
  const pricePath = new Path();
  let lastPriceX = null, lastPriceY = null;
  for (let i = 0; i < prices.length; i++) {
    const x = xAt(i, prices.length);
    const y = normalize(prices[i], minPrice, maxPrice, yTop, yBot);
    if (i === 0) pricePath.move(new Point(x, y));
    else pricePath.addLine(new Point(x, y));
    if (i === prices.length - 1) { lastPriceX = x; lastPriceY = y; }
  }
  strokePathWithHalo(ctx, pricePath, C.PRICE_LINE, 2, 4);

  // SMA20
  const sma20Path = new Path();
  let started20 = false;
  let lastSma20X = null, lastSma20Y = null;
  for (let i = 0; i < sma20.length; i++) {
    if (sma20[i] == null) continue;
    const x = xAt(i, prices.length);
    const y = normalize(sma20[i], minPrice, maxPrice, yTop, yBot);
    if (!started20) { sma20Path.move(new Point(x, y)); started20 = true; }
    else sma20Path.addLine(new Point(x, y));
    lastSma20X = x; lastSma20Y = y;
  }
  if (started20) strokePathWithHalo(ctx, sma20Path, C.SMA20, 1.5, 3.5);

  // SMA50 segments
  let started50 = false, prevX, prevY, lastSma50X = null, lastSma50Y = null, state = null;
  for (let i = 0; i < sma50.length; i++) {
    if (sma50[i] == null) continue;

    const x = xAt(i, prices.length);
    const y = normalize(sma50[i], minPrice, maxPrice, yTop, yBot);

    if (!started50) {
      prevX = x; prevY = y;
      started50 = true;
      state = (prices[i] >= sma50[i]) ? "up" : "down";
      lastSma50X = x; lastSma50Y = y;
      continue;
    }

    const nowState = (prices[i] >= sma50[i]) ? "up" : "down";
    if (nowState !== state) state = nowState;
    const segColor = (state === "up") ? C.UP_SEG : C.DOWN_SEG;

    const seg = new Path();
    seg.move(new Point(prevX, prevY));
    seg.addLine(new Point(x, y));

    ctx.addPath(seg);
    ctx.setStrokeColor(new Color("#000000", 0.55));
    ctx.setLineWidth(5);
    ctx.strokePath();

    ctx.addPath(seg);
    ctx.setStrokeColor(segColor);
    ctx.setLineWidth(3);
    ctx.strokePath();

    prevX = x; prevY = y;
    lastSma50X = x; lastSma50Y = y;
  }

  // Current price dashed
  const curY = normalize(currentPrice, minPrice, maxPrice, yTop, yBot);
  ctx.setStrokeColor(C.PRICE_DASH);
  ctx.setLineWidth(1);
  for (let x = xL; x < xR; x += 8) {
    const d = new Path();
    d.move(new Point(x, curY));
    d.addLine(new Point(x + 4, curY));
    ctx.addPath(d);
    ctx.strokePath();
  }

  // Right labels
  ctx.setFont(Font.boldSystemFont(UI.ONCHART_FONT));
  const usedY = [];
  const labelX = xR + UI.RIGHT_LABEL_PAD;

  let plannedLabels = 1;
  if (Number.isFinite(lastW200)) plannedLabels++;
  if (Number.isFinite(lastSma50)) plannedLabels++;
  if (Number.isFinite(lastSma20)) plannedLabels++;
  if (plannedLabels > CFG.LABEL_STACK_LIMIT) showS20Label = false;

  drawRightPill(ctx, labelX, xLeaderFrom, curY - 8, formatUSDCompact(currentPrice), C.PRICE_LABEL, yLabelMin, yLabelMax, usedY, true);

  // W200 label snap
  if (Number.isFinite(lastW200)) {
    const staleMark = (w200Source === "stale") ? " !" : "";
    if (lastW200 > maxPrice) {
      drawRightPill(ctx, labelX, xLeaderFrom, yLabelMin + 1, `W200 ↑ ${formatUSDCompact(lastW200)}${staleMark}`, C.W200, yLabelMin, yLabelMax, usedY, true);
    } else if (lastW200 < minPrice) {
      drawRightPill(ctx, labelX, xLeaderFrom, yLabelMax - 1, `W200 ↓ ${formatUSDCompact(lastW200)}${staleMark}`, C.W200, yLabelMin, yLabelMax, usedY, true);
    } else {
      const yW = normalize(lastW200, minPrice, maxPrice, yTop, yBot) - 8;
      drawRightPill(ctx, labelX, xLeaderFrom, yW, `W200 ${formatUSDCompact(lastW200)}${staleMark}`, C.W200, yLabelMin, yLabelMax, usedY, true);
    }
  }

  if (Number.isFinite(lastSma50)) {
    const yS50 = normalize(lastSma50, minPrice, maxPrice, yTop, yBot) - 8;
    const col = (currentPrice >= lastSma50) ? C.SMA50_L_UP : C.SMA50_L_DOWN;
    drawRightPill(ctx, labelX, xLeaderFrom, yS50, `S50 ${formatUSDCompact(lastSma50)}`, col, yLabelMin, yLabelMax, usedY, true);
  }

  if (showS20Label && Number.isFinite(lastSma20)) {
    const yS20 = normalize(lastSma20, minPrice, maxPrice, yTop, yBot) - 8;
    drawRightPill(ctx, labelX, xLeaderFrom, yS20, `S20 ${formatUSDCompact(lastSma20)}`, C.SMA20, yLabelMin, yLabelMax, usedY, true);
  }

  // Dots
  if (lastPriceX != null) drawDot(ctx, lastPriceX, lastPriceY, 3.6, Color.white(), new Color("#000000", 0.55), 1);
  if (lastSma50X != null) {
    const s50Dot = (Number.isFinite(lastSma50) && currentPrice >= lastSma50) ? C.UP_SEG : C.DOWN_SEG;
    drawDot(ctx, lastSma50X, lastSma50Y, 3.6, s50Dot, new Color("#000000", 0.55), 1);
  }
  if (lastSma20X != null) drawDot(ctx, lastSma20X, lastSma20Y, 3.3, C.SMA20, new Color("#000000", 0.55), 1);

  // W200 dot (bigger)
  if (Number.isFinite(lastW200) && lastW200 >= minPrice && lastW200 <= maxPrice) {
    const xW = xAt(prices.length - 1, prices.length);
    const yW = normalize(lastW200, minPrice, maxPrice, yTop, yBot);
    drawDot(ctx, xW, yW, 4.6, C.W200, new Color("#000000", 0.55), 1.2);
  }

  // Month markers (2–3)
  function monthKey(ms) { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}`; }
  function monthLabel(ms) { const d = new Date(ms); return d.toLocaleDateString([], { month: "short" }).replace(".", ""); }
  function pickMonthMarkers(points) {
    const n = points.length;
    const tryIdx = [0, Math.floor(n / 2), n - 1, Math.floor(n / 4), Math.floor((3 * n) / 4)];
    const picked = [], seen = new Set();
    for (const i of tryIdx) {
      const ms = points[i]?.ms;
      if (!ms) continue;
      const k = monthKey(ms);
      if (seen.has(k)) continue;
      seen.add(k);
      picked.push({ i, label: monthLabel(ms) });
      if (picked.length >= 3) break;
    }
    return picked.slice(0, 3);
  }

  const markers = pickMonthMarkers(windowPoints);
  if (markers.length >= 2) {
    ctx.setFont(Font.mediumSystemFont(UI.MONTH_FONT));
    ctx.setTextColor(C.MONTH);

    const yText = yBot + 6;
    for (const m of markers) {
      const x = xAt(m.i, prices.length);
      const wEst = Math.max(12, m.label.length * (UI.MONTH_FONT * 0.55));
      const xText = clamp(x - wEst / 2, xL, xR - wEst);
      ctx.drawText(m.label, new Point(xText, yText));
    }
  }
})();

// ---------- FOOTER ----------
(function drawFooter() {
  const padX = 14;
  const topY = L.footer.y + 6;

  const fngCurrent = Number.isFinite(fngLatestReal) ? fngLatestReal : UI.FNG_FALLBACK;
  const fngMainColor = fngColorFor(fngCurrent);

  ctx.setFont(Font.boldSystemFont(UI.FNG_VALUE_FONT));
  ctx.setTextColor(fngMainColor);
  ctx.drawText(`${Math.round(fngCurrent)}`, new Point(padX, topY));

  ctx.setFont(Font.semiboldSystemFont(UI.FNG_LABEL_FONT));
  ctx.setTextColor(fngMainColor);
  ctx.drawText(fngLabelFR(fngCurrent), new Point(padX + 56, topY + 10));

  const boxY = topY + 44;
  const boxH = (L.footer.y + L.footer.h) - boxY - 10;

  const boxRect = new Rect(padX, boxY, L.w - padX * 2, boxH);
  fillRoundRect(ctx, boxRect, 12, C.FNG_BOX);

  const plotX = L.chart.left;
  const plotW = L.w - L.chart.left - L.chart.right;
  const barsRect = new Rect(plotX, boxY, plotW, boxH);
  drawFngBarsIntoRect(ctx, barsRect, fngVals);

  const freeX0 = plotX + plotW + 8;
  const freeXMax = L.w - padX - 6;
  const freeW = Math.max(0, freeXMax - freeX0);

  if (freeW > 40) {
    let y = boxY + 6;

    if (deltaS50pct != null) {
      const col = (deltaS50pct >= 0) ? C.UP_SEG : C.DOWN_SEG;
      const sign = (deltaS50pct >= 0) ? "+" : "";
      drawStatPill(ctx, freeX0, y, `ΔS50 ${sign}${deltaS50pct.toFixed(2)}%`, col);
    } else drawStatPill(ctx, freeX0, y, `ΔS50 --`, C.STAT_TXT);
    y += 21;

    if (deltaS20pct != null) {
      const sign = (deltaS20pct >= 0) ? "+" : "";
      drawStatPill(ctx, freeX0, y, `ΔS20 ${sign}${deltaS20pct.toFixed(2)}%`, C.SMA20);
    } else drawStatPill(ctx, freeX0, y, `ΔS20 --`, C.STAT_TXT);
    y += 21;

    if (deltaW200pct != null) {
      const sign = (deltaW200pct >= 0) ? "+" : "";
      const staleMark = (w200Source === "stale") ? " !" : "";
      drawStatPill(ctx, freeX0, y, `ΔW200${staleMark} ${sign}${deltaW200pct.toFixed(2)}%`, C.W200);
    } else drawStatPill(ctx, freeX0, y, `ΔW200 --`, C.STAT_TXT);
    y += 21;

    const r = Number.isFinite(rsiInfo.last) ? rsiInfo.last : null;
    const rTxt = r == null ? `RSI14 --` : `RSI14 ${r.toFixed(1)} ${rsiInfo.arrow}`;
    drawStatPill(ctx, freeX0, y, rTxt, rsiColor(r));
  }
})();

// ---------- OUTPUT ----------
widget.backgroundImage = ctx.getImage();
widget.refreshAfterDate = new Date(Date.now() + CFG.REFRESH_MIN * 60 * 1000);

if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();

Script.complete();