import { CONFIG, tflAuthQuery } from "./config.js";
import { setHtml, renderMutedRow, formatMinutesUntil, minutesUntil, minutesLate, delayTag, DELAY_THRESHOLD_MIN } from "./dom.js";

// Bus panel element per area tab. W1 ("work") has no stops yet, so it stays blank.
const AREA_PANELS = { home: "busesHome", work: "busesWork", tn17: "busesTn17" };
const MAX_PER_STOP = 6;

const busRow = (route, destination, timeHtml, delayed = false) => `
  <div class="row${delayed ? " is-delayed" : ""}">
    <div><span class="pill">${route}</span> <strong>${destination}</strong></div>
    ${timeHtml}
  </div>`;

// London stops: TfL live predictions.
async function tflRows(stop) {
  const res = await fetch(`https://api.tfl.gov.uk/StopPoint/${encodeURIComponent(stop.id)}/Arrivals${tflAuthQuery()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const arrivals = await res.json();
  return arrivals
    .filter((a) => stop.routes.has(String(a.lineId || a.lineName)))
    .sort((a, b) => a.timeToStation - b.timeToStation)
    .slice(0, MAX_PER_STOP)
    .map((b) => busRow(b.lineName, b.destinationName || "", `<span class="pill good">${formatMinutesUntil(b.timeToStation)}</span>`));
}

// Stops outside London: bustimes.org via the server. Live times when the bus is tracked,
// otherwise the timetable (marked "sched").
async function bustimesRows(stop) {
  const res = await fetch(`/api/bus-departures?stop=${encodeURIComponent(stop.id)}`);
  if (res.status === 404) throw new Error("restart the server to load /api/bus-departures");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `status ${res.status}`);
  return (data.departures || [])
    .filter((d) => stop.routes.has(d.route))
    .map((d) => ({ ...d, mins: minutesUntil(d.expected || d.scheduled) }))
    .filter((d) => d.mins === null || d.mins >= -1) // drop buses that have already left
    .slice(0, MAX_PER_STOP)
    .map((d) => {
      const live = Boolean(d.expected);
      const when = d.mins === null ? d.expected || d.scheduled : formatMinutesUntil(Math.max(0, d.mins) * 60);
      const lateMins = live ? minutesLate(d.scheduled, d.expected) : null;
      const delayed = lateMins !== null && lateMins >= DELAY_THRESHOLD_MIN;
      const changed = live && d.expected !== d.scheduled ? ` <span class="muted">(<s>${d.scheduled}</s> ${d.expected})</span>` : "";
      const pill = `<span class="pill${delayed ? " warn" : live ? " good" : ""}">${when}${live ? "" : ` · sched ${d.scheduled}`}</span>`;
      const tag = delayed ? delayTag(lateMins) : "";
      return busRow(d.route, d.destination, `<span class="bus-when">${tag}${changed}${pill}</span>`, delayed);
    });
}

async function renderStop(stop) {
  let rows;
  try {
    rows = await (stop.source === "bustimes" ? bustimesRows(stop) : tflRows(stop));
  } catch (err) {
    rows = [renderMutedRow(`Could not load departures: ${err.message}`)];
  }
  const body = rows.length ? rows.join("") : renderMutedRow("No upcoming tracked buses");
  return `<div class="dir-col"><div class="dir-heading">${stop.label}</div>${body}</div>`;
}

export async function updateBuses() {
  const columns = await Promise.all(CONFIG.busStops.map(async (stop) => ({ area: stop.area, html: await renderStop(stop) })));
  Object.entries(AREA_PANELS).forEach(([area, id]) => {
    const stops = columns.filter((c) => c.area === area);
    // A lone stop gets the full width rather than half a two-column grid.
    const grid = stops.length === 1 ? "dir-grid is-single" : "dir-grid";
    setHtml(id, stops.length ? `<div class="${grid}">${stops.map((c) => c.html).join("")}</div>` : "");
  });
}
