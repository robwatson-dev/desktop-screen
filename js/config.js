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
  // area: which E7 / W1 / TN17 tab the stop shows under ("home" = E7, "work" = W1, "tn17").
  // source: "tfl" (default, London) or "bustimes" (bustimes.org, for stops outside London).
  // id is the stop's ATCO code (TfL calls it a NaPTAN id).
  busStops: [
    {
      area: "home",
      source: "bustimes",
      id: "490007497W",
      label: "Green St (Towards Stratford)",
      routes: ["25", "425", "68", "325", "58"]
    },
    {
      area: "home",
      source: "bustimes",
      id: "490007497E",
      label: "Green St (Towards Ilford)",
      routes: ["25", "425", "68", "325"]
    },
    {
      area: "home",
      source: "bustimes",
      id: "490007497S",
      label: "St Dunstan's Rd (Towards Upton Park)",
      routes: ["58", "330"]
    },
    {
      // The Maidstone-bound side of the road, so only buses towards Maidstone stop here.
      area: "tn17",
      source: "bustimes",
      id: "2400A023550A",
      label: "Cranbrook (Towards Maidstone)",
      routes: ["5"]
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
    { name: "Upton Park", tab: "home", naptanIds: ["940GZZLUUPK"], modes: ["district", "hammersmith-city"] },
    { name: "Woodgrange Park", tab: "home", naptanIds: ["910GWDGRNPK"], modes: ["suffragette"], limit: 2 },
    { name: "Tottenham Court Rd", tab: "work", naptanIds: ["940GZZLUTCR", "910GTOTCTRD"], modes: ["central", "northern", "elizabeth"] },
    { name: "Oxford Circus", tab: "work", naptanIds: ["940GZZLUOXC"], modes: ["bakerloo", "central", "victoria"] }
  ],
  // National Rail boards (shown side by side on the TN17 tab). crs is a station's 3-letter code,
  // or a list of codes merged into one board; filterCrs/filterType keep only trains going "to"
  // (or coming "from") that station. Needs RDM_API_KEY in .env on the server.
  // Every London-bound train from Staplehurst calls at London Bridge (LBG), whichever terminus it
  // ends at, so that one filter covers all of London. Coming back, the London (All) board merges
  // Charing Cross and Cannon Street (London Bridge and Waterloo East left out on purpose),
  // showing each train once at the first of those stations it still has to leave from.
  nationalRailStations: [
    { name: "Staplehurst to London (All)", tab: "tn17", crs: "SPU", filterCrs: "LBG", filterType: "to", heading: "Departures", limit: 8 },
    { name: "London (All) to Staplehurst", tab: "tn17", crs: ["CHX", "CST"], filterCrs: "SPU", filterType: "to", heading: "Departures", limit: 8 }
  ],
  // Eurostar tab: trains of this operator calling at this station (Realtime Trains, needs RTT_TOKEN).
  eurostar: { name: "St Pancras International", code: "STP", operator: "ES" },
  // Right-hand sidebar "Time & Weather": each place shows its local time and current weather.
  // tz is an IANA time zone; lat/lon are used for the Open-Meteo forecast.
  places: [
    { label: "London", tz: "Europe/London", lat: 51.5074, lon: -0.1278 },
    { label: "Cranbrook", tz: "Europe/London", lat: 51.0967, lon: 0.5336 },
    { label: "Rotterdam", tz: "Europe/Amsterdam", lat: 51.9244, lon: 4.4777 },
    { label: "Indianapolis", tz: "America/Indiana/Indianapolis", lat: 39.7684, lon: -86.1581 },
    { label: "St. Louis", tz: "America/Chicago", lat: 38.627, lon: -90.1994 },
    { label: "Vancouver", tz: "America/Vancouver", lat: 49.2827, lon: -123.1207 },
    { label: "Christchurch", tz: "Pacific/Auckland", lat: -43.5321, lon: 172.6362 }
  ],
  // Flights Overhead per area tab: the board lists the aircraft nearest `centre` inside `box`.
  // E7 and W1 both show London. One OpenSky call covers every box at once.
  flightAreas: {
    london: {
      label: "London",
      centre: { lat: 51.5074, lon: -0.1278 },
      // Covers Heathrow (LHR, ~51.47,-0.45) in the west to London City (LCY, ~51.50,0.05) in the east
      box: { lamin: 51.42, lamax: 51.65, lomin: -0.55, lomax: 0.2 }
    },
    tn17: {
      label: "TN17",
      centre: { lat: 51.0967, lon: 0.5336 }, // Cranbrook
      box: { lamin: 50.95, lamax: 51.25, lomin: 0.25, lomax: 0.85 }
    }
  }
};

// Bus stops get their defaults filled in, and their routes as a Set for quick lookups.
export const CONFIG = {
  ...DEFAULT_CONFIG,
  busStops: DEFAULT_CONFIG.busStops.map((stop) => ({
    ...stop,
    area: stop.area || "home",
    source: stop.source === "bustimes" ? "bustimes" : "tfl",
    label: stop.label || stop.id,
    routes: new Set(stop.routes.map(String))
  }))
};

export function tflAuthQuery() {
  return CONFIG.tflAppKey ? `?app_key=${encodeURIComponent(CONFIG.tflAppKey)}` : "";
}