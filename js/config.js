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
  dlr: { name: "DLR", bg: "#00afad", fg: "#0b0f17" },
  circle: { name: "Circle", bg: "#ffd300", fg: "#0b0f17" },
  metropolitan: { name: "Metropolitan", bg: "#9b0056", fg: "#ffffff" },
  piccadilly: { name: "Piccadilly", bg: "#0019a8", fg: "#ffffff" },
  "waterloo-city": { name: "W&C", bg: "#93ceba", fg: "#0b0f17" },
  liberty: { name: "Liberty", bg: "#61686b", fg: "#ffffff" },
  lioness: { name: "Lioness", bg: "#faa61a", fg: "#0b0f17" },
  weaver: { name: "Weaver", bg: "#823a62", fg: "#ffffff" },
  windrush: { name: "Windrush", bg: "#ed1b00", fg: "#ffffff" },
  tram: { name: "Tram", bg: "#5fb526", fg: "#0b0f17" },
  "london-cable-car": { name: "Cable Car", bg: "#dc241f", fg: "#ffffff" },
  rb1: { name: "RB1", bg: "#00a0e2", fg: "#ffffff" },
  rb6: { name: "RB6", bg: "#e0457b", fg: "#ffffff" }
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
  // tab: which area the station shows under ("home" = E7, "work" = W1). Each station is a tab there,
  // with every line split into its two directions.
  // limit: trains shown per line per direction (default 3).
  // terminatingBound: direction trains that terminate here leave in (Jubilee/Mildmay at Stratford).
  // clippers: shown on the Transport card's Clippers tab instead of as a Train tab, as one card with
  // every route together, split Eastbound | Westbound, under `label`. TfL's inbound boats head west
  // and outbound east. bounds: the directions shown, for a pier at the end of the line.
  stations: [
    { name: "Forest Gate", tab: "home", naptanIds: ["910GFRSTGT"], modes: ["elizabeth"] },
    {
      name: "Stratford",
      tab: "home",
      naptanIds: ["940GZZLUSTD", "910GSTFD", "940GZZDLSTD"],
      modes: ["central", "jubilee", "elizabeth", "mildmay", "dlr"],
      terminatingBound: "Westbound"
    },
    { name: "Upton Park", tab: "home", naptanIds: ["940GZZLUUPK"], modes: ["district", "hammersmith-city"] },
    { name: "Woodgrange Park", tab: "home", naptanIds: ["910GWDGRNPK"], modes: ["suffragette"], limit: 2 },
    { name: "Tottenham Court Rd", tab: "work", naptanIds: ["940GZZLUTCR", "910GTOTCTRD"], modes: ["central", "northern", "elizabeth"] },
    { name: "Oxford Circus", tab: "work", naptanIds: ["940GZZLUOXC"], modes: ["bakerloo", "central", "victoria"] },
    // Uber Boat by Thames Clippers, live from TfL's river-bus feed. Barking Riverside is the end of
    // RB1, so boats only leave westbound.
    { name: "Clippers", label: "Barking Riverside Pier", tab: "home", naptanIds: ["930GBRVS"], modes: ["rb1"], clippers: true, bounds: ["Westbound"], limit: 5 },
    { name: "Clippers", label: "Embankment Pier", tab: "work", naptanIds: ["930GEMB"], modes: ["rb1", "rb6"], clippers: true, limit: 5 }
  ],
  // National Rail boards. crs is a station's 3-letter code,
  // or a list of codes merged into one board; filterCrs/filterType keep only trains going "to"
  // (or coming "from") that station. Needs RDM_API_KEY in .env on the server.
  // Every London-bound train from Staplehurst calls at London Bridge (LBG), whichever terminus it
  // ends at, so that one filter covers all of London. Coming back, the London (All) board merges
  // Charing Cross and Cannon Street (London Bridge and Waterloo East left out on purpose),
  // showing each train once at the first of those stations it still has to leave from.
  // tab: which area the board shows under ("home" = E7, "work" = W1, "tn17"). E7 and W1 give each
  // station (or group) its own tab; TN17's boards sit side by side.
  nationalRailStations: [
    // excludeOperators: trains to leave out (the Elizabeth line is already on the Tube tab). London
  // Overground is always left out (ALWAYS_EXCLUDED in national-rail.js).
  // group: boards sharing a tab, side by side. callsAt: only trains that call at one of these
    // stations (Stratford's eastbound trains all call at Maryland, Romford, Shenfield, Chelmsford or
    // Colchester; every eastbound HS1 train calls at Ebbsfleet).
    { name: "Stratford (Eastbound)", group: "Stratford", tab: "home", crs: "SRA", excludeOperators: ["Elizabeth Line"], callsAt: ["MYL", "RMF", "SNF", "CHM", "COL"], limit: 8 },
    { name: "Stratford to Liverpool St", group: "Stratford", tab: "home", crs: "SRA", excludeOperators: ["Elizabeth Line"], callsAt: ["LST"], limit: 8 },
    { name: "Stratford International (Eastbound)", group: "Stratford International", tab: "home", crs: "SFA", callsAt: ["EBD"], limit: 8 },
    { name: "Stratford International to St Pancras (Intl)", group: "Stratford International", tab: "home", crs: "SFA", callsAt: ["STP"], limit: 8 },
    { name: "Charing Cross", tab: "work", crs: "CHX", limit: 8 },
    { name: "Waterloo", tab: "work", crs: "WAT", limit: 8 },
    { name: "Euston", tab: "work", crs: "EUS", limit: 8 },
    { name: "King's Cross", tab: "work", crs: "KGX", limit: 8 },
    { name: "St Pancras", tab: "work", crs: "STP", limit: 8 },
    { name: "Paddington", tab: "work", crs: "PAD", excludeOperators: ["Elizabeth Line"], limit: 8 },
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