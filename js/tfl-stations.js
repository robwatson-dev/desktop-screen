import { CONFIG, LINE_STYLES, tflAuthQuery } from "./config.js";
import { setHtml, renderMutedRow, formatMinutesUntil } from "./dom.js";

function getLineStyle(lineId) {
  return LINE_STYLES[lineId] || {
    name: lineId,
    bg: "#253248",
    fg: "#eef2f7",
    border: "#475569"
  };
}

function formatClockDeparture(expectedArrivalIso, fallbackSeconds) {
  if (expectedArrivalIso) {
    const dt = new Date(expectedArrivalIso);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    }
  }
  if (typeof fallbackSeconds === "number") {
    const dt = new Date(Date.now() + fallbackSeconds * 1000);
    return dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  return "--:--";
}

async function fetchLineStatuses() {
  const res = await fetch(
    `https://api.tfl.gov.uk/Line/Mode/tube,overground,dlr,elizabeth-line/Status${tflAuthQuery()}`
  );
  if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
  const lines = await res.json();
  return new Map(
    lines.map((l) => [l.id, l.lineStatuses?.[0]?.statusSeverityDescription || "Good Service"])
  );
}

async function fetchStationArrivals(naptanIds = []) {
  if (!naptanIds.length) return [];
  const responses = await Promise.all(
    naptanIds.map(async (id) => {
      try {
        const res = await fetch(
          `https://api.tfl.gov.uk/StopPoint/${encodeURIComponent(id)}/Arrivals${tflAuthQuery()}`
        );
        if (!res.ok) return [];
        return await res.json();
      } catch {
        return [];
      }
    })
  );
  return responses
    .flat()
    .filter((a) => typeof a.timeToStation === "number")
    .sort((a, b) => a.timeToStation - b.timeToStation);
}

function renderLineBadges(modes, statusByLine) {
  return modes
    .map((mode) => {
      const style = getLineStyle(mode);
      const status = statusByLine.get(mode) || "Good Service";
      const borderCss = style.border ? `border: 1px solid ${style.border};` : "";
      return `
        <span class="tfl-line-badge" style="background:${style.bg};color:${style.fg};${borderCss}">
          ${style.name}: ${status}
        </span>`;
    })
    .join("");
}

function renderDepartureList(arrivals) {
  if (!arrivals.length) {
    return `<div class="muted station-no-deps">No live departure predictions available</div>`;
  }
  return arrivals
    .slice(0, 4)
    .map((dep) => {
      const style = getLineStyle(dep.lineId);
      const dest = (dep.destinationName || dep.towards || "Service").replace(/\s+Underground Station$/i, "");
      const minsText = formatMinutesUntil(dep.timeToStation);
      const exactClock = formatClockDeparture(dep.expectedArrival, dep.timeToStation);
      return `
        <div class="dep-item">
          <span class="dep-dot" style="background:${style.bg};"></span>
          <span class="dep-dest">${dest}</span>
          <span class="dep-time">${minsText} <span class="muted">(${exactClock})</span></span>
        </div>`;
    })
    .join("");
}

export async function updateStations() {
  try {
    const statusByLine = await fetchLineStatuses();

    const cardsHtml = await Promise.all(
      CONFIG.stations.map(async (st) => {
        const arrivals = await fetchStationArrivals(st.naptanIds);
        return `
          <div class="station-card">
            <div class="station-top">
              <strong>${st.name}</strong>
              <div class="station-lines">${renderLineBadges(st.modes, statusByLine)}</div>
            </div>
            <div class="station-deps">${renderDepartureList(arrivals)}</div>
          </div>`;
      })
    );

    setHtml("stationsList", cardsHtml.join(""));
  } catch (err) {
    setHtml("stationsList", renderMutedRow(`Station feed error: ${err.message}`));
  }
}