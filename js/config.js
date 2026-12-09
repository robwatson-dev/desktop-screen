export const LINE_STYLES = {
  bakerloo: { name: "Bakerloo", bg: "#b36305", fg: "#ffffff" },
  central: { name: "Central", bg: "#dc241f", fg: "#ffffff" },
  jubilee: { name: "Jubilee", bg: "#a1a5a7", fg: "#0b0f17" },
  northern: { name: "Northern", bg: "#000000", fg: "#ffffff", border: "#64748b" },
  district: { name: "District", bg: "#007d32", fg: "#ffffff" },
  "hammersmith-city": { name: "H&C", bg: "#f4a9be", fg: "#0b0f17" },
  elizabeth: { name: "Elizabeth", bg: "#773dbd", fg: "#ffffff" },
  victoria: { name: "Victoria", bg: "#0098d4", fg: "#ffffff" },
  suffragette: { name: "Suffragette", bg: "#5bbd72", fg: "#0b0f17" },
  mildmay: { name: "Mildmay", bg: "#437ec1", fg: "#ffffff" },
  dlr: { name: "DLR", bg: "#00afad", fg: "#0b0f17" }
};

const DEFAULT_CONFIG = {
  tflAppKey: "",
  refreshIntervalMs: 60_000,
  busStops: [
    {
      id: "490007497W",
      label: "Green St — Dir 1 (W / Stratford & West)",
      routes: ["25", "425", "68", "325", "58"]
    },
    {
      id: "490007497E",
      label: "Green St — Dir 2 (E / Ilford & North)",
      routes: ["25", "425", "68", "325"]
    },
    {
      id: "490007497S",
      label: "St Dunstan's Rd — Southbound (East Ham / Pontoon Dock)",
      routes: ["58", "330"]
    }
  ],
  // tab: "home" splits each station Westbound | Eastbound; "work" splits every line by direction.
  // limit: trains shown per direction (default 4).
  // terminatingBound: direction trains that terminate here leave in (Jubilee/Mildmay at Stratford).
  stations: [
    { name: "Forest Gate", tab: "home", naptanIds: ["910GFRSTGT"], modes: ["elizabeth"] },
    {
      name: "Stratford",
      tab: "home",
      naptanIds: ["940GZZLUSTD", "910GSTFD", "940GZZDLSTD"],
      modes: ["central", "jubilee", "elizabeth", "mildmay", "dlr"],
      terminatingBound: "Westbound",
      limit: 8
    },
    { name: "Woodgrange Park", tab: "home", naptanIds: ["910GWDGRNPK"], modes: ["suffragette"] },
    { name: "Upton Park", tab: "home", naptanIds: ["940GZZLUUPK"], modes: ["district", "hammersmith-city"] },
    { name: "Tottenham Court Rd", tab: "work", naptanIds: ["940GZZLUTCR", "910GTOTCTRD"], modes: ["central", "northern", "elizabeth"] },
    { name: "Oxford Circus", tab: "work", naptanIds: ["940GZZLUOXC"], modes: ["bakerloo", "central", "victoria"] }
  ],
  clocks: [
    { label: "London", tz: "Europe/London" },
    { label: "Chicago", tz: "America/Chicago" },
    { label: "Vancouver", tz: "America/Vancouver" },
    { label: "Wellington", tz: "Pacific/Auckland" },
    { label: "Tokyo", tz: "Asia/Tokyo" }
  ],
  weatherLocations: [
    { name: "Forest Gate, London, UK", lat: 51.5494, lon: 0.0242 },
    { name: "Soho, London, UK", lat: 51.5132, lon: -0.1312 },
    { name: "Cranbrook, Kent, UK", lat: 51.0967, lon: 0.5356 },
    { name: "Rotterdam, The Netherlands", lat: 51.9225, lon: 4.4792 },
    { name: "St Louis, MO, USA", lat: 38.627, lon: -90.1994 }
  ],
  flightBox: {
    // Covers Heathrow (LHR, ~51.47,-0.45) in the west to London City (LCY, ~51.50,0.05) in the east
    lamin: 51.42,
    lamax: 51.65,
    lomin: -0.55,
    lomax: 0.20
  },
  newsFeeds: [
    {
      source: "Guardian News",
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
      url: "https://feeds.bbci.co.uk/news/rss.xml",
      fallbackUrl: "https://www.bbc.co.uk/news"
    },
    {
      source: "BBC Sport",
      url: "https://feeds.bbci.co.uk/sport/rss.xml",
      fallbackUrl: "https://www.bbc.co.uk/sport"
    }
  ]
};

function normalizeBusStops(rawStops) {
  const sourceStops = Array.isArray(rawStops) && rawStops.length ? rawStops : DEFAULT_CONFIG.busStops;
  return sourceStops
    .filter((stop) => stop && typeof stop.id === "string" && stop.id.trim().length > 0)
    .map((stop) => {
      const rawRoutes =
        stop.routes instanceof Set
          ? Array.from(stop.routes)
          : Array.isArray(stop.routes)
            ? stop.routes
            : [];
      return {
        id: stop.id.trim(),
        label: stop.label || stop.id.trim(),
        routes: new Set(rawRoutes.map((r) => String(r).trim()))
      };
    });
}

function normalizeConfig(overrides = {}) {
  const merged = {
    ...DEFAULT_CONFIG,
    ...overrides,
    flightBox: {
      ...DEFAULT_CONFIG.flightBox,
      ...(overrides.flightBox || {})
    }
  };

  const refreshIntervalMs =
    typeof merged.refreshIntervalMs === "number" && merged.refreshIntervalMs >= 5_000
      ? merged.refreshIntervalMs
      : 60_000;

  return {
    tflAppKey: typeof merged.tflAppKey === "string" ? merged.tflAppKey.trim() : "",
    refreshIntervalMs,
    busStops: normalizeBusStops(merged.busStops),
    stations:
      Array.isArray(merged.stations) && merged.stations.length
        ? merged.stations
        : DEFAULT_CONFIG.stations,
    clocks:
      Array.isArray(merged.clocks) && merged.clocks.length
        ? merged.clocks
        : DEFAULT_CONFIG.clocks,
    weatherLocations:
      Array.isArray(merged.weatherLocations) && merged.weatherLocations.length
        ? merged.weatherLocations
        : DEFAULT_CONFIG.weatherLocations,
    flightBox: merged.flightBox,
    newsFeeds:
      Array.isArray(merged.newsFeeds) && merged.newsFeeds.length
        ? merged.newsFeeds
        : DEFAULT_CONFIG.newsFeeds
  };
}

const runtimeOverrides =
  typeof window !== "undefined" && window.WALLBOARD_CONFIG && typeof window.WALLBOARD_CONFIG === "object"
    ? window.WALLBOARD_CONFIG
    : {};

export const CONFIG = normalizeConfig(runtimeOverrides);

export function tflAuthQuery() {
  return CONFIG.tflAppKey ? `?app_key=${encodeURIComponent(CONFIG.tflAppKey)}` : "";
}