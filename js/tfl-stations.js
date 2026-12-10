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
  const seen = new Set();
  return responses
    .flat()
    .filter((a) => typeof a.timeToStation === "number")
    // Terminating trains (e.g. Jubilee at Stratford) are listed once per platform: keep one.
    .filter((a) => {
      // DLR has no vehicleId and every arrival shares the same id, so fall back to platform + time.
      const key = a.vehicleId
        ? `${a.lineId}|${a.vehicleId}`
        : `${a.lineId}|${a.platformName}|${a.expectedArrival}|${a.destinationName}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.timeToStation - b.timeToStation);
}

// TfL statuses that mean the line isn't running normally. "Severe" ones show red, the rest amber.
// "Good Service", "No Issues" and "Service Closed" (the normal overnight state) are not highlighted.
const SEVERE_STATUS = /severe|suspended|closure|closed for|not running/i;
const NORMAL_STATUS = /^(good service|no issues|service closed)$/i;

function statusClass(status) {
  if (!status || NORMAL_STATUS.test(status)) return "";
  return SEVERE_STATUS.test(status) ? " is-severe" : " is-delayed";
}

// One line's badge: the line name on its line colour. When the line is disrupted, the status is
// joined on, amber for delays and red for severe disruption. Good Service shows the name alone.
function lineBadge(lineId, statusByLine) {
  const style = getLineStyle(lineId);
  const status = statusByLine.get(lineId) || "Good Service";
  const cls = statusClass(status) || " is-good";
  // Lines with a near-black colour (Northern) get an outline so the name block stays visible.
  const borderCss = style.border ? `box-shadow: inset 0 0 0 1px ${style.border};` : "";
  return `
    <span class="tfl-line-badge is-split${cls}">
      <span class="lb-name" style="background:${style.bg};color:${style.fg};${borderCss}">${style.name}</span>
      ${cls === " is-good" ? "" : `<span class="lb-status">${status}</span>`}
    </span>`;
}

function renderLineBadges(modes, statusByLine) {
  return modes.map((mode) => lineBadge(mode, statusByLine)).join("");
}

// TfL only puts direction in tube platform names ("Westbound - Platform 3"). Rail lines need
// the destination: their inbound/outbound flag is inconsistent (e.g. Elizabeth at Stratford).
const EAST_DESTINATIONS = {
  elizabeth: /Shenfield|Gidea Park|Romford|Harold Wood|Brentwood|Abbey Wood|Ilford|Chadwell Heath/i,
  suffragette: /Barking/i,
  // DLR at Stratford: Canary Wharf/Lewisham (into town) and Stratford International count as
  // westbound; Woolwich Arsenal/Beckton as eastbound.
  dlr: /Woolwich|Beckton/i
};

function baseName(name = "") {
  return name.replace(/\s+(Underground|Rail|DLR) Station$/i, "").replace(/\s+\(.*\)$/, "").trim();
}

// True when the train ends its journey at this station, e.g. "Stratford (London) Rail Station"
// at Stratford, but not "Stratford International DLR Station".
function terminatesHere(arrival, station) {
  return baseName(arrival.destinationName).toLowerCase() === station.name.toLowerCase();
}

function directionOf(arrival, station) {
  const fromPlatform = /^(North|South|East|West)bound/i.exec(arrival.platformName || "");
  if (fromPlatform) return `${fromPlatform[1][0].toUpperCase()}${fromPlatform[1].slice(1).toLowerCase()}bound`;

  const dest = arrival.destinationName || "";
  if (station.terminatingBound && terminatesHere(arrival, station)) return station.terminatingBound;
  const eastRe = EAST_DESTINATIONS[arrival.lineId];
  if (eastRe) return eastRe.test(dest) ? "Eastbound" : "Westbound";
  return null;
}

function cleanDestination(arrival, station) {
  const dest = arrival.destinationName || arrival.towards || "Service";
  // Trains terminating here (Jubilee/Mildmay at Stratford) reverse and head out again.
  if (station.terminatingBound && terminatesHere(arrival, station)) {
    return `${getLineStyle(arrival.lineId).name} line`;
  }
  return baseName(dest);
}

function renderDepartureList(arrivals, station, limit) {
  if (!arrivals.length) {
    return `<div class="muted station-no-deps">No live departure predictions available</div>`;
  }
  return arrivals
    .slice(0, limit)
    .map((dep) => {
      const style = getLineStyle(dep.lineId);
      const minsText = formatMinutesUntil(dep.timeToStation);
      const exactClock = formatClockDeparture(dep.expectedArrival, dep.timeToStation);
      return `
        <div class="dep-item">
          <span class="dep-dot" style="background:${style.bg};"></span>
          <span class="dep-dest">${cleanDestination(dep, station)}</span>
          <span class="dep-time">${minsText} <span class="muted">(${exactClock})</span></span>
        </div>`;
    })
    .join("");
}

function renderStationHeader(st, statusByLine) {
  return `
    <div class="station-top">
      <strong>${st.name}</strong>
      <div class="station-lines">${renderLineBadges(st.modes, statusByLine)}</div>
    </div>`;
}

// Home: one card per station, all lines together, split Westbound | Eastbound.
function renderHomeStation(st, arrivals, statusByLine) {
  const cols = ["Westbound", "Eastbound"]
    .map(
      (bound) => `
        <div class="dir-col">
          <div class="dir-heading">${bound}</div>
          ${renderDepartureList(arrivals.filter((a) => directionOf(a, st) === bound), st, st.limit || 4)}
        </div>`
    )
    .join("");
  return `
    <div class="station-card">
      ${renderStationHeader(st, statusByLine)}
      <div class="station-deps work-dirs">${cols}</div>
    </div>`;
}

// Work: each line split into its two directions, side by side.
const DIRECTION_PAIRS = [
  ["Northbound", "Southbound"],
  ["Eastbound", "Westbound"]
];

function renderWorkStation(st, arrivals, statusByLine) {
  const lines = st.modes.map((lineId) => {
    const lineArrivals = arrivals.filter((a) => a.lineId === lineId);
    const bounds = lineArrivals.map((a) => directionOf(a, st));
    const pair = DIRECTION_PAIRS.find((p) => bounds.some((b) => p.includes(b))) || DIRECTION_PAIRS[1];
    const cols = pair
      .map(
        (bound) => `
          <div class="dir-col">
            <div class="dir-heading">${bound}</div>
            ${renderDepartureList(lineArrivals.filter((a) => directionOf(a, st) === bound), st, 3)}
          </div>`
      )
      .join("");

    return `
      <div class="station-card">
        <div class="station-top">
          ${lineBadge(lineId, statusByLine)}
        </div>
        <div class="station-deps work-dirs">${cols}</div>
      </div>`;
  });

  return `<div class="work-station-name"><strong>${st.name}</strong></div>${lines.join("")}`;
}

export async function updateStations() {
  try {
    const statusByLine = await fetchLineStatuses();

    const rendered = await Promise.all(
      CONFIG.stations.map(async (st) => {
        const arrivals = await fetchStationArrivals(st.naptanIds);
        const tab = st.tab === "work" ? "work" : "home";
        const html =
          tab === "work"
            ? renderWorkStation(st, arrivals, statusByLine)
            : renderHomeStation(st, arrivals, statusByLine);
        return { tab, html };
      })
    );

    const byTab = (tab) => rendered.filter((r) => r.tab === tab).map((r) => r.html).join("");
    setHtml("stationsHome", byTab("home") || renderMutedRow("No home stations configured"));
    setHtml("stationsWork", byTab("work") || renderMutedRow("No work stations configured"));
  } catch (err) {
    const msg = renderMutedRow(`Station feed error: ${err.message}`);
    setHtml("stationsHome", msg);
    setHtml("stationsWork", msg);
  }
}

// Wires up every tab bar on the page (Train / Bus, and E7 / W1 / TN17). Each bar only switches its own panels,
// except the area bar, which switches trains and buses together.
export function initStationTabs() {
  const bars = Array.from(document.querySelectorAll('.tabs[role="tablist"]'));
  bars.forEach((bar) => {
    const tabs = Array.from(bar.querySelectorAll(".tab"));
    const select = (name) => {
      tabs.forEach((t) => {
        const active = t.dataset.tab === name;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
        document.getElementById(t.getAttribute("aria-controls")).hidden = !active;
      });
      // The area bar (E7 / W1 / TN17) also switches every other panel tagged with an area, e.g. buses.
      if (bar.hasAttribute("data-switches-area")) {
        document.querySelectorAll("[data-area]").forEach((el) => (el.hidden = el.dataset.area !== name));
      }
    };
    tabs.forEach((t) => t.addEventListener("click", () => select(t.dataset.tab)));
    // Open on given tabs with a URL hash, e.g. index.html#tn17, #bus or #tn17,bus.
    const wanted = location.hash.slice(1).toLowerCase().split(",");
    const fromHash = tabs.find((t) => wanted.includes(t.dataset.tab));
    if (fromHash) select(fromHash.dataset.tab);
  });
}
