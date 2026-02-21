// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: orange; icon-glyph: magic;
// ===================================
//  NBA — Widget MOYEN (mode sombre)
//  Filtre: SAS / NYK
//  + W/L (record) dans l’en-tête
//  + Stats Wembanyama (si match SAS en cours/terminé)
//  Source: cdn.nba.com liveData
// ===================================

const CACHE_MINUTES = 15
const BOX_CACHE_HOURS = 24

const fm = FileManager.local()
const cacheScoreboardPath = fm.joinPath(fm.cacheDirectory(), "nba_scoreboard_cdn.json")

// ---------- FETCH SCOREBOARD ----------
async function fetchTodaysScoreboard() {
  const url = "https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json"
  const req = new Request(url)
  req.headers = {
    "User-Agent": "Mozilla/5.0",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://www.nba.com/"
  }
  req.timeoutInterval = 15
  return await req.loadJSON()
}

async function getScoreboardCached() {
  if (fm.fileExists(cacheScoreboardPath)) {
    try {
      const cached = JSON.parse(fm.readString(cacheScoreboardPath))
      const age = (Date.now() - (cached.fetchedAt || 0)) / 60000
      if (age < CACHE_MINUTES && cached.data) return cached.data
    } catch (_) {}
  }
  const data = await fetchTodaysScoreboard()
  fm.writeString(cacheScoreboardPath, JSON.stringify({ fetchedAt: Date.now(), data }))
  return data
}

// ---------- PARSE + FILTER ----------
function parseGamesFiltered(data) {
  const games = data?.scoreboard?.games || []
  const TEAMS = ["SAS", "NYK"]

  return games
    .map(g => {
      const away = g?.awayTeam || {}
      const home = g?.homeTeam || {}

      const awayPts = (away?.score === "" || away?.score == null) ? null : Number(away.score)
      const homePts = (home?.score === "" || home?.score == null) ? null : Number(home.score)

      const statusText =
        g?.gameStatusText ||
        (g?.gameStatus === 3 ? "Final" : (g?.gameStatus === 2 ? "Live" : "À venir"))

      return {
        gameId: g?.gameId ? String(g.gameId) : null,
        awayCode: away?.teamTricode || "AWAY",
        homeCode: home?.teamTricode || "HOME",
        awayPts,
        homePts,
        status: String(statusText || ""),
        gameStatus: g?.gameStatus ?? null, // 1 soon / 2 live / 3 final
        // ✅ record (souvent dispo dans le scoreboard)
        awayW: (away?.wins === "" || away?.wins == null) ? null : Number(away.wins),
        awayL: (away?.losses === "" || away?.losses == null) ? null : Number(away.losses),
        homeW: (home?.wins === "" || home?.wins == null) ? null : Number(home.wins),
        homeL: (home?.losses === "" || home?.losses == null) ? null : Number(home.losses),
        wemby: null
      }
    })
    .filter(g => TEAMS.includes(g.awayCode) || TEAMS.includes(g.homeCode))
}

// ---------- RECORD (W/L) from games ----------
function computeWL(games) {
  // On déduit W/L de SAS/NYK à partir des teams présentes dans les matchs du jour.
  // Si une équipe ne joue pas aujourd’hui, on garde "—".
  const wl = {
    SAS: { w: null, l: null },
    NYK: { w: null, l: null }
  }

  for (const g of games) {
    if (g.awayCode === "SAS") { wl.SAS.w = g.awayW; wl.SAS.l = g.awayL }
    if (g.homeCode === "SAS") { wl.SAS.w = g.homeW; wl.SAS.l = g.homeL }
    if (g.awayCode === "NYK") { wl.NYK.w = g.awayW; wl.NYK.l = g.awayL }
    if (g.homeCode === "NYK") { wl.NYK.w = g.homeW; wl.NYK.l = g.homeL }
  }

  function fmt(team) {
    const w = wl[team].w
    const l = wl[team].l
    return (Number.isFinite(w) && Number.isFinite(l)) ? `${w}-${l}` : "—"
  }

  return { SAS: fmt("SAS"), NYK: fmt("NYK") }
}

// ---------- HELPERS ----------
function toNum(v) {
  if (v === null || v === undefined || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function minutesFromISO(iso) {
  // "PT31M12.00S" -> "31:12"
  if (!iso || typeof iso !== "string") return null
  const m = iso.match(/PT(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?/)
  if (!m) return null
  const mm = Number(m[1] || 0)
  const ss = Number(m[2] || 0)
  return `${mm}:${String(ss).padStart(2, "0")}`
}

function findWembyPlayer(players) {
  if (!Array.isArray(players)) return null
  return players.find(p =>
    ((p?.familyName || p?.lastName || p?.surname || "").toLowerCase() === "wembanyama") ||
    ((p?.name || "").toLowerCase().includes("wembanyama")) ||
    (((p?.firstName || "") + " " + (p?.familyName || p?.lastName || "")).toLowerCase().includes("wembanyama"))
  ) || null
}

// ---------- BOXSCORE (cache) ----------
function boxCachePath(gameId) {
  return fm.joinPath(fm.cacheDirectory(), `nba_box_${gameId}.json`)
}

async function fetchBoxscore(gameId) {
  const url = `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${gameId}.json`
  const req = new Request(url)
  req.headers = {
    "User-Agent": "Mozilla/5.0",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://www.nba.com/"
  }
  req.timeoutInterval = 15
  return await req.loadJSON()
}

async function getBoxscoreCached(gameId) {
  const path = boxCachePath(gameId)

  if (fm.fileExists(path)) {
    try {
      const cached = JSON.parse(fm.readString(path))
      const ageH = (Date.now() - (cached.fetchedAt || 0)) / (1000 * 60 * 60)
      if (ageH < BOX_CACHE_HOURS && cached.data) return cached.data
    } catch (_) {}
  }

  const data = await fetchBoxscore(gameId)
  fm.writeString(path, JSON.stringify({ fetchedAt: Date.now(), data }))
  return data
}

async function enrichWithWemby(games) {
  for (const g of games) {
    const isSAS = (g.awayCode === "SAS" || g.homeCode === "SAS")
    if (!isSAS) continue

    // Si pas commencé, pas de stats
    if (g.gameStatus === 1) continue

    if (!g.gameId) { g.wemby = "Wemby: gameId manquant"; continue }

    try {
      const box = await getBoxscoreCached(g.gameId)
      const game = box?.game
      if (!game) { g.wemby = "Wemby: boxscore vide"; continue }

      const home = game.homeTeam
      const away = game.awayTeam
      const sasTeam =
        (home?.teamTricode === "SAS") ? home :
        (away?.teamTricode === "SAS") ? away : null

      if (!sasTeam) { g.wemby = "Wemby: SAS non trouvé"; continue }

      const w = findWembyPlayer(sasTeam.players)
      if (!w) { g.wemby = "Wemby: non trouvé"; continue }

      const st = w.statistics || {}
      const pts = toNum(st.points)
      const reb = toNum(st.reboundsTotal)
      const ast = toNum(st.assists)
      const blk = toNum(st.blocks)
      const stl = toNum(st.steals)
      const min = minutesFromISO(st.minutes)

      const playedFlag = (w.played != null) ? String(w.played) : null
      const status = (w.status || "").toString().toUpperCase()
      if (playedFlag === "0" || status === "INACTIVE") {
        g.wemby = "Wemby: DNP"
        continue
      }

      // Format compact lisible
      const parts = []
      if (pts !== null) parts.push(`${pts}p`)
      if (reb !== null) parts.push(`${reb}r`)
      if (ast !== null) parts.push(`${ast}a`)
      if (blk !== null) parts.push(`${blk}b`)
      if (stl !== null) parts.push(`${stl}s`)
      const base = parts.length ? `Wemby ${parts.join(" ")}` : "Wemby: stats indispo"
      g.wemby = min ? `${base} (${min})` : base

    } catch (_) {
      g.wemby = "Wemby: erreur boxscore"
    }
  }
  return games
}

// ---------- UI ----------
function addBadge(stack, text, color) {
  const badge = stack.addStack()
  badge.backgroundColor = color
  badge.cornerRadius = 6
  badge.setPadding(2, 6, 2, 6)

  const t = badge.addText(text)
  t.font = Font.boldSystemFont(9)
  t.textColor = Color.white()
  t.lineLimit = 1
}

function fit1(t, minScale = 0.85) {
  t.lineLimit = 1
  t.minimumScaleFactor = minScale
  return t
}

function buildMediumWidget(games, wl) {
  const w = new ListWidget()
  w.setPadding(14, 14, 14, 14)

  const theme = {
    text: new Color("#F9FAFB"),
    subtle: new Color("#9CA3AF"),
    dim: new Color("#6B7280"),
    card: new Color("#111827"),
    accent: new Color("#93C5FD"),
    lose: new Color("#9CA3AF")
  }

  const gradient = new LinearGradient()
  gradient.colors = [new Color("#0B1220"), new Color("#000000")]
  gradient.locations = [0, 1]
  w.backgroundGradient = gradient

  // Header row
  const header = w.addStack()
  header.layoutHorizontally()
  header.centerAlignContent()

  const title = header.addText("🏀 NBA")
  title.font = Font.boldSystemFont(15)
  title.textColor = theme.text
  fit1(title, 0.95)

  header.addSpacer()

  const tag = header.addText("SAS / NYK")
  tag.font = Font.systemFont(11)
  tag.textColor = theme.subtle
  fit1(tag, 0.85)

  w.addSpacer(6)

  // ✅ W/L lines
  const wlLine = w.addText(`SAS ${wl.SAS}   ·   NYK ${wl.NYK}`)
  wlLine.font = Font.systemFont(11)
  wlLine.textColor = theme.subtle
  wlLine.lineLimit = 1
  wlLine.minimumScaleFactor = 0.8

  w.addSpacer(6)

  const updated = w.addText(`Maj: ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`)
  updated.font = Font.systemFont(10)
  updated.textColor = theme.dim
  fit1(updated, 0.9)

  w.addSpacer(10)

  if (!games.length) {
    const t = w.addText("Aucun match SAS / NYK")
    t.font = Font.systemFont(13)
    t.textColor = theme.subtle
    t.lineLimit = 2
    return w
  }

  // Widget moyen = 2 cartes max
  for (const g of games.slice(0, 2)) {
    addGameCardMedium(w, g, theme)
    w.addSpacer(10)
  }

  return w
}

function addGameCardMedium(widget, g, theme) {
  const card = widget.addStack()
  card.layoutVertically()
  card.backgroundColor = theme.card
  card.cornerRadius = 14
  card.setPadding(12, 12, 12, 12)

  const hasScore = (g.awayPts !== null && g.homePts !== null)
  const awayWin = hasScore && g.awayPts > g.homePts
  const homeWin = hasScore && g.homePts > g.awayPts

  // Away
  const rowA = card.addStack()
  rowA.layoutHorizontally()
  rowA.centerAlignContent()

  const aName = rowA.addText(g.awayCode)
  aName.font = awayWin ? Font.boldSystemFont(14) : Font.systemFont(14)
  aName.textColor = awayWin ? theme.text : theme.lose
  fit1(aName, 0.9)

  rowA.addSpacer()

  const aScore = rowA.addText(String(g.awayPts ?? "-"))
  aScore.font = awayWin ? Font.boldSystemFont(14) : Font.systemFont(14)
  aScore.textColor = awayWin ? theme.text : theme.lose
  fit1(aScore, 0.9)

  card.addSpacer(4)

  // Home
  const rowH = card.addStack()
  rowH.layoutHorizontally()
  rowH.centerAlignContent()

  const hName = rowH.addText(g.homeCode)
  hName.font = homeWin ? Font.boldSystemFont(14) : Font.systemFont(14)
  hName.textColor = homeWin ? theme.text : theme.lose
  fit1(hName, 0.9)

  rowH.addSpacer()

  const hScore = rowH.addText(String(g.homePts ?? "-"))
  hScore.font = homeWin ? Font.boldSystemFont(14) : Font.systemFont(14)
  hScore.textColor = homeWin ? theme.text : theme.lose
  fit1(hScore, 0.9)

  card.addSpacer(8)

  // Status + badge
  const statusRow = card.addStack()
  statusRow.layoutHorizontally()
  statusRow.centerAlignContent()

  if (g.gameStatus === 3) addBadge(statusRow, "FINAL", new Color("#374151"))
  else if (g.gameStatus === 2) addBadge(statusRow, "LIVE", new Color("#DC2626"))
  else addBadge(statusRow, "SOON", new Color("#2563EB"))

  statusRow.addSpacer(8)

  const shortStatus = (g.status || "").replace("End of", "End").slice(0, 22)
  const st = statusRow.addText(shortStatus)
  st.font = Font.systemFont(10)
  st.textColor = theme.subtle
  st.lineLimit = 1
  st.minimumScaleFactor = 0.75

  // Wemby
  if ((g.awayCode === "SAS" || g.homeCode === "SAS") && g.wemby) {
    card.addSpacer(8)
    const wb = card.addText(g.wemby)
    wb.font = Font.mediumSystemFont(12)
    wb.textColor = theme.accent
    wb.lineLimit = 2
    wb.minimumScaleFactor = 0.95
  }
}

// ---------- MAIN ----------
try {
  const data = await getScoreboardCached()
  let games = parseGamesFiltered(data)

  const wl = computeWL(games) // ✅ W/L ici

  games = await enrichWithWemby(games)

  const widget = buildMediumWidget(games, wl)
  Script.setWidget(widget)
  Script.complete()

} catch (e) {
  const w = new ListWidget()
  w.setPadding(14, 14, 14, 14)

  const gradient = new LinearGradient()
  gradient.colors = [new Color("#0B1220"), new Color("#000000")]
  gradient.locations = [0, 1]
  w.backgroundGradient = gradient

  const t = w.addText("Erreur NBA ⚠️")
  t.font = Font.boldSystemFont(15)
  t.textColor = new Color("#F9FAFB")

  w.addSpacer(6)

  const msg = w.addText(String(e?.message || e))
  msg.font = Font.systemFont(10)
  msg.textColor = new Color("#9CA3AF")
  msg.lineLimit = 2
  msg.minimumScaleFactor = 0.85

  Script.setWidget(w)
  Script.complete()
}