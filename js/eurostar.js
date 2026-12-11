import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow, DELAY_THRESHOLD_MIN } from "./dom.js";
import { flapSlot, fillFlapSlots } from "./split-flap.js";

const EUROSTAR_YELLOW = "#ffde00";
const MAX_ROWS = 8;

const londonTime = (iso) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "--:--";

// Split-flap boards are narrow: "Paris Nord" -> "Paris", "Brussels Midi" -> "Brussels".
const boardPlace = (place = "") =>
  place
    .split(" & ")
    .map((p) => p.replace(/\s+(Gare du Nord|Nord|Midi|Zuid|Centraal|Centrale|Central|Hbf)$/i, ""))
    .join(" & ");

// The Expected column, like the TN17 boards: ON TIME, EXP 17:52, DELAYED, CANCELLED, or
// DEPARTED / ARRIVED once the train has gone.
function expectedOf(call, done) {
  if (call.cancelled) return { text: "CANCELLED", cls: "is-bad" };
  const delayed = call.lateMins !== null && call.lateMins >= DELAY_THRESHOLD_MIN;
  if (call.done) return { text: done, cls: "is-dim" };
  if (delayed) return { text: `EXP ${londonTime(call.expected)}`, cls: "is-late" };
  return call.expected ? { text: "ON TIME", cls: "is-ok" } : { text: "SCHEDULED", cls: "" };
}

function renderColumn(id, title, calls, placeLabel, done) {
  // Departed / arrived trains drop off once the next ones are on the board.
  const upcoming = calls.filter((c) => !c.done);
  const shown = (upcoming.length >= MAX_ROWS ? upcoming : calls.slice(-Math.max(MAX_ROWS, upcoming.length))).slice(0, MAX_ROWS);
  const fields = [
    { key: "time", label: "Time", width: 5 },
    { key: "place", label: placeLabel, width: 10 },
    { key: "expected", label: "Expected", width: 9 }
  ];
  const rows = shown.map((c) => {
    const expected = expectedOf(c, done);
    return {
      values: { time: londonTime(c.scheduled), place: boardPlace(c.place), expected: expected.text },
      classes: { place: c.cancelled || c.done ? "is-dim" : "", expected: expected.cls }
    };
  });
  const board = flapSlot(id, { rows: MAX_ROWS, fields }, rows);
  const empty = shown.length ? "" : `<div class="muted station-no-deps">None in the next few hours</div>`;
  return `<div class="dir-col"><div class="dir-heading">${title}</div>${board}${empty}</div>`;
}

export async function updateEurostar() {
  const { name, code, operator } = CONFIG.eurostar;
  try {
    const res = await fetch(`/api/eurostar?code=${encodeURIComponent(code)}&operator=${encodeURIComponent(operator)}`);
    if (res.status === 404) throw new Error("restart the server to load /api/eurostar");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `status ${res.status}`);
    const updated = `Updated ${londonTime(data.updatedAt)}${data.stale ? " (Realtime Trains unreachable, showing last board)" : ""}`;
    setHtml(
      "eurostarBoard",
      `<div class="station-card">
        <div class="station-top">
          <strong>${name}</strong>
          <div class="station-badges"><span class="tfl-line-badge" style="background:${EUROSTAR_YELLOW};color:#0b0f17;">Eurostar</span></div>
        </div>
        <div class="station-deps work-dirs">
          ${renderColumn("es|departures", "Departures", data.departures || [], "To", "DEPARTED")}
          ${renderColumn("es|arrivals", "Arrivals", data.arrivals || [], "From", "ARRIVED")}
        </div>
        <div class="muted">${updated}</div>
      </div>`
    );
    fillFlapSlots(document.getElementById("eurostarBoard"));
  } catch (err) {
    setHtml("eurostarBoard", renderMutedRow(err.message));
  }
}
