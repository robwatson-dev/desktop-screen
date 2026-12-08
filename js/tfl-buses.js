import { CONFIG, tflAuthQuery } from "./config.js";
import { setHtml, renderMutedRow, formatMinutesUntil } from "./dom.js";

async function fetchStopColumn(stop) {
  const res = await fetch(
    `https://api.tfl.gov.uk/StopPoint/${encodeURIComponent(stop.id)}/Arrivals${tflAuthQuery()}`
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const arrivals = await res.json();

  const filtered = arrivals
    .filter((a) => stop.routes.has(String(a.lineId || a.lineName)))
    .sort((a, b) => a.timeToStation - b.timeToStation)
    .slice(0, 6);

  const rowsHtml = filtered.length
    ? filtered
        .map(
          (b) => `
            <div class="row">
              <div><span class="pill">${b.lineName}</span> <strong>${b.destinationName || ""}</strong></div>
              <span class="pill good">${formatMinutesUntil(b.timeToStation)}</span>
            </div>`
        )
        .join("")
    : renderMutedRow("No upcoming tracked buses");

  return `<div class="dir-col"><div class="dir-heading">${stop.label}</div>${rowsHtml}</div>`;
}

export async function updateBuses() {
  try {
    const columns = await Promise.all(CONFIG.busStops.map(fetchStopColumn));
    setHtml("busesList", `<div class="dir-grid">${columns.join("")}</div>`);
  } catch {
    setHtml(
      "busesList",
      renderMutedRow("Could not load bus arrivals for configured stops.")
    );
  }
}