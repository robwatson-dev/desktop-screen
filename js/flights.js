import { CONFIG } from "./config.js";
import { createSplitFlapBoard } from "./split-flap.js";

const MAX_ROWS = 12;

// The area tab picks which airspace the board shows: TN17 shows TN17, E7 and W1 show London.
const AREAS = CONFIG.flightAreas;
const currentArea = () =>
  document.querySelector("[data-switches-area] .tab.is-active")?.dataset.tab === "tn17" ? AREAS.tn17 : AREAS.london;
// One box around every area, so a single OpenSky call serves them all.
const boxes = Object.values(AREAS).map((a) => a.box);
const ALL_BOX = {
  lamin: Math.min(...boxes.map((b) => b.lamin)),
  lamax: Math.max(...boxes.map((b) => b.lamax)),
  lomin: Math.min(...boxes.map((b) => b.lomin)),
  lomax: Math.max(...boxes.map((b) => b.lomax))
};
const inBox = (b, lat, lon) => lat >= b.lamin && lat <= b.lamax && lon >= b.lomin && lon <= b.lomax;

// London's airports, named on the board (other airports show their city). Heathrow and Gatwick
// are blue, London City green.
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

// adsbdb stores one route per callsign, but airlines reuse callsigns for different flights (e.g. THY0AG
// listed as Tbilisi to Istanbul while flying over London). A route is only believed if the aircraft is
// roughly on the way: the detour via its position must be under 25% of the route's length or 300km,
// whichever is more. Routes without airport positions are kept.
function plausible(route, f) {
  if (!route?.originPos || !route?.destinationPos) return true;
  const [oLat, oLon] = route.originPos;
  const [dLat, dLon] = route.destinationPos;
  const direct = distanceKm(oLat, oLon, dLat, dLon);
  const via = distanceKm(oLat, oLon, f.lat, f.lon) + distanceKm(f.lat, f.lon, dLat, dLon);
  return via - direct < Math.max(300, direct * 0.25);
}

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
// Heathrow and Gatwick are blue and London City green, wherever they appear.
const airportClass = (code) => (["LHR", "LGW", "LCY"].includes(code) ? `fb-${code.toLowerCase()}` : "");

// iPads and phones only (the same media query as the small-screen CSS): when the board is under
// COMPACT_BELOW_PX wide, its tiles get too small, so it shows Flight, From, To and Status with
// airport codes in place of names. Desktop browsers always get the full layout.
const SMALL_SCREEN = window.matchMedia("(max-width: 1366px) and (pointer: coarse), (max-width: 759px)");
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

const flightsEl = document.getElementById("flightsList");
const wantCompact = () => SMALL_SCREEN.matches && flightsEl.clientWidth < COMPACT_BELOW_PX;

// Built once per layout: later updates only flip the tiles whose characters change.
function getBoard() {
  const compact = wantCompact();
  if (!board || compact !== boardCompact) {
    board = createSplitFlapBoard(flightsEl, { rows: MAX_ROWS, fields: compact ? COMPACT_FIELDS : FIELDS });
    boardCompact = compact;
    noteEl = document.createElement("div");
    noteEl.className = "fb-note";
    flightsEl.append(noteEl);
  }
  return board;
}

// Switch layouts if the board is resized (e.g. an iPad rotated) across the breakpoint.
const relayout = () => {
  if (board && wantCompact() !== boardCompact) showFlights(last.flights, last.note);
};
if ("ResizeObserver" in window) new ResizeObserver(relayout).observe(flightsEl);
SMALL_SCREEN.addEventListener("change", relayout);

function showFlights(flights, note = "") {
  last = { flights, note };
  getBoard().setRows(
    // A null leaves that row blank.
    flights.map((f) => f && ({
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

let lastFetch = null; // { json } from the last /api/flights call, kept so switching areas redraws at once

export async function updateFlights() {
  const { lamin, lamax, lomin, lomax } = ALL_BOX;
  const url = `/api/flights?lamin=${lamin}&lamax=${lamax}&lomin=${lomin}&lomax=${lomax}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    lastFetch = { json: await res.json() };
  } catch {
    lastFetch = null;
  }
  await renderArea();
}

let renderSeq = 0;
let slots = []; // aircraft (icao24) shown in each row, in board order
let slotsArea = null;
const described = new Map(); // icao24 -> { cs, from, to, status, ... } fixed while it's on the board

async function renderArea() {
  const area = currentArea();
  document.getElementById("flightsArea").textContent = `${area.label} airspace`;
  if (!lastFetch) {
    showFlights(SAMPLE_FLIGHTS, "Sample data: OpenSky is rate-limiting or unreachable.");
    return;
  }
  const seq = ++renderSeq;
  const { json } = lastFetch;
  // The server sends its last good copy, marked stale, when OpenSky fails or refuses.
  const at = json.fetchedAt ? new Date(json.fetchedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
  const staleNote = json.stale ? `Showing flights from ${at}: ${json.reason || "OpenSky unavailable"}` : "";

  // OpenSky state vector: [1] callsign, [2] origin country, [5] lon, [6] lat,
  // [7] baro altitude (m), [8] on ground, [9] velocity (m/s), [10] track (deg), [11] vertical rate (m/s),
  // [13] geometric (GPS) altitude (m)
  const nearest = (json.states || [])
    // Prefer GPS altitude [13]: barometric [7] reads below zero on landing when pressure is high.
    .map((s) => ({ s, altM: s[13] ?? s[7] }))
    .filter(({ s, altM }) => !s[8] && altM != null && s[5] != null && s[6] != null && inBox(area.box, s[6], s[5]))
    .map(({ s, altM }) => ({
      callsign: (s[1] || s[0] || "UNKNOWN").trim().toUpperCase(),
      icao24: (s[0] || "").toLowerCase(),
      lat: s[6],
      lon: s[5],
      altFt: Math.max(0, altM * 3.28084),
      spdKt: s[9] != null ? s[9] * 1.94384 : null,
      km: distanceKm(s[6], s[5], area.centre.lat, area.centre.lon)
    }))
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_ROWS);

  if (!nearest.length) {
    showFlights([], staleNote || `No flights over ${area.label} right now`);
    return;
  }

  // Look up routes only for flights the board hasn't described yet.
  const unknown = nearest.filter((f) => !described.has(f.icao24)).map((f) => f.callsign);
  const routes = await fetchRoutes(unknown);
  if (seq !== renderSeq) return; // the area changed while routes were loading

  // Each flight keeps its row while it's on the board, so a refresh only flips Feet and Knots.
  // A row only changes completely when its flight leaves (lands, or moves out of range) and a
  // new flight takes its place. Switching area starts the board afresh, nearest first.
  if (slotsArea !== area) {
    slots = [];
    slotsArea = area;
  }
  const onBoard = new Set(nearest.map((f) => f.icao24));
  slots = Array.from({ length: MAX_ROWS }, (_, i) => (onBoard.has(slots[i]) ? slots[i] : null));
  const arrivals = nearest.filter((f) => !slots.includes(f.icao24));
  slots = slots.map((id) => id ?? arrivals.shift()?.icao24 ?? null);

  // Flight, From, To and Status are fixed when a flight first appears. A route lookup that failed
  // (missing from the reply, unlike null = unknown route) is tried again next refresh.
  nearest.forEach((f) => {
    if (described.has(f.icao24) || !(f.callsign in routes)) return;
    const route = routes[f.callsign];
    const highlight = HIGHLIGHTS.find((h) => h.test(f));
    described.set(f.icao24, {
      cs: f.callsign,
      ...describe(plausible(route, f) ? route : null),
      ...(highlight && { status: highlight.status, rowClass: highlight.rowClass })
    });
  });
  [...described.keys()].forEach((id) => onBoard.has(id) || described.delete(id));

  const byId = new Map(nearest.map((f) => [f.icao24, f]));
  showFlights(
    slots.map((id) => {
      const f = id && byId.get(id);
      if (!f) return null;
      const fixed = described.get(id) || { cs: f.callsign, ...describe(null) };
      return {
        ...fixed,
        alt: Math.round(f.altFt).toLocaleString("en-GB"),
        spd: f.spdKt != null ? String(Math.round(f.spdKt)) : "-"
      };
    }),
    staleNote
  );
}

// Redraw for the new area when an area tab is clicked (after the tab bar has switched).
document.querySelectorAll("[data-switches-area] .tab").forEach((t) => t.addEventListener("click", () => setTimeout(renderArea)));
