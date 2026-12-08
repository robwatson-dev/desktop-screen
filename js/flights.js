import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow } from "./dom.js";

const SAMPLE_FLIGHTS = [
  { cs: "BAW432", origin: "United Kingdom", alt: "6,450 ft", spd: "245 kt" },
  { cs: "EZY812", origin: "United Kingdom", alt: "9,100 ft", spd: "280 kt" },
  { cs: "KLM1015", origin: "Netherlands", alt: "14,200 ft", spd: "340 kt" }
];

function formatFlightRow(cs, origin, alt, spd) {
  return `
    <div class="row">
      <div><span class="pill">${cs}</span> <span class="muted">${origin}</span></div>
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
    const states = (json.states || []).slice(0, 6);

    if (!states.length) {
      setHtml("flightsList", renderMutedRow("No aircraft inside local box right now"));
      return;
    }

    const html = states
      .map((s) => {
        const callsign = (s[1] || s[0] || "UNKNOWN").trim();
        const altFt = s[7] != null ? `${Math.round(s[7] * 3.28084).toLocaleString()} ft` : "GND";
        const spdKt = s[9] != null ? `${Math.round(s[9] * 1.94384)} kt` : "";
        return formatFlightRow(callsign, s[2] || "", altFt, spdKt);
      })
      .join("");

    setHtml("flightsList", html);
  } catch {
    const fallbackHtml =
      SAMPLE_FLIGHTS.map((f) => formatFlightRow(f.cs, f.origin, f.alt, f.spd)).join("") +
      `<div class="muted">Showing fallback sample if OpenSky rate-limits browser requests.</div>`;
    setHtml("flightsList", fallbackHtml);
  }
}