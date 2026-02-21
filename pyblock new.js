// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: magic;
/**
 * PyBLØCK — Bitcoin Dashboard (Scriptable iOS)
 * ------------------------------------------------------------
 * Widget family: LARGE (dense cards SAFE, no truncation)
 * Data sources:
 *  - mempool.space: height, fees, recent blocks
 *  - blockchain.info: unconfirmed tx, supply (totalbc), BTC for $1, 24h price
 *
 * Features:
 *  - Height (tip)
 *  - Unconfirmed tx
 *  - Fees F/30/60 (sat/vB)
 *  - Price (USD/BTC) + sats per $
 *  - Supply (BTC) + % of 21M minted
 *  - Halving: next height + blocks left + ETA (est.)
 *  - Indicators: next block ETA (avg last blocks) + difficulty adjustment blocks left (2016)
 *  - Offline cache fallback
 *
 * Version: 1.0.0
 * Changelog:
 *  - 1.0.0: packaged release (safe layout + visual accents + indicators + cache)
 *
 * Notes:
 *  - Designed to avoid iOS/Scripable truncation (compact paddings, minimal spacers).
 *  - Some endpoints can be rate-limited; cache prevents empty renders.
 */

// ============================================================
// SETTINGS
// ============================================================

const SETTINGS = {
  // Widget refresh
  refreshMinutes: 10,

  // Cache max age (minutes) used when offline / request fails
  cacheMaxAgeMinutes: 6 * 60,

  // Toggle small icons in labels (keep compact)
  useIcons: true,

  // Thresholds for fee color (sat/vB)
  feeThresholds: { greenMax: 15, yellowMax: 50 },

  // Bitcoin constants
  maxSupplyBTC: 21_000_000,
  halvingInterval: 210_000,
  difficultyInterval: 2016,

  // Timeouts
  requestTimeoutSeconds: 8,

  // UI padding (safe)
  widgetPadding: { top: 8, right: 10, bottom: 8, left: 10 },

  // Compact spacers between cards (safe)
  spacerBetweenCards: 3,
};

// ============================================================
// API ENDPOINTS
// ============================================================

const URLS = {
  height: "https://mempool.space/api/blocks/tip/height",
  fees: "https://mempool.space/api/v1/fees/recommended",
  recentBlocks: "https://mempool.space/api/v1/blocks",
  unconfirmed: "https://blockchain.info/q/unconfirmedcount",
  supply: "https://blockchain.info/q/totalbc",
  btcFor1USD: "https://blockchain.info/tobtc?currency=USD&value=1",
  price24h: "https://blockchain.info/q/24hrprice",
};

// ============================================================
// THEME
// ============================================================

const COLORS = {
  // background
  bgTop: new Color("#0F0F0F"),
  bgBottom: new Color("#000000"),

  // cards
  card: new Color("#151515"),
  card2: new Color("#0B0B0B"),

  // text
  green: new Color("#0aff17"),
  white: new Color("#FFFFFF"),
  soft: new Color("#D2D2D2"),
  soft2: new Color("#9A9A9A"),

  // accents
  yellow: new Color("#FFD60A"),
  red: new Color("#FF453A"),
};

// ============================================================
// CACHE
// ============================================================

const fm = FileManager.local();
const baseDir = fm.joinPath(fm.documentsDirectory(), "pyblock-cache");
const dataPath = fm.joinPath(baseDir, "data.json");
if (!fm.fileExists(baseDir)) fm.createDirectory(baseDir);

// ============================================================
// HELPERS
// ============================================================

function setRefresh(widget, minutes) {
  widget.refreshAfterDate = new Date(Date.now() + minutes * 60 * 1000);
}

function gradientBg(widget) {
  const g = new LinearGradient();
  g.colors = [COLORS.bgTop, COLORS.bgBottom];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  widget.backgroundGradient = g;
}

function feeColor(fastFee) {
  if (fastFee === null || fastFee === undefined || Number.isNaN(fastFee)) return COLORS.soft2;
  if (fastFee <= SETTINGS.feeThresholds.greenMax) return COLORS.green;
  if (fastFee <= SETTINGS.feeThresholds.yellowMax) return COLORS.yellow;
  return COLORS.red;
}

function fmtInt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

function fmtUSD(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function fmtBTC(n, frac = 0) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: frac });
}

function fmtPct(p) {
  if (p === null || p === undefined || Number.isNaN(p)) return "—";
  return p.toFixed(2) + "%";
}

function fmtSatsSmart(sats) {
  if (sats === null || sats === undefined || Number.isNaN(sats)) return "—";
  const v = Number(sats);
  if (v >= 10000) return (v / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return fmtInt(v);
}

function addCenteredText(w, text, font, color) {
  const t = w.addText(String(text));
  t.centerAlignText();
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  return t;
}

function addKVRow(parent, label, value, valueColor, labelSize = 10, valueSize = 11) {
  const row = parent.addStack();
  row.layoutHorizontally();

  const l = row.addText(label);
  l.font = Font.mediumSystemFont(labelSize);
  l.textColor = COLORS.soft2;
  l.lineLimit = 1;

  row.addSpacer();

  const v = row.addText(value);
  v.font = Font.boldSystemFont(valueSize);
  v.textColor = valueColor ?? COLORS.white;
  v.lineLimit = 1;
}

function makeCard(parent, title, accentColor) {
  const card = parent.addStack();
  card.layoutVertically();
  card.backgroundColor = COLORS.card;
  card.cornerRadius = 12;
  card.setPadding(8, 9, 8, 9); // SAFE height

  const head = card.addStack();
  head.layoutHorizontally();

  const bar = head.addText("▌");
  bar.font = Font.boldSystemFont(12);
  bar.textColor = accentColor;

  head.addSpacer(6);

  const t = head.addText(title);
  t.font = Font.boldSystemFont(11);
  t.textColor = COLORS.soft;
  t.lineLimit = 1;

  card.addSpacer(4);
  return card;
}

// -------- Requests --------
async function fetchString(url) {
  const r = new Request(url);
  r.timeoutInterval = SETTINGS.requestTimeoutSeconds;
  return await r.loadString();
}
async function fetchJSON(url) {
  const r = new Request(url);
  r.timeoutInterval = SETTINGS.requestTimeoutSeconds;
  return await r.loadJSON();
}

// -------- Cache helpers --------
function readDataCache() {
  try {
    if (!fm.fileExists(dataPath)) return null;
    return JSON.parse(fm.readString(dataPath));
  } catch (_) {
    return null;
  }
}

function writeDataCache(obj) {
  try {
    fm.writeString(dataPath, JSON.stringify(obj));
  } catch (_) {}
}

function isCacheFresh(cacheObj, maxAgeMin) {
  if (!cacheObj?.ts) return false;
  return (Date.now() - cacheObj.ts) / (1000 * 60) <= maxAgeMin;
}

// -------- Timing / Halving --------
function nextHalvingHeight(height) {
  return (Math.floor(height / SETTINGS.halvingInterval) + 1) * SETTINGS.halvingInterval;
}

function estimateAvgBlockTimeSec(recentBlocksJson) {
  // robust trimmed mean on last blocks timestamps
  try {
    if (!Array.isArray(recentBlocksJson) || recentBlocksJson.length < 3) return 600;

    const ts = recentBlocksJson
      .map((b) => Number(b.timestamp))
      .filter(Number.isFinite)
      .sort((a, b) => a - b);

    if (ts.length < 3) return 600;

    const diffs = [];
    for (let i = 1; i < ts.length; i++) {
      const d = ts[i] - ts[i - 1];
      if (d > 0 && d < 3600) diffs.push(d);
    }
    if (diffs.length < 2) return 600;

    diffs.sort((a, b) => a - b);
    const cut = diffs.length >= 10 ? Math.floor(diffs.length * 0.1) : 0;
    const trimmed = diffs.slice(cut, diffs.length - cut);

    const avg = trimmed.reduce((s, x) => s + x, 0) / trimmed.length;
    return Math.max(300, Math.min(1200, avg));
  } catch (_) {
    return 600;
  }
}

function formatDateFR(d) {
  const df = new DateFormatter();
  df.locale = "fr_FR";
  df.dateFormat = "dd/MM/yyyy";
  return df.string(d);
}

// ============================================================
// DATA LOADING
// ============================================================

async function loadData() {
  const cached = readDataCache();
  const cachedFresh = isCacheFresh(cached, SETTINGS.cacheMaxAgeMinutes);

  const [
    heightRaw,
    feesJson,
    recentBlocksJson,
    unconfirmedRaw,
    supplyRaw,
    btcFor1UsdRaw,
    priceRaw,
  ] = await Promise.all([
    fetchString(URLS.height).catch(() => null),
    fetchJSON(URLS.fees).catch(() => null),
    fetchJSON(URLS.recentBlocks).catch(() => null),
    fetchString(URLS.unconfirmed).catch(() => null),
    fetchString(URLS.supply).catch(() => null),
    fetchString(URLS.btcFor1USD).catch(() => null),
    fetchString(URLS.price24h).catch(() => null),
  ]);

  const heightNum = heightRaw ? Number(heightRaw.trim()) : null;
  const blockHeight = heightNum !== null && Number.isFinite(heightNum) ? heightNum : null;

  const fast = feesJson ? Number(feesJson.fastestFee) : null;
  const halfHour = feesJson ? Number(feesJson.halfHourFee) : null;
  const hour = feesJson ? Number(feesJson.hourFee) : null;

  const unconfirmed = unconfirmedRaw ? Number(unconfirmedRaw.trim()) : null;

  // Supply (blockchain.info totalbc is in satoshis)
  const supplySats = supplyRaw ? Number(supplyRaw.trim()) : null;
  const supplyBTC = supplySats !== null && !Number.isNaN(supplySats) ? supplySats / 1e8 : null;
  const supplyPct =
    supplyBTC !== null && !Number.isNaN(supplyBTC) ? (supplyBTC / SETTINGS.maxSupplyBTC) * 100 : null;

  // BTC for 1$ -> sats/$
  const btcFor1Usd = btcFor1UsdRaw ? Number(btcFor1UsdRaw.trim()) : null;
  const satsPerDollar =
    btcFor1Usd !== null && !Number.isNaN(btcFor1Usd) ? Math.round(btcFor1Usd * 1e8) : null;

  const priceUSD = priceRaw ? Number(priceRaw.trim()) : null;

  // Indicators from recent blocks
  const avgSec = estimateAvgBlockTimeSec(recentBlocksJson);
  const nextBlockMin = avgSec !== null && Number.isFinite(avgSec) ? avgSec / 60 : null;
  const diffBlocksLeft =
    blockHeight !== null ? SETTINGS.difficultyInterval - (blockHeight % SETTINGS.difficultyInterval) : null;

  // Halving
  let halving = null;
  if (blockHeight !== null) {
    const nextH = nextHalvingHeight(blockHeight);
    const blocksLeft = Math.max(0, nextH - blockHeight);
    const etaDate = new Date(Date.now() + blocksLeft * avgSec * 1000);
    halving = { nextHeight: nextH, blocksLeft, etaDateStr: formatDateFR(etaDate) };
  }

  const gotAnything =
    blockHeight !== null ||
    (fast !== null && !Number.isNaN(fast)) ||
    (priceUSD !== null && !Number.isNaN(priceUSD)) ||
    (unconfirmed !== null && !Number.isNaN(unconfirmed)) ||
    (satsPerDollar !== null && !Number.isNaN(satsPerDollar)) ||
    (supplyBTC !== null && !Number.isNaN(supplyBTC)) ||
    halving !== null;

  if (gotAnything) {
    const out = {
      ts: Date.now(),
      blockHeight,
      unconfirmed,
      fast,
      halfHour,
      hour,
      priceUSD,
      satsPerDollar,
      supplyBTC,
      supplyPct,
      nextBlockMin,
      diffBlocksLeft,
      halving,
      _offline: false,
      _stale: false,
    };
    writeDataCache(out);
    return out;
  }

  if (cachedFresh) return { ...cached, _offline: true, _stale: false };
  if (cached) return { ...cached, _offline: true, _stale: true };

  return {
    ts: Date.now(),
    blockHeight: null,
    unconfirmed: null,
    fast: null,
    halfHour: null,
    hour: null,
    priceUSD: null,
    satsPerDollar: null,
    supplyBTC: null,
    supplyPct: null,
    nextBlockMin: null,
    diffBlocksLeft: null,
    halving: null,
    _offline: true,
    _stale: true,
  };
}

// ============================================================
// WIDGET UI
// ============================================================

function iconLabel(plain, withIcon) {
  return SETTINGS.useIcons ? withIcon : plain;
}

async function createWidget() {
  const w = new ListWidget();
  gradientBg(w);
  setRefresh(w, SETTINGS.refreshMinutes);

  w.setPadding(
    SETTINGS.widgetPadding.top,
    SETTINGS.widgetPadding.right,
    SETTINGS.widgetPadding.bottom,
    SETTINGS.widgetPadding.left
  );

  const data = await loadData();

  const status = data._offline ? (data._stale ? "OFFLINE*" : "OFFLINE") : "LIVE";
  addCenteredText(w, `₿ Bitcoin • ${status}`, Font.boldSystemFont(11), COLORS.soft);

  addCenteredText(w, data.blockHeight !== null ? fmtInt(data.blockHeight) : "—", Font.boldSystemFont(32), COLORS.green);

  w.addSpacer(SETTINGS.spacerBetweenCards);

  // NETWORK
  const cNet = makeCard(w, "NETWORK", COLORS.yellow);
  addKVRow(
    cNet,
    iconLabel("Unconfirmed", "⛓ Unconfirmed"),
    data.unconfirmed !== null && !Number.isNaN(data.unconfirmed) ? fmtInt(data.unconfirmed) : "—",
    COLORS.white
  );
  cNet.addSpacer(2);

  const feesLine = `F/30/60: ${
    data.fast !== null && !Number.isNaN(data.fast) ? Math.round(data.fast) : "—"
  } / ${
    data.halfHour !== null && !Number.isNaN(data.halfHour) ? Math.round(data.halfHour) : "—"
  } / ${
    data.hour !== null && !Number.isNaN(data.hour) ? Math.round(data.hour) : "—"
  } sat/vB`;

  addKVRow(cNet, iconLabel("Fees", "⚡ Fees"), feesLine, feeColor(data.fast));
  cNet.addSpacer(2);

  addKVRow(
    cNet,
    iconLabel("Next block", "🕒 Next block"),
    data.nextBlockMin !== null && !Number.isNaN(data.nextBlockMin) ? `≈ ${data.nextBlockMin.toFixed(1)} min` : "—",
    COLORS.soft
  );
  cNet.addSpacer(2);

  addKVRow(
    cNet,
    iconLabel("Diff adj", "🧩 Diff adj"),
    data.diffBlocksLeft !== null && !Number.isNaN(data.diffBlocksLeft) ? `${fmtInt(data.diffBlocksLeft)} blocks` : "—",
    COLORS.soft
  );

  w.addSpacer(SETTINGS.spacerBetweenCards);

  // MARKET
  const cMkt = makeCard(w, "MARKET", COLORS.green);
  addKVRow(
    cMkt,
    iconLabel("Price", "💲 Price"),
    data.priceUSD !== null && !Number.isNaN(data.priceUSD) ? `${fmtUSD(data.priceUSD)} $/BTC` : "—",
    COLORS.white
  );
  cMkt.addSpacer(2);

  addKVRow(
    cMkt,
    iconLabel("sats / $", "🪙 sats / $"),
    data.satsPerDollar !== null && !Number.isNaN(data.satsPerDollar) ? `${fmtSatsSmart(data.satsPerDollar)} sats` : "—",
    feeColor(data.fast)
  );

  w.addSpacer(SETTINGS.spacerBetweenCards);

  // SUPPLY & HALVING
  const cSH = makeCard(w, "SUPPLY & HALVING", COLORS.soft);
  addKVRow(
    cSH,
    iconLabel("Supply", "₿ Supply"),
    data.supplyBTC !== null && !Number.isNaN(data.supplyBTC) ? `${fmtBTC(data.supplyBTC, 0)} BTC` : "—",
    COLORS.white
  );
  cSH.addSpacer(2);

  addKVRow(
    cSH,
    iconLabel("% of 21M", "📈 % of 21M"),
    data.supplyPct !== null && !Number.isNaN(data.supplyPct) ? fmtPct(data.supplyPct) : "—",
    COLORS.soft
  );

  if (data.halving) {
    cSH.addSpacer(3);
    addKVRow(
      cSH,
      iconLabel("Next height", "⏳ Next height"),
      fmtInt(data.halving.nextHeight),
      COLORS.white
    );
    cSH.addSpacer(2);

    addKVRow(
      cSH,
      iconLabel("Blocks left", "🧱 Blocks left"),
      fmtInt(data.halving.blocksLeft),
      COLORS.green
    );
    cSH.addSpacer(2);

    addKVRow(
      cSH,
      iconLabel("ETA", "📅 ETA"),
      `≈ ${data.halving.etaDateStr}`,
      COLORS.soft
    );
  } else {
    cSH.addSpacer(3);
    addKVRow(cSH, iconLabel("Halving", "⏳ Halving"), "—", COLORS.soft2);
  }

  return w;
}

// ============================================================
// RUN
// ============================================================

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();
Script.complete();