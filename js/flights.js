import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow } from "./dom.js";

// Anything above this is treated as flying overhead (not arriving/departing LHR or LCY).
const MAX_ALTITUDE_FT = 7000;
// Slower than this is almost always a helicopter or light aircraft.
const MIN_SPEED_KT = 90;
// LCY traffic is low and close; Heathrow arrivals over east London are higher.
const LCY_RADIUS_KM = 15;
const LCY_MAX_ALT_FT = 3500;
// Flights has the whole left column, so list plenty when they are there.
const MAX_ROWS = 14;
// How many low aircraft to look up routes for (server caps at 20).
const MAX_LOOKUPS = 20;

const AIRPORTS = {
  LHR: { lat: 51.47, lon: -0.4543 },
  LCY: { lat: 51.5053, lon: 0.0553 }
};

const SAMPLE_FLIGHTS = [
  { cs: "BAW432", origin: "United Kingdom", alt: "3,450 ft", spd: "165 kt", airport: "LHR", dir: "in" },
  { cs: "CFE8462", origin: "United Kingdom", alt: "1,900 ft", spd: "150 kt", airport: "LCY", dir: "out" },
  { cs: "KLM1015", origin: "Netherlands", alt: "4,200 ft", spd: "190 kt", airport: "LCY", dir: "in" }
];

function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function bearingDeg(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Fallback guess from position, altitude, climb rate and heading, used only when the
// adsbdb route lookup fails. OpenSky itself gives no route data.
function classify(lat, lon, altFt, verticalRate, track) {
  const lcyKm = distanceKm(lat, lon, AIRPORTS.LCY.lat, AIRPORTS.LCY.lon);
  const airport = lcyKm <= LCY_RADIUS_KM && altFt <= LCY_MAX_ALT_FT ? "LCY" : "LHR";
  const ap = AIRPORTS[airport];

  let dir;
  if (verticalRate != null && Math.abs(verticalRate) > 1.5) {
    dir = verticalRate < 0 ? "in" : "out";
  } else if (track != null) {
    const toAirport = bearingDeg(lat, lon, ap.lat, ap.lon);
    const diff = Math.abs(((track - toAirport + 540) % 360) - 180);
    dir = diff < 90 ? "in" : "out";
  } else {
    dir = "in";
  }
  return { airport, dir };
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

// Route known: use it, and drop anything not to/from LHR or LCY (Northolt, Farnborough, Biggin Hill...).
// Route unknown to adsbdb: airline-style callsigns (e.g. SHT3A) fall back to the guess; anything
// else (e.g. GBRBP = G-BRBP, a private registration) is dropped. Lookup failed: fall back to the guess.
const AIRLINE_CALLSIGN = /^[A-Z]{3}\d[A-Z0-9]{0,4}$/;

function resolveAirport(flight, routes) {
  if (!(flight.callsign in routes)) return flight.guess;
  const route = routes[flight.callsign];
  if (!route) return AIRLINE_CALLSIGN.test(flight.callsign) ? flight.guess : null;
  if (AIRPORTS[route.destination]) return { airport: route.destination, dir: "in" };
  if (AIRPORTS[route.origin]) return { airport: route.origin, dir: "out" };
  return null;
}

function formatFlightRow(cs, origin, alt, spd, airport, dir) {
  const label = `${airport} ${dir === "in" ? "arr" : "dep"}`;
  return `
    <div class="row">
      <div><span class="pill flight-${airport.toLowerCase()}-${dir}">${cs}</span> <span class="muted">${label} · ${origin}</span></div>
      <div><strong>${alt}</strong> <span class="muted">${spd}</span></div>
    </div>`;
}

export async function updateFlights() {
  const { lamin, lamax, lomin, lomax } = CONFIG.flightBox;
  const url = `/api/flights?lamin=${lamin}&lamax=${lamax}&lomin=${lomin}&lomax=${lomax}`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();

    // OpenSky state vector: [1] callsign, [2] origin country, [5] lon, [6] lat,
    // [7] baro altitude (m), [8] on ground, [9] velocity (m/s), [10] track (deg), [11] vertical rate (m/s),
    // [13] geometric (GPS) altitude (m)
    const candidates = (json.states || [])
      // Prefer GPS altitude [13]: barometric [7] reads below zero on landing when pressure is high.
      .map((s) => ({ s, altM: s[13] ?? s[7] }))
      .filter(({ s, altM }) => !s[8] && altM != null && s[5] != null && s[6] != null)
      .map(({ s, altM }) => ({
        callsign: (s[1] || s[0] || "UNKNOWN").trim().toUpperCase(),
        origin: s[2] || "",
        altFt: Math.max(0, altM * 3.28084),
        spdKt: s[9] != null ? s[9] * 1.94384 : null,
        guess: classify(s[6], s[5], Math.max(0, altM * 3.28084), s[11], s[10])
      }))
      .filter((f) => f.altFt <= MAX_ALTITUDE_FT && (f.spdKt == null || f.spdKt >= MIN_SPEED_KT))
      .sort((a, b) => a.altFt - b.altFt)
      .slice(0, MAX_LOOKUPS);

    const routes = await fetchRoutes(candidates.map((f) => f.callsign));
    const flights = candidates
      .map((f) => {
        const resolved = resolveAirport(f, routes);
        return resolved ? { ...f, ...resolved } : null;
      })
      .filter(Boolean)
      .slice(0, MAX_ROWS);

    if (!flights.length) {
      setHtml("flightsList", renderMutedRow("No LHR / LCY arrivals or departures in range right now"));
      return;
    }

    const html = flights
      .map((f) =>
        formatFlightRow(
          f.callsign,
          f.origin,
          `${Math.round(f.altFt).toLocaleString()} ft`,
          f.spdKt != null ? `${Math.round(f.spdKt)} kt` : "",
          f.airport,
          f.dir
        )
      )
      .join("");

    setHtml("flightsList", html);
  } catch {
    const fallbackHtml =
      SAMPLE_FLIGHTS.map((f) => formatFlightRow(f.cs, f.origin, f.alt, f.spd, f.airport, f.dir)).join("") +
      `<div class="muted">Showing fallback sample if OpenSky rate-limits browser requests.</div>`;
    setHtml("flightsList", fallbackHtml);
  }
}
