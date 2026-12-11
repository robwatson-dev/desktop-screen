import http from "node:http";
import crypto from "node:crypto";
import dgram from "node:dgram";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8686;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

const RSS_FEEDS = [
  {
    source: "Guardian News",
    kind: "news", // which sidebar panel: News Headlines or Sports Headlines
    url: "https://www.theguardian.com/uk-news/rss",
    fallbackUrl: "https://www.theguardian.com/uk-news"
  },
  {
    source: "Guardian Sport",
    kind: "sport", // which sidebar panel: News Headlines or Sports Headlines
    url: "https://www.theguardian.com/sport/rss",
    fallbackUrl: "https://www.theguardian.com/sport"
  },
  {
    source: "Independent News",
    kind: "news", // which sidebar panel: News Headlines or Sports Headlines
    url: "https://www.independent.co.uk/news/uk/rss",
    fallbackUrl: "https://www.independent.co.uk/news/uk"
  },
  {
    source: "Independent Sport",
    kind: "sport", // which sidebar panel: News Headlines or Sports Headlines
    url: "https://www.independent.co.uk/sport/rss",
    fallbackUrl: "https://www.independent.co.uk/sport"
  },
  {
    source: "BBC News",
    kind: "news", // which sidebar panel: News Headlines or Sports Headlines
    url: "https://feeds.bbci.co.uk/news/rss.xml",
    fallbackUrl: "https://www.bbc.co.uk/news"
  },
  {
    source: "BBC Sport",
    kind: "sport", // which sidebar panel: News Headlines or Sports Headlines
    url: "https://feeds.bbci.co.uk/sport/rss.xml",
    fallbackUrl: "https://www.bbc.co.uk/sport"
  }
];

function decodeXmlEntities(str = "") {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

// RSS has no breaking flag, so a story is "breaking" only if it was FIRST published in the last hour.
// The feed's pubDate can't be used for that: BBC moves it to the latest update. So the first time the
// server sees a story it reads "datePublished" from the article page (BBC, Guardian and Independent all publish it),
// then remembers it, keyed on the guid without BBC's revision suffix (…/articles/abc#3), and saves that
// to disk so a restart doesn't refetch. If the page can't be read, the earliest pubDate seen is used.
const BREAKING_WINDOW_MS = 60 * 60 * 1000;
const FIRST_PUBLISHED_FILE = path.join(__dirname, ".cache", "news-first-published.json");
const FIRST_PUBLISHED_KEEP_MS = 3 * 24 * 60 * 60 * 1000;

const firstPublished = loadFirstPublished();

function loadFirstPublished() {
  try {
    return new Map(Object.entries(JSON.parse(fs.readFileSync(FIRST_PUBLISHED_FILE, "utf8"))));
  } catch {
    return new Map();
  }
}

function saveFirstPublished() {
  const cutoff = Date.now() - FIRST_PUBLISHED_KEEP_MS;
  for (const [key, ms] of firstPublished) if (ms < cutoff) firstPublished.delete(key);
  try {
    fs.mkdirSync(path.dirname(FIRST_PUBLISHED_FILE), { recursive: true });
    fs.writeFileSync(FIRST_PUBLISHED_FILE, JSON.stringify(Object.fromEntries(firstPublished)));
  } catch (err) {
    console.warn(`Could not save news first-published times: ${err.message}`);
  }
}

function storyKey(guid, link) {
  // Strip the revision ("#3") and tracking query string so every update of a story shares one key.
  return (guid || link || "").replace(/#\d+$/, "").replace(/\?.*$/, "");
}

// Earliest publish time seen for this story (ms), recording this sighting.
function recordFirstPublished(key, publishedAt) {
  const published = Date.parse(publishedAt || "");
  if (!key || Number.isNaN(published)) return firstPublished.get(key) ?? null;
  const known = firstPublished.get(key);
  if (known === undefined || published < known) firstPublished.set(key, published);
  return firstPublished.get(key);
}

const articleLookups = new Set(); // story keys whose page has been tried this run

async function articleDatePublished(link) {
  const response = await fetch(link, {
    // The Guardian refuses clients that claim to be a browser ("Mozilla/5.0…"), so use an honest name.
    headers: { "User-Agent": "Wallboard/1.0" },
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) return null;
  const match = (await response.text()).match(/"datePublished"\s*:\s*"([^"]+)"/);
  return match ? match[1] : null;
}

async function firstPublishedFor(key, link, pubDate) {
  if (key && !firstPublished.has(key) && !articleLookups.has(key)) {
    articleLookups.add(key);
    try {
      const published = await articleDatePublished(link);
      if (published) return recordFirstPublished(key, published);
    } catch {
      // Fall through to the feed's date.
    }
  }
  return recordFirstPublished(key, pubDate);
}

// A story's photo from its RSS item, if it has one: media:thumbnail / media:content (BBC, Guardian,
// Independent) or an image enclosure (Louder). Picks the smallest that is at least 300px wide, as
// the sidebar shows it as a thumbnail; BBC's 240px thumbnails are swapped for its 480px size.
function rssImage(block) {
  const candidates = [...block.matchAll(/<(?:media:thumbnail|media:content|enclosure)\b([^>]*)>/gi)]
    .map((m) => {
      const attrs = m[1];
      const url = decodeXmlEntities(attrs.match(/\burl="([^"]+)"/i)?.[1] || "");
      const type = attrs.match(/\b(?:type|medium)="([^"]+)"/i)?.[1] || "image";
      const width = Number(attrs.match(/\bwidth="(\d+)"/i)?.[1]) || 0;
      return { url, width, isImage: /image/i.test(type) || /^media:thumbnail/i.test(m[0].slice(1)) };
    })
    .filter((c) => /^https:\/\//.test(c.url) && c.isImage);
  if (!candidates.length) return null;
  const bigEnough = candidates.filter((c) => c.width >= 300).sort((a, b) => a.width - b.width);
  const pick = bigEnough[0] || candidates.sort((a, b) => b.width - a.width)[0];
  return pick.url.replace(/(ichef\.bbci\.co\.uk\/ace\/standard\/)240\//, "$1480/");
}

// Stories per news feed: enough to fill the News and Sports Headlines panels.
const NEWS_PER_FEED = 5;

function parseRssItems(xml, feed, limit = NEWS_PER_FEED) {
  const { source, kind, fallbackUrl } = feed;
  const itemMatches = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0, limit);
  return Promise.all(
    itemMatches.map(async (m) => {
      const block = m[1];
      const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
      const guidMatch = block.match(/<guid\b[^>]*>([\s\S]*?)<\/guid>/i);
      const dateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);
      const link = decodeXmlEntities(linkMatch?.[1] || fallbackUrl);
      const key = storyKey(decodeXmlEntities(guidMatch?.[1] || ""), link);
      const first = await firstPublishedFor(key, link, dateMatch?.[1]?.trim());
      return {
        source,
        kind,
        title: decodeXmlEntities(titleMatch?.[1] || "Headline"),
        link,
        image: rssImage(block),
        publishedAt: first ? new Date(first).toISOString() : null,
        breaking: first !== null && Date.now() - first <= BREAKING_WINDOW_MS
      };
    })
  );
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

async function handleNewsApi(res) {
  const results = await Promise.all(
    RSS_FEEDS.map(async (feed) => {
      try {
        const response = await fetch(feed.url, {
          headers: { "User-Agent": "Wallboard/1.0" }
        });
        if (!response.ok) return [];
        const xml = await response.text();
        return await parseRssItems(xml, feed);
      } catch {
        return [];
      }
    })
  );
  saveFirstPublished();
  // Newest first; breaking stories are the newest, so they lead each panel.
  const items = results.flat().sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
  sendJson(res, 200, { items });
}

// OpenSky's free anonymous allowance is about 400 calls a day, so each area is fetched at most once
// a minute (shared by every tab), and if OpenSky fails or refuses, the last good copy is served
// marked stale. After a refusal (429) nothing is sent until OpenSky's retry-after time has passed.
const FLIGHTS_TTL_MS = 60 * 1000;
const flightsCache = new Map(); // upstream url -> { payload, fetchedAt }
let openSkyBlockedUntil = 0;

async function handleFlightsApi(reqUrl, res) {
  const lamin = reqUrl.searchParams.get("lamin") ?? "51.45";
  const lamax = reqUrl.searchParams.get("lamax") ?? "51.65";
  const lomin = reqUrl.searchParams.get("lomin") ?? "-0.15";
  const lomax = reqUrl.searchParams.get("lomax") ?? "0.20";

  const upstream = `https://opensky-network.org/api/states/all?lamin=${encodeURIComponent(lamin)}&lamax=${encodeURIComponent(lamax)}&lomin=${encodeURIComponent(lomin)}&lomax=${encodeURIComponent(lomax)}`;
  const cached = flightsCache.get(upstream);
  if (cached && Date.now() - cached.fetchedAt < FLIGHTS_TTL_MS) {
    sendJson(res, 200, cached.payload);
    return;
  }
  const serveStale = (reason) => {
    if (cached) sendJson(res, 200, { ...cached.payload, stale: true, reason });
    else sendJson(res, 502, { error: reason, states: [] });
  };
  if (Date.now() < openSkyBlockedUntil) {
    serveStale("OpenSky's daily limit is reached");
    return;
  }
  try {
    const response = await fetch(upstream, { signal: AbortSignal.timeout(10_000) });
    if (response.status === 429) {
      const waitSec = Number(response.headers.get("x-rate-limit-retry-after-seconds")) || 15 * 60;
      openSkyBlockedUntil = Date.now() + waitSec * 1000;
      serveStale("OpenSky's daily limit is reached");
      return;
    }
    if (!response.ok) {
      serveStale(`OpenSky status ${response.status}`);
      return;
    }
    const data = await response.json();
    const payload = { states: data.states || [], fetchedAt: new Date().toISOString() };
    flightsCache.set(upstream, { payload, fetchedAt: Date.now() });
    sendJson(res, 200, payload);
  } catch (err) {
    serveStale(err.name === "TimeoutError" ? "OpenSky timed out" : err.message);
  }
}

// Callsign -> route lookups via adsbdb.com, cached so each callsign is only fetched occasionally.
const ROUTE_CACHE = new Map();
const ROUTE_TTL_MS = 12 * 60 * 60 * 1000;
const UNKNOWN_ROUTE_TTL_MS = 60 * 60 * 1000;
const MAX_ROUTE_LOOKUPS = 20;

async function lookupRoute(callsign) {
  const cached = ROUTE_CACHE.get(callsign);
  if (cached && cached.expires > Date.now()) return cached.route;

  const response = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(callsign)}`);
  if (response.status === 404) {
    ROUTE_CACHE.set(callsign, { route: null, expires: Date.now() + UNKNOWN_ROUTE_TTL_MS });
    return null;
  }
  if (!response.ok) throw new Error(`adsbdb status ${response.status}`);

  const data = await response.json();
  const fr = data?.response?.flightroute;
  const route = fr
    ? {
        origin: fr.origin?.iata_code || null,
        destination: fr.destination?.iata_code || null,
        originCity: fr.origin?.municipality || null,
        destinationCity: fr.destination?.municipality || null,
        // Airport positions, so the board can reject a stale route that doesn't pass anywhere near the aircraft.
        originPos: fr.origin?.latitude != null ? [fr.origin.latitude, fr.origin.longitude] : null,
        destinationPos: fr.destination?.latitude != null ? [fr.destination.latitude, fr.destination.longitude] : null
      }
    : null;
  ROUTE_CACHE.set(callsign, { route, expires: Date.now() + (route ? ROUTE_TTL_MS : UNKNOWN_ROUTE_TTL_MS) });
  return route;
}

// Returns { CALLSIGN: {origin, destination} | null }. null = adsbdb doesn't know it;
// a callsign missing from the result means the lookup failed (client falls back to its own guess).
async function handleRoutesApi(reqUrl, res) {
  const callsigns = (reqUrl.searchParams.get("callsigns") || "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z0-9]{2,8}$/.test(c))
    .slice(0, MAX_ROUTE_LOOKUPS);

  const results = await Promise.allSettled(callsigns.map((c) => lookupRoute(c)));
  const routes = {};
  results.forEach((r, i) => {
    if (r.status === "fulfilled") routes[callsigns[i]] = r.value;
  });
  sendJson(res, 200, { routes });
}

// Football data from ESPN's public (unofficial, keyless) feeds, each cached so ESPN is only hit occasionally.
const ESPN = "https://site.api.espn.com/apis";
const LEAGUE_URL = `${ESPN}/v2/sports/soccer/eng.1/standings`;
const LIVERPOOL_ESPN_ID = 364;
const LIVERPOOL_URL = `${ESPN}/site/v2/sports/soccer/all/teams/${LIVERPOOL_ESPN_ID}/schedule?fixture=true`;
// Competitions shown under "Today" and "Tomorrow", in display order.
const MATCH_COMPETITIONS = [
  { slug: "eng.1", label: "Premier League" },
  { slug: "uefa.champions", label: "Champions League" },
  { slug: "uefa.europa", label: "Europa League" },
  { slug: "uefa.europa.conf", label: "Conference League" },
  { slug: "eng.fa", label: "FA Cup" },
  { slug: "eng.league_cup", label: "League Cup" }
];
const COMPETITION_SHORT = {
  "Premier League": "PL",
  "English Premier League": "PL",
  "UEFA Champions League": "UCL",
  "UEFA Europa League": "UEL",
  "UEFA Conference League": "UECL",
  "FA Cup": "FA Cup",
  "English FA Cup": "FA Cup",
  "Carabao Cup": "EFL Cup",
  "English Carabao Cup": "EFL Cup"
};

const ESPN_CACHE = new Map();

// Fetches JSON from ESPN with a per-URL cache. If ESPN fails, returns the last good copy if there is one.
async function fetchEspn(url, ttlMs) {
  const cached = ESPN_CACHE.get(url);
  if (cached && cached.expires > Date.now()) return cached.data;
  try {
    const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 Wallboard/1.0" } });
    if (!response.ok) throw new Error(`ESPN status ${response.status}`);
    const data = await response.json();
    ESPN_CACHE.set(url, { data, expires: Date.now() + ttlMs });
    return data;
  } catch (err) {
    if (cached) return cached.data;
    throw err;
  }
}

function parseStandings(data) {
  const entries = data?.children?.[0]?.standings?.entries || [];
  return entries
    .map((e) => {
      const stats = Object.fromEntries((e.stats || []).map((st) => [st.name, st.displayValue]));
      return {
        position: Number(stats.rank) || null,
        team: e.team?.shortDisplayName || e.team?.displayName || "?",
        abbreviation: e.team?.abbreviation || "",
        played: Number(stats.gamesPlayed) || 0,
        goalDifference: stats.pointDifferential || "0",
        points: Number(stats.points) || 0
      };
    })
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
}

// One match in a shape the client can render: kickoff, teams, score and state (pre / in / post).
function parseMatch(event) {
  const comp = event?.competitions?.[0] || {};
  const status = comp.status?.type || event?.status?.type || {};
  const side = (homeAway) => {
    const c = (comp.competitors || []).find((x) => x.homeAway === homeAway) || {};
    const score = c.score?.displayValue ?? c.score;
    return { team: c.team?.shortDisplayName || c.team?.displayName || "?", id: String(c.team?.id || ""), score: score ?? null };
  };
  return {
    kickoff: event.date,
    home: side("home"),
    away: side("away"),
    state: status.state || "pre",
    detail: status.shortDetail || status.description || ""
  };
}

// YYYYMMDD for today in London (plus addDays), as ESPN's scoreboard expects.
function londonDateKey(addDays = 0) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date())
    .split("-")
    .map(Number);
  // Do the day arithmetic in UTC so clock changes can't skip or repeat a day.
  return new Date(Date.UTC(y, m - 1, d + addDays)).toISOString().slice(0, 10).replaceAll("-", "");
}

// Every listed competition's games on one day, grouped by competition. Competitions with no games are left out.
async function matchesOnDay(dateKey, ttlMs) {
  const results = await Promise.allSettled(
    MATCH_COMPETITIONS.map((c) => fetchEspn(`${ESPN}/site/v2/sports/soccer/${c.slug}/scoreboard?dates=${dateKey}`, ttlMs))
  );
  return MATCH_COMPETITIONS.map((c, i) => {
    const r = results[i];
    if (r.status !== "fulfilled") return { competition: c.label, error: true, matches: [] };
    const matches = (r.value.events || []).map(parseMatch).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
    return { competition: c.label, matches };
  }).filter((g) => g.matches.length || g.error);
}

async function handleLeagueApi(res) {
  try {
    const table = parseStandings(await fetchEspn(LEAGUE_URL, 10 * 60 * 1000));
    if (!table.length) throw new Error("No standings returned");
    sendJson(res, 200, { table });
  } catch (err) {
    sendJson(res, 502, { error: err.message, table: [] });
  }
}

async function handleFixturesApi(res) {
  const [liverpoolResult, today, tomorrow] = await Promise.allSettled([
    fetchEspn(LIVERPOOL_URL, 30 * 60 * 1000),
    // Short cache today so live scores stay fresh; tomorrow only needs kick-off times.
    matchesOnDay(londonDateKey(0), 2 * 60 * 1000),
    matchesOnDay(londonDateKey(1), 30 * 60 * 1000)
  ]);

  const liverpool =
    liverpoolResult.status === "fulfilled"
      ? (liverpoolResult.value.events || [])
          .filter((e) => e?.competitions?.[0]?.status?.type?.completed !== true)
          .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
          .slice(0, 3)
          .map((e) => {
            const name = e.league?.name || e.league?.shortName || "";
            return { ...parseMatch(e), competition: COMPETITION_SHORT[name] || e.league?.abbreviation || name };
          })
      : null;

  // Today is always listed (so "no games today" can be said); tomorrow only if it has games.
  const days = [{ label: "Today", groups: today.status === "fulfilled" ? today.value : [] }];
  const tomorrowGroups = tomorrow.status === "fulfilled" ? tomorrow.value : [];
  if (tomorrowGroups.some((g) => g.matches.length)) days.push({ label: "Tomorrow", groups: tomorrowGroups });

  sendJson(res, 200, { liverpool, liverpoolId: String(LIVERPOOL_ESPN_ID), days });
}

// National Rail departures (Rail Data Marketplace "Live Departure Board"; free, needs a key).
// Put the key in .env as RDM_API_KEY=... (see .env.example); it stays on the server.
// RDM_LDB_BASE overrides the endpoint if National Rail moves it.
const LDB_BASE =
  process.env.RDM_LDB_BASE || "https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120";
const LDB_TTL_MS = 30 * 1000;
const ldbCache = new Map();

const stripHtml = (str = "") => decodeXmlEntities(String(str).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function parseDepartureBoard(data) {
  const services = (data?.trainServices || []).map((svc) => ({
    id: svc.serviceID || null, // lets the board merge one train seen at several London stations
    std: svc.std || null, // scheduled, "HH:MM"
    etd: svc.etd || null, // "On time", "Delayed", "Cancelled" or an expected "HH:MM"
    platform: svc.platform || null,
    destination: (svc.destination || []).map((d) => d.locationName).filter(Boolean).join(" & ") || "Service",
    operator: svc.operator || null,
    cancelled: Boolean(svc.isCancelled) || /cancel/i.test(svc.etd || ""),
    reason: svc.cancelReason || svc.delayReason || null,
    // Every station the train still calls at (CRS codes), so a board can be split by direction.
    calling: (svc.subsequentCallingPoints || []).flatMap((list) => (list.callingPoint || []).map((c) => c.crs)).filter(Boolean)
  }));
  const messages = (data?.nrccMessages || [])
    .map((m) => stripHtml(typeof m === "string" ? m : m.Value ?? m.value ?? ""))
    .filter(Boolean);
  return { station: data?.locationName || null, services, messages };
}

async function handleNationalRailApi(reqUrl, res) {
  const apiKey = (process.env.RDM_API_KEY || "").trim();
  if (!apiKey) {
    sendJson(res, 503, { error: "No National Rail key: add RDM_API_KEY to .env and restart the server", services: [] });
    return;
  }
  const crs = (reqUrl.searchParams.get("crs") || "").toUpperCase();
  const filterCrs = (reqUrl.searchParams.get("filterCrs") || "").toUpperCase();
  const filterType = reqUrl.searchParams.get("filterType") === "from" ? "from" : "to";
  const numRows = Math.min(Math.max(Number(reqUrl.searchParams.get("rows")) || 10, 1), 50);
  if (!/^[A-Z]{3}$/.test(crs) || (filterCrs && !/^[A-Z]{3}$/.test(filterCrs))) {
    sendJson(res, 400, { error: "crs and filterCrs must be 3-letter station codes", services: [] });
    return;
  }

  const query = new URLSearchParams({ numRows: String(numRows) });
  if (filterCrs) {
    query.set("filterCrs", filterCrs);
    query.set("filterType", filterType);
  }
  const url = `${LDB_BASE}/GetDepBoardWithDetails/${crs}?${query}`;
  const cached = ldbCache.get(url);
  if (cached && cached.expires > Date.now()) {
    sendJson(res, 200, cached.payload);
    return;
  }
  try {
    const response = await fetch(url, { headers: { "x-apikey": apiKey, accept: "application/json" } });
    if (!response.ok) throw new Error(`National Rail status ${response.status}`);
    const payload = { ...parseDepartureBoard(await response.json()), fetchedAt: new Date().toISOString() };
    ldbCache.set(url, { payload, expires: Date.now() + LDB_TTL_MS });
    sendJson(res, 200, payload);
  } catch (err) {
    if (cached) sendJson(res, 200, { ...cached.payload, stale: true });
    else sendJson(res, 502, { error: err.message, services: [] });
  }
}

// Bus departures outside London from bustimes.org (free, no key; it merges the Bus Open Data
// Service with operators' live feeds). There is no JSON API for stop departures, so this reads
// the departures table that its stop pages load. Cached for a minute to be a polite client.
const BUSTIMES_TTL_MS = 60 * 1000;
const bustimesCache = new Map();

const cellText = (html = "") => decodeXmlEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function parseBustimesDepartures(html) {
  // Only the first table: today's departures (a link to the next day follows it).
  const body = html.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1] || "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((row) => [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]))
    .filter((cells) => cells.length >= 3)
    .map((cells) => {
      const time = (cell) => cellText(cell).match(/\b\d{2}:\d{2}\b/)?.[0] || null;
      return {
        route: cellText(cells[0]),
        // The destination cell also holds the vehicle (fleet number and registration): drop that.
        destination: cellText(cells[1].replace(/<div class="vehicle"[\s\S]*?<\/div>/i, "")),
        scheduled: time(cells[2]),
        expected: cells[3] ? time(cells[3]) : null // only present when the bus is tracked live
      };
    })
    .filter((d) => d.route && d.scheduled);
}

async function handleBustimesApi(reqUrl, res) {
  const stop = (reqUrl.searchParams.get("stop") || "").toUpperCase();
  if (!/^[0-9A-Z]{6,14}$/.test(stop)) {
    sendJson(res, 400, { error: "stop must be an ATCO stop code", departures: [] });
    return;
  }
  const cached = bustimesCache.get(stop);
  if (cached && cached.expires > Date.now()) {
    sendJson(res, 200, cached.payload);
    return;
  }
  try {
    const response = await fetch(`https://bustimes.org/stops/${stop}/departures`, {
      headers: { "User-Agent": "Mozilla/5.0 (desktop-screen wallboard)" }
    });
    if (!response.ok) throw new Error(`bustimes.org status ${response.status}`);
    const payload = { departures: parseBustimesDepartures(await response.text()) };
    bustimesCache.set(stop, { payload, expires: Date.now() + BUSTIMES_TTL_MS });
    sendJson(res, 200, payload);
  } catch (err) {
    if (cached) sendJson(res, 200, { ...cached.payload, stale: true });
    else sendJson(res, 502, { error: err.message, departures: [] });
  }
}

// Eurostar departures and arrivals at St Pancras from the Realtime Trains API (free personal
// token from api-portal.rtt.io, set as RTT_TOKEN in .env). The free limit is 1,000 calls a day,
// so one call (everything calling at the station) is made at most every 3 minutes: ~480 a day.
const RTT_BASE = process.env.RTT_API_BASE || "https://data.rtt.io";
const RTT_TTL_MS = 3 * 60 * 1000;
const RTT_WINDOW_MIN = 240;
const rttCache = new Map();
let rttAccess = null; // { token, validUntil } when RTT_TOKEN is a refresh token

// RTT issues either a long-life access token or a refresh token. Try exchanging it; if RTT says
// no, it is already an access token and is used as is.
async function rttAccessToken(token) {
  if (rttAccess === false) return token;
  if (rttAccess && Date.parse(rttAccess.validUntil) - Date.now() > 60 * 1000) return rttAccess.token;
  const response = await fetch(`${RTT_BASE}/api/get_access_token`, { headers: { Authorization: `Bearer ${token}` } });
  if (response.ok) {
    const data = await response.json();
    if (data?.token) {
      rttAccess = { token: data.token, validUntil: data.validUntil || new Date(Date.now() + 10 * 60 * 1000).toISOString() };
      return rttAccess.token;
    }
  }
  rttAccess = false;
  return token;
}

const minutesBetween = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);

// One side of a call (arrival or departure) as the client renders it.
function rttCall(service, side, otherEnd) {
  const t = service.temporalData?.[side];
  if (!t?.scheduleAdvertised) return null;
  const expected = t.realtimeActual || t.realtimeForecast || t.realtimeEstimate || null;
  const late = typeof t.realtimeAdvertisedLateness === "number" ? t.realtimeAdvertisedLateness : minutesBetween(t.scheduleAdvertised, expected);
  const place = (service[otherEnd] || []).map((p) => p.location?.description).filter(Boolean).join(" & ");
  const meta = service.locationMetadata?.platform || {};
  return {
    scheduled: t.scheduleAdvertised,
    expected,
    done: Boolean(t.realtimeActual), // departed / arrived
    lateMins: late,
    cancelled: Boolean(t.isCancelled) || service.temporalData?.displayAs === "CANCELLED",
    place: place || "?",
    platform: meta.actual || meta.planned || null,
    trainId: service.scheduleMetadata?.trainReportingIdentity || service.scheduleMetadata?.identity || null
  };
}

async function handleEurostarApi(reqUrl, res) {
  const token = (process.env.RTT_TOKEN || "").trim();
  if (!token) {
    sendJson(res, 503, { error: "No Realtime Trains token: add RTT_TOKEN to .env and restart the server", departures: [], arrivals: [] });
    return;
  }
  const code = (reqUrl.searchParams.get("code") || "STP").toUpperCase();
  const operator = (reqUrl.searchParams.get("operator") || "ES").toUpperCase();
  if (!/^[A-Z0-9]{3,7}$/.test(code) || !/^[A-Z0-9]{2}$/.test(operator)) {
    sendJson(res, 400, { error: "code must be a station code and operator a 2-letter operator code", departures: [], arrivals: [] });
    return;
  }
  const key = `${code}|${operator}`;
  const cached = rttCache.get(key);
  if (cached && cached.expires > Date.now()) {
    sendJson(res, 200, cached.payload);
    return;
  }
  try {
    const access = await rttAccessToken(token);
    // Start a little in the past so a late train that hasn't gone yet stays on the board.
    const from = new Date(Date.now() - 30 * 60 * 1000).toISOString().replace(/\.\d+Z$/, "Z");
    const url = `${RTT_BASE}/gb-nr/location?code=${code}&timeFrom=${encodeURIComponent(from)}&timeWindow=${RTT_WINDOW_MIN}`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${access}`, accept: "application/json" } });
    if (response.status === 401 || response.status === 403) rttAccess = null; // try a fresh token next time
    if (!response.ok && response.status !== 204) throw new Error(`Realtime Trains status ${response.status}`);
    const data = response.status === 204 ? {} : await response.json();
    const ours = (data.services || []).filter((svc) => (svc.scheduleMetadata?.operator?.code || "").toUpperCase() === operator);
    const byTime = (a, b) => Date.parse(a.scheduled) - Date.parse(b.scheduled);
    const payload = {
      station: data.query?.location?.description || code,
      updatedAt: new Date().toISOString(),
      departures: ours.map((svc) => rttCall(svc, "departure", "destination")).filter(Boolean).sort(byTime),
      arrivals: ours.map((svc) => rttCall(svc, "arrival", "origin")).filter(Boolean).sort(byTime)
    };
    rttCache.set(key, { payload, expires: Date.now() + RTT_TTL_MS });
    sendJson(res, 200, payload);
  } catch (err) {
    if (cached) sendJson(res, 200, { ...cached.payload, stale: true });
    else sendJson(res, 502, { error: err.message, departures: [], arrivals: [] });
  }
}

// Music news from Louder (which publishes Metal Hammer, Classic Rock and Prog; Metal Hammer has no
// separate live feed and Louder's items don't say which magazine they're from) and Kerrang! (no keys).
// Kerrang!'s own site blocks automated requests, so its stories come from Google News' public feed
// for kerrang.com.
const MUSIC_FEEDS = [
  { source: "Louder", url: "https://www.loudersound.com/feeds/all" },
  { source: "Kerrang!", url: "https://news.google.com/rss/search?q=site:kerrang.com&hl=en-GB&gl=GB&ceid=GB:en", stripSuffix: / - Kerrang!$/ }
];
// Each source contributes its newest stories before they're merged by time, so a busy feed
// (Louder posts far more often) doesn't push the other off the board.
const MUSIC_NEWS_PER_SOURCE = 6;
const MUSIC_NEWS_TTL_MS = 15 * 60 * 1000;
let musicNewsCache = null;

// Louder's images are 1920px wide: ask its CDN for a 480px copy, which is plenty for a thumbnail.
const musicImage = (block) => rssImage(block)?.replace(/-1920-80\.(jpg|png|webp)$/i, "-480-80.$1") || null;

async function readMusicFeed(feed) {
  const response = await fetch(feed.url, { headers: { "User-Agent": "Mozilla/5.0 (desktop-screen wallboard)" } });
  if (!response.ok) throw new Error(`${feed.source} feed status ${response.status}`);
  const xml = await response.text();
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => {
    const get = (tag) => decodeXmlEntities(m[1].match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"))?.[1] || "");
    const title = get("title");
    return {
      source: feed.source,
      title: feed.stripSuffix ? title.replace(feed.stripSuffix, "") : title,
      link: get("link"),
      publishedAt: get("pubDate"),
      image: musicImage(m[1])
    };
  });
}

async function handleMusicNewsApi(res) {
  if (musicNewsCache && musicNewsCache.expires > Date.now()) {
    sendJson(res, 200, musicNewsCache.payload);
    return;
  }
  const results = await Promise.allSettled(MUSIC_FEEDS.map(readMusicFeed));
  const failed = MUSIC_FEEDS.filter((_, i) => results[i].status === "rejected").map((f) => f.source);
  const byTime = (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  const seen = new Set();
  const items = results
    .flatMap((r) =>
      r.status === "fulfilled"
        ? r.value
            .filter((i) => i.title && !Number.isNaN(Date.parse(i.publishedAt)))
            .sort(byTime)
            .slice(0, MUSIC_NEWS_PER_SOURCE)
        : []
    )
    .filter((i) => {
      const key = i.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(byTime);

  if (!items.length) {
    if (musicNewsCache) sendJson(res, 200, { ...musicNewsCache.payload, stale: true });
    else sendJson(res, 502, { error: `No music news (${failed.join(", ") || "feeds empty"})`, items: [] });
    return;
  }
  const payload = { updatedAt: new Date().toISOString(), failed, items };
  musicNewsCache = { payload, expires: Date.now() + MUSIC_NEWS_TTL_MS };
  sendJson(res, 200, payload);
}

// ---- Tidal: the signed-in user's New Release Mix, grouped into albums ----
// One-time sign-in: register http://localhost:8686 (the board page, no trailing slash) as the redirect URI on the app at
// developer.tidal.com, put TIDAL_CLIENT_ID and TIDAL_CLIENT_SECRET in .env, then open /tidal/login.
// The refresh token is kept in .cache/tidal-token.json (gitignored), never sent to the browser.
const TIDAL_API = "https://openapi.tidal.com/v2";
const TIDAL_TOKEN_URL = "https://auth.tidal.com/v1/oauth2/token";
const TIDAL_TOKEN_FILE = path.join(__dirname, ".cache", "tidal-token.json");
const TIDAL_SCOPES = "recommendations.read";
const TIDAL_COUNTRY = "GB";
const NEW_RELEASES_TTL_MS = 60 * 60 * 1000;
const tidalLogins = new Map(); // state -> { verifier, redirectUri }
let tidalUserToken = null; // { accessToken, expires }
let tidalAppToken = null;
let newReleasesCache = null;
let tidalSignInError = null; // shown on the New Releases tab after a failed sign-in

const tidalConfigured = () => Boolean(process.env.TIDAL_CLIENT_ID && process.env.TIDAL_CLIENT_SECRET);

function readTidalRefreshToken() {
  try {
    return JSON.parse(fs.readFileSync(TIDAL_TOKEN_FILE, "utf8")).refreshToken || null;
  } catch {
    return null;
  }
}

function saveTidalRefreshToken(refreshToken) {
  fs.mkdirSync(path.dirname(TIDAL_TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TIDAL_TOKEN_FILE, JSON.stringify({ refreshToken, savedAt: new Date().toISOString() }), { mode: 0o600 });
}

async function tidalTokenRequest(params, withSecret = false) {
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (withSecret) {
    headers.Authorization =
      "Basic " + Buffer.from(`${process.env.TIDAL_CLIENT_ID}:${process.env.TIDAL_CLIENT_SECRET}`).toString("base64");
  }
  const response = await fetch(TIDAL_TOKEN_URL, { method: "POST", headers, body: new URLSearchParams(params) });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Tidal sign-in failed (${json.error_description || json.error || response.status})`);
  return json;
}

// App-only token (client credentials) for reading tracks, albums and artwork.
async function tidalAppAccessToken() {
  if (tidalAppToken && tidalAppToken.expires > Date.now()) return tidalAppToken.accessToken;
  const json = await tidalTokenRequest({ grant_type: "client_credentials" }, true);
  tidalAppToken = { accessToken: json.access_token, expires: Date.now() + (json.expires_in - 60) * 1000 };
  return tidalAppToken.accessToken;
}

// User token (from the saved refresh token) for reading the user's own mix.
async function tidalUserAccessToken() {
  if (tidalUserToken && tidalUserToken.expires > Date.now()) return tidalUserToken.accessToken;
  const refreshToken = readTidalRefreshToken();
  if (!refreshToken) return null;
  const json = await tidalTokenRequest({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: process.env.TIDAL_CLIENT_ID,
    client_secret: process.env.TIDAL_CLIENT_SECRET,
    scope: TIDAL_SCOPES
  });
  if (json.refresh_token && json.refresh_token !== refreshToken) saveTidalRefreshToken(json.refresh_token);
  tidalUserToken = { accessToken: json.access_token, expires: Date.now() + (json.expires_in - 60) * 1000 };
  return tidalUserToken.accessToken;
}

async function tidalGet(pathAndQuery, token) {
  const response = await fetch(pathAndQuery.startsWith("http") ? pathAndQuery : TIDAL_API + pathAndQuery, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.api+json" }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = body.errors?.[0]?.detail || body.errors?.[0]?.code || response.status;
    const err = new Error(`Tidal ${pathAndQuery.split("?")[0]}: ${detail}`);
    err.status = response.status;
    throw err;
  }
  return response.json();
}

// Follows "links.next" for up to maxPages and returns every resource identifier.
async function tidalCollectIds(firstPath, token, maxPages = 5) {
  const ids = [];
  let next = firstPath;
  for (let page = 0; next && page < maxPages; page++) {
    const json = await tidalGet(next, token);
    ids.push(...(json.data || []));
    next = json.links?.next ? (json.links.next.startsWith("http") ? json.links.next : TIDAL_API + json.links.next) : null;
  }
  return ids;
}

const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

// Fetches resources 20 at a time (the API's filter[id] limit), with the given relationships included.
async function tidalBatch(type, ids, include, token) {
  const pages = await Promise.all(
    chunk(ids, 20).map((group) => {
      const params = new URLSearchParams({ countryCode: TIDAL_COUNTRY, include });
      group.forEach((id) => params.append("filter[id]", id));
      return tidalGet(`/${type}?${params}`, token);
    })
  );
  return {
    data: pages.flatMap((p) => p.data || []),
    included: pages.flatMap((p) => p.included || [])
  };
}

function pickArtwork(artwork, target = 320) {
  const files = artwork?.attributes?.files || [];
  const sized = files.filter((f) => f.meta?.width).sort((a, b) => a.meta.width - b.meta.width);
  return (sized.find((f) => f.meta.width >= target) || sized.at(-1) || files[0])?.href || null;
}

async function handleNewReleasesApi(res) {
  if (!tidalConfigured()) {
    sendJson(res, 200, { state: "setup", albums: [] });
    return;
  }
  if (newReleasesCache && newReleasesCache.expires > Date.now()) {
    sendJson(res, 200, newReleasesCache.payload);
    return;
  }
  try {
    const userToken = await tidalUserAccessToken();
    if (!userToken) {
      sendJson(res, 200, { state: "signin", error: tidalSignInError, albums: [] });
      return;
    }
    // Mix -> its playlist -> the tracks on it.
    const playlists = await tidalCollectIds(
      `/userNewReleaseMixes/me/relationships/items?countryCode=${TIDAL_COUNTRY}`,
      userToken,
      1
    );
    const playlistId = playlists.find((p) => p.type === "playlists")?.id;
    if (!playlistId) throw new Error("Tidal returned no New Release Mix yet");
    const items = await tidalCollectIds(
      `/playlists/${encodeURIComponent(playlistId)}/relationships/items?countryCode=${TIDAL_COUNTRY}`,
      userToken
    );
    const trackIds = [...new Set(items.filter((i) => i.type === "tracks").map((i) => i.id))];

    // Tracks -> albums (keeping mix order), then albums with artists and cover art.
    const appToken = await tidalAppAccessToken();
    const tracks = await tidalBatch("tracks", trackIds, "albums", appToken);
    const trackAlbum = new Map(tracks.data.map((t) => [t.id, t.relationships?.albums?.data?.[0]?.id]));
    const albumIds = [...new Set(trackIds.map((id) => trackAlbum.get(id)).filter(Boolean))];
    const albums = await tidalBatch("albums", albumIds, "artists,coverArt", appToken);
    const included = new Map(albums.included.map((r) => [`${r.type}:${r.id}`, r]));
    const byId = new Map(albums.data.map((a) => [a.id, a]));

    const list = albumIds
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((a) => ({
        id: a.id,
        title: a.attributes?.title || "",
        type: a.attributes?.albumType || "",
        releaseDate: a.attributes?.releaseDate || null,
        artist: (a.relationships?.artists?.data || [])
          .map((ref) => included.get(`artists:${ref.id}`)?.attributes?.name)
          .filter(Boolean)
          .join(", "),
        cover: pickArtwork(included.get(`artworks:${a.relationships?.coverArt?.data?.[0]?.id}`)),
        link: `tidal://album/${a.id}`,
        webLink: `https://tidal.com/album/${a.id}`
      }))
      .sort((a, b) => (b.releaseDate || "").localeCompare(a.releaseDate || ""));

    const payload = { state: "ok", updatedAt: new Date().toISOString(), albums: list };
    newReleasesCache = { payload, expires: Date.now() + NEW_RELEASES_TTL_MS };
    sendJson(res, 200, payload);
  } catch (err) {
    if (newReleasesCache) sendJson(res, 200, { ...newReleasesCache.payload, stale: true });
    else sendJson(res, 502, { error: err.message, albums: [] });
  }
}

// --- Sonos: play a Tidal album on a room, via the speakers' local UPnP/SOAP API (port 1400, same network only) ---
// Unofficial but long-standing (SoCo / Home Assistant use it). The board only calls this when E7 (home) is selected.
const SONOS_ROOM = process.env.SONOS_ROOM || "Office";
const SONOS_STATE_FILE = path.join(__dirname, ".cache", "sonos.json");
const SONOS_HOST_TTL_MS = 10 * 60 * 1000;
const TIDAL_SONOS_SID = 174; // Tidal's service id on Sonos
const TIDAL_SONOS_DESC = "SA_RINCON44551_X_#Svc44551-0-Token"; // 44551 = 174 * 256 + 7
let sonosCoordinator = null; // { host, uuid, expires }

const xmlEscape = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// One SSDP search; resolves with the IP of the first Sonos speaker that answers.
function discoverSonosHost(timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket("udp4");
    const done = (err, host) => {
      clearTimeout(timer);
      socket.close();
      err ? reject(err) : resolve(host);
    };
    const timer = setTimeout(() => done(new Error("no Sonos speakers found on this network")), timeoutMs);
    socket.on("message", (msg) => {
      const location = /^location:\s*(\S+)/im.exec(msg.toString())?.[1];
      if (location && /sonos/i.test(msg.toString())) done(null, new URL(location).hostname);
    });
    socket.on("error", (err) => done(err));
    const search = Buffer.from(
      "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\n" +
        "ST: urn:schemas-upnp-org:device:ZonePlayer:1\r\n\r\n"
    );
    socket.bind(() => socket.send(search, 1900, "239.255.255.250"));
  });
}

async function sonosSoap(host, controlPath, service, action, args = {}) {
  const body = Object.entries(args).map(([k, v]) => `<${k}>${xmlEscape(v)}</${k}>`).join("");
  const res = await fetch(`http://${host}:1400${controlPath}`, {
    method: "POST",
    headers: { "Content-Type": 'text/xml; charset="utf-8"', SOAPACTION: `"urn:schemas-upnp-org:service:${service}:1#${action}"` },
    body:
      '<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ' +
      's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>' +
      `<u:${action} xmlns:u="urn:schemas-upnp-org:service:${service}:1">${body}</u:${action}></s:Body></s:Envelope>`,
    signal: AbortSignal.timeout(5000)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Sonos ${action} failed (${/<errorCode>(\d+)/.exec(text)?.[1] || res.status})`);
  return decodeXmlEntities(text);
}

const avTransport = (host, action, args) =>
  sonosSoap(host, "/MediaRenderer/AVTransport/Control", "AVTransport", action, { InstanceID: 0, ...args });

// Finds the group coordinator for SONOS_ROOM (commands must go to the coordinator if the room is grouped).
async function sonosRoomCoordinator() {
  if (sonosCoordinator && sonosCoordinator.expires > Date.now()) return sonosCoordinator;
  const anyHost = process.env.SONOS_HOST || (await discoverSonosHost());
  const state = await sonosSoap(anyHost, "/ZoneGroupTopology/Control", "ZoneGroupTopology", "GetZoneGroupState");
  for (const group of state.match(/<ZoneGroup [\s\S]*?<\/ZoneGroup>/g) || []) {
    const room = new RegExp(`<ZoneGroupMember[^>]*ZoneName="${SONOS_ROOM.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "i");
    if (!room.test(group)) continue;
    const uuid = /Coordinator="([^"]+)"/.exec(group)[1];
    const member = new RegExp(`<ZoneGroupMember[^>]*UUID="${uuid}"[^>]*Location="http://([^:/"]+)`).exec(group);
    sonosCoordinator = { host: member[1], uuid, expires: Date.now() + SONOS_HOST_TTL_MS };
    return sonosCoordinator;
  }
  throw new Error(`no Sonos room called "${SONOS_ROOM}"`);
}

// Tidal's account number on this Sonos system ("sn"), read once from anything Tidal in the favourites or queue.
async function tidalSonosAccount(host) {
  if (process.env.SONOS_TIDAL_SN) return process.env.SONOS_TIDAL_SN;
  try {
    const saved = JSON.parse(fs.readFileSync(SONOS_STATE_FILE, "utf8"));
    if (saved.tidalSn) return saved.tidalSn;
  } catch {}
  for (const objectId of ["FV:2", "Q:0"]) {
    const listing = await sonosSoap(host, "/MediaServer/ContentDirectory/Control", "ContentDirectory", "Browse", {
      ObjectID: objectId, BrowseFlag: "BrowseDirectChildren", Filter: "*", StartingIndex: 0, RequestedCount: 100, SortCriteria: ""
    });
    const sn = new RegExp(`sid=${TIDAL_SONOS_SID}&(?:amp;)?flags=\\d+&(?:amp;)?sn=(\\d+)`).exec(listing)?.[1];
    if (sn) {
      fs.mkdirSync(path.dirname(SONOS_STATE_FILE), { recursive: true });
      fs.writeFileSync(SONOS_STATE_FILE, JSON.stringify({ tidalSn: sn }));
      return sn;
    }
  }
  throw new Error("couldn't find Tidal on Sonos: play anything from Tidal in the Sonos app once, then try again");
}

async function handleSonosPlayAlbum(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "use POST" });
  const reqUrl = new URL(req.url, "http://localhost");
  const albumId = reqUrl.searchParams.get("id") || "";
  if (!/^\d+$/.test(albumId)) return sendJson(res, 400, { error: "album id must be numeric" });
  try {
    const { host, uuid } = await sonosRoomCoordinator();
    const sn = await tidalSonosAccount(host);
    const itemId = `1004206calbum%2f${albumId}`;
    const metadata =
      '<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" ' +
      'xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">' +
      `<item id="${itemId}" parentID="" restricted="true"><dc:title></dc:title>` +
      "<upnp:class>object.container.album.musicAlbum</upnp:class>" +
      `<desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">${TIDAL_SONOS_DESC}</desc></item></DIDL-Lite>`;

    await avTransport(host, "RemoveAllTracksFromQueue");
    await avTransport(host, "AddURIToQueue", {
      EnqueuedURI: `x-rincon-cpcontainer:${itemId}?sid=${TIDAL_SONOS_SID}&flags=8300&sn=${sn}`,
      EnqueuedURIMetaData: metadata,
      DesiredFirstTrackNumberEnqueued: 0,
      EnqueueAsNext: 0
    });
    await avTransport(host, "SetAVTransportURI", { CurrentURI: `x-rincon-queue:${uuid}#0`, CurrentURIMetaData: "" });
    await avTransport(host, "Play", { Speed: 1 });
    sendJson(res, 200, { ok: true, room: SONOS_ROOM });
  } catch (err) {
    sonosCoordinator = null; // rediscover next time (speaker may have changed IP)
    sendJson(res, 502, { error: err.message, room: SONOS_ROOM });
  }
}

// Tidal sends the browser back to the board page itself; must match the app's redirect URI exactly.
function tidalRedirectUri() {
  return process.env.TIDAL_REDIRECT_URI || `http://localhost:${PORT}`;
}

function sendHtml(res, statusCode, message) {
  res.writeHead(statusCode, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!DOCTYPE html><meta charset="utf-8"><title>Tidal</title>
<body style="font:16px system-ui;background:#0f172a;color:#e2e8f0;padding:40px">${message}</body>`);
}

// Step 1 of sign-in: send the browser to Tidal with a PKCE challenge.
function handleTidalLogin(req, res) {
  if (!tidalConfigured()) {
    sendHtml(res, 400, "Add TIDAL_CLIENT_ID and TIDAL_CLIENT_SECRET to .env and restart the server first.");
    return;
  }
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(16).toString("hex");
  const redirectUri = tidalRedirectUri();
  tidalLogins.set(state, { verifier, redirectUri, expires: Date.now() + 10 * 60 * 1000 });
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.TIDAL_CLIENT_ID,
    redirect_uri: redirectUri,
    scope: TIDAL_SCOPES,
    code_challenge_method: "S256",
    code_challenge: challenge,
    state
  });
  res.writeHead(302, { Location: `https://login.tidal.com/authorize?${params}` });
  res.end();
}

// Step 2: Tidal sends the browser back with a code; swap it for tokens, keep the refresh token,
// then go straight back to the board (any error is shown on the New Releases tab).
async function handleTidalCallback(reqUrl, res) {
  const backToBoard = () => {
    res.writeHead(302, { Location: "/#releases" });
    res.end();
  };
  const state = reqUrl.searchParams.get("state");
  const login = tidalLogins.get(state);
  tidalLogins.delete(state);
  try {
    const refused = reqUrl.searchParams.get("error");
    if (refused) throw new Error(`Tidal refused the sign-in (${reqUrl.searchParams.get("error_description") || refused})`);
    if (!login || login.expires < Date.now()) throw new Error("the sign-in took too long or the server restarted");
    const json = await tidalTokenRequest({
      grant_type: "authorization_code",
      code: reqUrl.searchParams.get("code") || "",
      redirect_uri: login.redirectUri,
      client_id: process.env.TIDAL_CLIENT_ID,
      client_secret: process.env.TIDAL_CLIENT_SECRET,
      code_verifier: login.verifier,
      scope: TIDAL_SCOPES
    });
    if (!json.refresh_token) throw new Error("Tidal returned no refresh token");
    saveTidalRefreshToken(json.refresh_token);
    tidalUserToken = { accessToken: json.access_token, expires: Date.now() + (json.expires_in - 60) * 1000 };
    tidalSignInError = null;
    newReleasesCache = null;
  } catch (err) {
    console.warn(`Tidal sign-in failed: ${err.message}`);
    tidalSignInError = err.message;
  }
  backToBoard();
}

function serveStaticFile(pathname, res) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.normalize(path.join(__dirname, cleanPath));

  if (!resolved.startsWith(__dirname)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

async function handleRequest(req, res) {
  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (reqUrl.pathname === "/api/news") {
    await handleNewsApi(res);
    return;
  }
  if (reqUrl.pathname === "/api/flights") {
    await handleFlightsApi(reqUrl, res);
    return;
  }
  if (reqUrl.pathname === "/api/premier-league") {
    await handleLeagueApi(res);
    return;
  }
  if (reqUrl.pathname === "/api/fixtures") {
    await handleFixturesApi(res);
    return;
  }
  if (reqUrl.pathname === "/api/national-rail") {
    await handleNationalRailApi(reqUrl, res);
    return;
  }
  if (reqUrl.pathname === "/api/bus-departures") {
    await handleBustimesApi(reqUrl, res);
    return;
  }
  if (reqUrl.pathname === "/api/eurostar") {
    await handleEurostarApi(reqUrl, res);
    return;
  }
  if (reqUrl.pathname === "/api/new-releases") {
    await handleNewReleasesApi(res);
    return;
  }

  if (reqUrl.pathname === "/api/sonos/play-album") {
    await handleSonosPlayAlbum(req, res);
    return;
  }

  if (reqUrl.pathname === "/tidal/login") {
    handleTidalLogin(req, res);
    return;
  }

  const isTidalReturn =
    reqUrl.searchParams.has("state") &&
    (reqUrl.searchParams.has("code") || reqUrl.searchParams.has("error")) &&
    reqUrl.pathname === new URL(tidalRedirectUri()).pathname;
  if (isTidalReturn) {
    await handleTidalCallback(reqUrl, res);
    return;
  }

  if (reqUrl.pathname === "/api/music-news") {
    await handleMusicNewsApi(res);
    return;
  }
  if (reqUrl.pathname === "/api/routes") {
    await handleRoutesApi(reqUrl, res);
    return;
  }

  serveStaticFile(reqUrl.pathname, res);
}

http.createServer(handleRequest).listen(PORT, () => {
  console.log(`Wallboard running at http://localhost:${PORT}`);
});
