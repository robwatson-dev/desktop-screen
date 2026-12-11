import { CONFIG } from "./config.js";
import { createSplitFlapBoard } from "./split-flap.js";

const MAX_ROWS = 12;
// Flights nearest here are listed first, so the board shows what's overhead.
const CENTRAL_LONDON = { lat: 51.5074, lon: -0.1278 };

// London's airports, named on the board (other airports show their city). LHR and LCY keep
// their colours from the old board: Heathrow blue, London City green.
const LONDON_AIRPORTS = {
  LHR: "Heathrow",
  LCY: "London City",
  LGW: "Gatwick",
  STN: "Stansted",
  LTN: "Luton",
  SEN: "Southend"
};

const SAMPLE_FLIGHTS = [
  { cs: "BAW432", from: "Madrid", fromCode: "MAD", to: "Heathrow", toCode: "LHR", alt: "3,450", spd: "165", status: "ARRIVING" },
  { cs: "CFE8462", from: "London City", fromCode: "LCY", to: "Edinburgh", toCode: "EDI", alt: "1,900", spd: "150", status: "DEPARTED" },
  { cs: "UAL15", from: "Newark", fromCode: "EWR", to: "Frankfurt", toCode: "FRA", alt: "36,000", spd: "480", status: "OVERHEAD" }
];

function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

async function fetchRoutes(callsigns) {
  if (!callsigns.length) return {};
  try {
    const res = await fetch(`/api/routes?callsigns=${encodeURIComponent(callsigns.join(","))}`);
    if (!res.ok) return {};
    return (await res.json()).routes || {};
  } catch {
    return {};
  }
}

// One end of a route as the board shows it: London airports by name, anywhere else by city
// ("Paisley, Renfrewshire" -> "Paisley").
const placeName = (code, city) => LONDON_AIRPORTS[code] || (city || "").split(",")[0].trim() || code || "";

// From, To and Status from the adsbdb route. Unknown routes (e.g. private flights) leave From
// and To blank.
function describe(route) {
  if (!route) return { from: "", to: "", status: "OVERHEAD" };
  const status = LONDON_AIRPORTS[route.destination] ? "ARRIVING" : LONDON_AIRPORTS[route.origin] ? "DEPARTED" : "OVERHEAD";
  return {
    from: placeName(route.origin, route.originCity),
    fromCode: route.origin,
    to: placeName(route.destination, route.destinationCity),
    toCode: route.destination,
    status
  };
}

// The board's columns, in characters.
const FIELDS = [
  { key: "flight", label: "Flight", width: 8 },
  { key: "from", label: "From", width: 11 },
  { key: "to", label: "To", width: 11 },
  { key: "alt", label: "Feet", width: 6, align: "right" },
  { key: "spd", label: "Kts", width: 3, align: "right" },
  { key: "status", label: "Status", width: 8 }
];

const STATUS_CLASS = { ARRIVING: "is-arr", DEPARTED: "is-dep", OVERHEAD: "" };

// Police, air ambulance and military aircraft get the whole row's letters coloured.
// UKP is the UK police callsign (the National Police Air Service, which flies for the Met). HLE
// ("Helimed") is every UK air ambulance, of which London's Air Ambulance is HLE27 and HLE28.
// Military: transponder codes in the UK (43C...) or US (AE...) military blocks, or callsigns
// RRR (RAF "Ascot" transport) and RCH (USAF "Reach"). Aircraft that switch off their position
// broadcast, as fighters often do, can't appear at all.
const HIGHLIGHTS = [
  { test: (f) => /^UKP\d/.test(f.callsign), rowClass: "is-police", status: "POLICE" },
  { test: (f) => /^HLE2[78]$/.test(f.callsign), rowClass: "is-ambulance", status: "MEDICAL" },
  { test: (f) => /^(43c|ae)/.test(f.icao24) || /^(RRR|RCH)\d/.test(f.callsign), rowClass: "is-military", status: "MILITARY" }
];
// Heathrow and London City keep their colours wherever they appear.
const airportClass = (code) => (code === "LHR" || code === "LCY" ? `fb-${code.toLowerCase()}` : "");

// On a narrow board (iPad portrait, phones) the full layout's tiles get too small to read, so it
// switches to Flight, From, To and Status, with airport codes in place of names.
const COMPACT_BELOW_PX = 620;
const COMPACT_FIELDS = [
  { key: "flight", label: "Flight", width: 8 },
  { key: "from", label: "From", width: 3 },
  { key: "to", label: "To", width: 3 },
  { key: "status", label: "Status", width: 8 }
];

let board = null;
let boardCompact = null;
let noteEl = null;
let last = { flights: [], note: "" };

// Built once per layout: later updates only flip the tiles whose characters change.
function getBoard() {
  const container = document.getElementById("flightsList");
  const compact = container.clientWidth < COMPACT_BELOW_PX;
  if (!board || compact !== boardCompact) {
    board = createSplitFlapBoard(container, { rows: MAX_ROWS, fields: compact ? COMPACT_FIELDS : FIELDS });
    boardCompact = compact;
    noteEl = document.createElement("div");
    noteEl.className = "fb-note";
    container.append(noteEl);
  }
  return board;
}

// Rebuild in the other layout when the board is resized across the breakpoint.
const flightsEl = document.getElementById("flightsList");
if (flightsEl && "ResizeObserver" in window) {
  new ResizeObserver(() => {
    if (board && (flightsEl.clientWidth < COMPACT_BELOW_PX) !== boardCompact) showFlights(last.flights, last.note);
  }).observe(flightsEl);
}

function showFlights(flights, note = "") {
  last = { flights, note };
  getBoard();
  board.setRows(
    flights.map((f) => ({
      values: {
        flight: f.cs,
        from: boardCompact ? f.fromCode || "" : f.from,
        to: boardCompact ? f.toCode || "" : f.to,
        alt: f.alt,
        spd: f.spd,
        status: f.status
      },
      classes: { from: airportClass(f.fromCode), to: airportClass(f.toCode), status: STATUS_CLASS[f.status] },
      rowClass: f.rowClass
    }))
  );
  noteEl.textContent = note;
  noteEl.hidden = !note;
}

export async function updateFlights() {
  const { lamin, lamax, lomin, lomax } = CONFIG.flightBox;
  const url = `/api/flights?lamin=${lamin}&lamax=${lamax}&lomin=${lomin}&lomax=${lomax}`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    // The server sends its last good copy, marked stale, when OpenSky fails or refuses.
    const at = json.fetchedAt ? new Date(json.fetchedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
    const staleNote = json.stale ? `Showing flights from ${at}: ${json.reason || "OpenSky unavailable"}` : "";

    // OpenSky state vector: [1] callsign, [2] origin country, [5] lon, [6] lat,
    // [7] baro altitude (m), [8] on ground, [9] velocity (m/s), [10] track (deg), [11] vertical rate (m/s),
    // [13] geometric (GPS) altitude (m)
    const nearest = (json.states || [])
      // Prefer GPS altitude [13]: barometric [7] reads below zero on landing when pressure is high.
      .map((s) => ({ s, altM: s[13] ?? s[7] }))
      .filter(({ s, altM }) => !s[8] && altM != null && s[5] != null && s[6] != null)
      .map(({ s, altM }) => ({
        callsign: (s[1] || s[0] || "UNKNOWN").trim().toUpperCase(),
        icao24: (s[0] || "").toLowerCase(),
        altFt: Math.max(0, altM * 3.28084),
        spdKt: s[9] != null ? s[9] * 1.94384 : null,
        km: distanceKm(s[6], s[5], CENTRAL_LONDON.lat, CENTRAL_LONDON.lon)
      }))
      .sort((a, b) => a.km - b.km)
      .slice(0, MAX_ROWS);

    if (!nearest.length) {
      showFlights([], staleNote || "No flights over London right now");
      return;
    }

    const routes = await fetchRoutes(nearest.map((f) => f.callsign));
    showFlights(
      nearest.map((f) => {
        const highlight = HIGHLIGHTS.find((h) => h.test(f));
        return {
          cs: f.callsign,
          ...describe(routes[f.callsign]),
          ...(highlight && { status: highlight.status, rowClass: highlight.rowClass }),
          alt: Math.round(f.altFt).toLocaleString("en-GB"),
          spd: f.spdKt != null ? String(Math.round(f.spdKt)) : "-"
        };
      }),
      staleNote
    );
  } catch {
    showFlights(SAMPLE_FLIGHTS, "Sample data: OpenSky is rate-limiting or unreachable.");
  }
}
