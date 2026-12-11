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

// Every TfL rail line (tube, DLR, Elizabeth line, Overground, Tram, Cable Car), plus river boats
// for the Clippers badges, with its status.
async function fetchLineStatuses() {
  const res = await fetch(
    `https://api.tfl.gov.uk/Line/Mode/tube,dlr,elizabeth-line,overground,tram,cable-car,river-bus/Status${tflAuthQuery()}`
  );
  if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
  return res.json();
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
const SEVERE_STATUS = /severe|suspended|closure|closed for|not running|no service/i;
const NORMAL_STATUS = /^(good service|no issues|service closed)$/i;

function statusClass(status) {
  if (!status || NORMAL_STATUS.test(status)) return "";
  return SEVERE_STATUS.test(status) ? " is-severe" : " is-delayed";
}

// A line can have several statuses at once (e.g. Minor Delays and Severe Delays on different
// stretches). Colours follow the worst of them.
function worstStatus(statuses = []) {
  const names = statuses.map((st) => st.statusSeverityDescription).filter(Boolean);
  return names.find((n) => statusClass(n) === " is-severe") || names.find((n) => statusClass(n)) || names[0] || "Good Service";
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

  // River boats: TfL's inbound boats head west (Battersea, Putney), outbound east (Greenwich, Barking).
  if (arrival.modeName === "river-bus") return arrival.direction === "inbound" ? "Westbound" : "Eastbound";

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
  // Every boat stop is a pier, so "Putney Pier" reads as "Putney".
  if (arrival.modeName === "river-bus") return dest.replace(/\s+Pier$/i, "");
  return baseName(dest);
}

// Each direction is a dot-matrix panel like a Tube platform display: numbered trains, destination
// and minutes. A small block in the line's colour tells the lines apart where several share a list.
function renderDepartureList(arrivals, station, limit) {
  const rows = arrivals.slice(0, limit).map((dep, i) => {
    const style = getLineStyle(dep.lineId);
    // Near-black lines (Northern) get their outline colour so the block shows on the black panel.
    const outline = style.border ? `box-shadow: inset 0 0 0 1px ${style.border};` : "";
    return `
      <div class="dmx-row">
        <span class="dmx-n">${i + 1}</span>
        <span class="dmx-line" style="background:${style.bg};${outline}"></span>
        <span class="dmx-dest">${cleanDestination(dep, station)}</span>
        <span class="dmx-time">${formatMinutesUntil(dep.timeToStation)}</span>
      </div>`;
  });
  return `<div class="dmx">${rows.join("") || `<div class="dmx-empty">No trains</div>`}</div>`;
}

// Each line split into its two directions, side by side.
const DIRECTION_PAIRS = [
  ["Northbound", "Southbound"],
  ["Eastbound", "Westbound"]
];

function renderStation(st, arrivals, statusByLine) {
  if (st.clippers) return renderCombined(st, arrivals, statusByLine);
  const lines = st.modes.map((lineId) => {
    const lineArrivals = arrivals.filter((a) => a.lineId === lineId);
    const bounds = lineArrivals.map((a) => directionOf(a, st));
    const pair = DIRECTION_PAIRS.find((p) => bounds.some((b) => p.includes(b))) || DIRECTION_PAIRS[1];
    const cols = pair
      .map(
        (bound) => `
          <div class="dir-col">
            <div class="dir-heading">${bound}</div>
            ${renderDepartureList(lineArrivals.filter((a) => directionOf(a, st) === bound), st, st.limit || 3)}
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

  return lines.join("");
}

// Every route together in one card, split Eastbound | Westbound (the Clippers pier).
function renderCombined(st, arrivals, statusByLine) {
  const bounds = st.bounds || ["Eastbound", "Westbound"];
  const cols = bounds
    .map(
      (bound) => `
        <div class="dir-col">
          <div class="dir-heading">${bound}</div>
          ${renderDepartureList(arrivals.filter((a) => directionOf(a, st) === bound), st, st.limit || 3)}
        </div>`
    )
    .join("");
  return `
    <div class="station-card">
      <div class="station-top">
        <strong>${st.label || st.name}</strong>
        <div class="station-badges">${st.modes.map((id) => lineBadge(id, statusByLine)).join("")}</div>
      </div>
      <div class="station-deps work-dirs${bounds.length === 1 ? " is-single" : ""}">${cols}</div>
    </div>`;
}

// The Line Status tab (on the Transport card, E7 and W1): every TfL line. Disrupted lines come first, full width with the reason
// (severe before delays, then TfL's order: tube, then the other modes). Lines running normally
// follow in two columns.
const MODE_ORDER = ["tube", "elizabeth-line", "dlr", "overground", "tram", "cable-car"];
const DISRUPTION_ORDER = [" is-severe", " is-delayed"];

function lineStatusRow(line, cls) {
  const style = getLineStyle(line.id);
  const statuses = line.lineStatuses || [];
  const text = [...new Set(statuses.map((st) => st.statusSeverityDescription))].join(", ") || "Good Service";
  // Reasons start with the line's name ("Central Line: Severe delays..."), which the badge already shows.
  const reasons = cls
    ? [...new Set(statuses.map((st) => st.reason).filter(Boolean))].map((r) => r.replace(/^[^:]{1,40}:\s*/, ""))
    : [];
  const outline = style.border ? `box-shadow: inset 0 0 0 1px ${style.border};` : "";
  return `
    <div class="ls-row${cls}">
      <span class="ls-name" style="background:${style.bg};color:${style.fg};${outline}">${style.name}</span>
      <div class="ls-body">
        <span class="ls-status">${text}</span>
        ${reasons.map((r) => `<div class="ls-reason">${r}</div>`).join("")}
      </div>
    </div>`;
}

function renderLineStatus(lines) {
  const rows = lines
    .filter((line) => MODE_ORDER.includes(line.modeName)) // river boats only appear on the Clippers tab
    .sort((a, b) => MODE_ORDER.indexOf(a.modeName) - MODE_ORDER.indexOf(b.modeName))
    .map((line) => ({ line, cls: statusClass(worstStatus(line.lineStatuses)) }));
  const disrupted = rows
    .filter((r) => r.cls)
    .sort((a, b) => DISRUPTION_ORDER.indexOf(a.cls) - DISRUPTION_ORDER.indexOf(b.cls));
  const normal = rows.filter((r) => !r.cls);
  const list = (items) => items.map((r) => lineStatusRow(r.line, r.cls)).join("");
  return `
    <div class="line-status">
      ${disrupted.length ? `<div class="ls-disrupted">${list(disrupted)}</div>` : ""}
      ${normal.length ? `<div class="ls-normal">${list(normal)}</div>` : ""}
    </div>`;
}

// One tab per station in each area; the board shows the selected station. The choice is kept
// across refreshes, which redraw the tabs every minute.
const AREA_PANELS = { home: "stationsHome", work: "stationsWork" };
const selectedStation = { home: null, work: null };

function renderStationTabs(area, stations) {
  const names = stations.map((s) => s.st.name);
  const selected = names.includes(selectedStation[area]) ? selectedStation[area] : names[0];
  const tabs = names
    .map((name) => {
      const active = name === selected;
      return `<button class="tab${active ? " is-active" : ""}" role="tab" aria-selected="${active}" data-station="${name}">${name}</button>`;
    })
    .join("");
  const panels = stations
    .map(({ st, html }) => `<div class="station-panel" data-station="${st.name}"${st.name === selected ? "" : " hidden"}>${html}</div>`)
    .join("");
  return `<div class="tabs station-tabs" role="tablist" aria-label="Stations">${tabs}</div>${panels}`;
}

Object.entries(AREA_PANELS).forEach(([area, id]) => {
  const el = document.getElementById(id);
  el.addEventListener("click", (e) => {
    const tab = e.target.closest(".station-tabs .tab");
    if (!tab) return;
    selectedStation[area] = tab.dataset.station;
    el.querySelectorAll(".station-tabs .tab").forEach((t) => {
      const active = t === tab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-selected", String(active));
    });
    el.querySelectorAll(".station-panel").forEach((p) => (p.hidden = p.dataset.station !== tab.dataset.station));
  });
});

export async function updateStations() {
  try {
    const lines = await fetchLineStatuses();
    const statusByLine = new Map(lines.map((l) => [l.id, worstStatus(l.lineStatuses)]));
    setHtml("lineStatusBoard", renderLineStatus(lines));

    const rendered = await Promise.all(
      CONFIG.stations.map(async (st) => ({
        st,
        area: st.tab === "work" ? "work" : "home",
        html: renderStation(st, await fetchStationArrivals(st.naptanIds), statusByLine)
      }))
    );

    const clippers = (area) => rendered.filter((r) => r.st.clippers && r.area === area).map((r) => r.html).join("");
    setHtml("clippersHome", clippers("home"));
    setHtml("clippersWork", clippers("work"));
    Object.entries(AREA_PANELS).forEach(([area, id]) => {
      const stations = rendered.filter((r) => r.area === area && !r.st.clippers);
      setHtml(id, stations.length ? renderStationTabs(area, stations) : renderMutedRow("No stations configured"));
    });
  } catch (err) {
    const msg = renderMutedRow(`Station feed error: ${err.message}`);
    setHtml("stationsHome", msg);
    setHtml("stationsWork", msg);
    setHtml("lineStatusBoard", msg);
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
        // data-area can list several areas, e.g. "home work" for the Clippers tab.
        document.querySelectorAll("[data-area]").forEach((el) => (el.hidden = !el.dataset.area.split(" ").includes(name)));
        // A mode tab that doesn't exist in this area (Line Status and Clippers on TN17) falls back to that bar's first tab.
        document.querySelectorAll(".tabs .tab.is-active[hidden]").forEach((t) => t.closest(".tabs").querySelector(".tab:not([hidden])").click());
      }
    };
    tabs.forEach((t) => t.addEventListener("click", () => select(t.dataset.tab)));
    // Open on given tabs with a URL hash, e.g. index.html#tn17, #bus or #tn17,bus.
    const wanted = location.hash.slice(1).toLowerCase().split(",");
    const fromHash = tabs.find((t) => wanted.includes(t.dataset.tab));
    if (fromHash) select(fromHash.dataset.tab);
  });
}
