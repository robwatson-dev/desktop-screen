import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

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
    liveIsBreaking: true,
    url: "https://www.theguardian.com/uk-news/rss",
    fallbackUrl: "https://www.theguardian.com/uk-news"
  },
  {
    source: "Guardian Sport",
    url: "https://www.theguardian.com/sport/rss",
    fallbackUrl: "https://www.theguardian.com/sport"
  },
  {
    source: "BBC News",
    liveIsBreaking: true,
    url: "https://feeds.bbci.co.uk/news/rss.xml",
    fallbackUrl: "https://www.bbc.co.uk/news"
  },
  {
    source: "BBC Sport",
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

// RSS has no breaking flag. Treat a story as breaking if it was published in the last hour,
// says "breaking", or (news feeds only, not sport) links to live coverage,
// e.g. bbc.co.uk/news/live/... or a Guardian live blog.
const BREAKING_WINDOW_MS = 60 * 60 * 1000;

function isBreaking({ title, description, link, publishedAt }, liveIsBreaking) {
  const published = Date.parse(publishedAt || "");
  if (!Number.isNaN(published) && Date.now() - published <= BREAKING_WINDOW_MS) return true;
  if (/\bbreaking\b/i.test(`${title} ${description}`)) return true;
  return Boolean(liveIsBreaking) && /\/live\//i.test(link);
}

function parseRssItems(xml, feed, limit = 2) {
  const { source, fallbackUrl, liveIsBreaking } = feed;
  const itemMatches = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0, limit);
  return itemMatches.map((m) => {
    const block = m[1];
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i);
    const dateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);
    const item = {
      source,
      title: decodeXmlEntities(titleMatch?.[1] || "Headline"),
      link: decodeXmlEntities(linkMatch?.[1] || fallbackUrl),
      publishedAt: dateMatch?.[1]?.trim() || null
    };
    const description = decodeXmlEntities(descMatch?.[1] || "");
    return { ...item, breaking: isBreaking({ ...item, description }, liveIsBreaking) };
  });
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
          headers: { "User-Agent": "Mozilla/5.0 Wallboard/1.0" }
        });
        if (!response.ok) return [];
        const xml = await response.text();
        return parseRssItems(xml, feed, 2);
      } catch {
        return [];
      }
    })
  );
  // Breaking stories go to the front of the ticker.
  const items = results.flat();
  sendJson(res, 200, { items: [...items.filter((i) => i.breaking), ...items.filter((i) => !i.breaking)] });
}

async function handleFlightsApi(reqUrl, res) {
  const lamin = reqUrl.searchParams.get("lamin") ?? "51.45";
  const lamax = reqUrl.searchParams.get("lamax") ?? "51.65";
  const lomin = reqUrl.searchParams.get("lomin") ?? "-0.15";
  const lomax = reqUrl.searchParams.get("lomax") ?? "0.20";

  const upstream = `https://opensky-network.org/api/states/all?lamin=${encodeURIComponent(lamin)}&lamax=${encodeURIComponent(lamax)}&lomin=${encodeURIComponent(lomin)}&lomax=${encodeURIComponent(lomax)}`;
  try {
    const response = await fetch(upstream);
    if (!response.ok) {
      sendJson(res, response.status, { error: `Upstream status ${response.status}`, states: [] });
      return;
    }
    const data = await response.json();
    sendJson(res, 200, { states: data.states || [] });
  } catch (err) {
    sendJson(res, 502, { error: err.message, states: [] });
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
    ? { origin: fr.origin?.iata_code || null, destination: fr.destination?.iata_code || null }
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

// Premier League table from ESPN's public (unofficial, keyless) standings feed, cached for 10 minutes.
const LEAGUE_URL = "https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings";
const LEAGUE_TTL_MS = 10 * 60 * 1000;
let leagueCache = null;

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

async function handleLeagueApi(res) {
  if (leagueCache && leagueCache.expires > Date.now()) {
    sendJson(res, 200, leagueCache.payload);
    return;
  }
  try {
    const response = await fetch(LEAGUE_URL, { headers: { "User-Agent": "Mozilla/5.0 Wallboard/1.0" } });
    if (!response.ok) throw new Error(`Upstream status ${response.status}`);
    const table = parseStandings(await response.json());
    if (!table.length) throw new Error("No standings returned");
    const payload = { table, updatedAt: new Date().toISOString() };
    leagueCache = { payload, expires: Date.now() + LEAGUE_TTL_MS };
    sendJson(res, 200, payload);
  } catch (err) {
    // Serve the last good table rather than nothing.
    if (leagueCache) sendJson(res, 200, { ...leagueCache.payload, stale: true });
    else sendJson(res, 502, { error: err.message, table: [] });
  }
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

const server = http.createServer(async (req, res) => {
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
  if (reqUrl.pathname === "/api/routes") {
    await handleRoutesApi(reqUrl, res);
    return;
  }

  serveStaticFile(reqUrl.pathname, res);
});

server.listen(PORT, () => {
  console.log(`Wallboard running at http://localhost:${PORT}`);
});