import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow, delayTag, DELAY_THRESHOLD_MIN } from "./dom.js";

const EUROSTAR_YELLOW = "#ffde00";
const MAX_ROWS = 8;

const londonTime = (iso) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "--:--";

function renderStatus(call, verb) {
  if (call.cancelled) return `<span class="dep-status is-bad">Cancelled</span>`;
  const delayed = call.lateMins !== null && call.lateMins >= DELAY_THRESHOLD_MIN;
  if (call.done) return `<span class="muted">${verb} ${londonTime(call.expected)}</span>${delayed ? ` ${delayTag(call.lateMins)}` : ""}`;
  if (delayed) return `${delayTag(call.lateMins)}<span class="dep-status is-late">${londonTime(call.expected)}</span>`;
  return `<span class="muted">${call.expected ? "On time" : "Scheduled"}</span>`;
}

function renderColumn(title, calls, verb) {
  // Departed / arrived trains drop off once the next ones are on the board.
  const upcoming = calls.filter((c) => !c.done);
  const shown = (upcoming.length >= MAX_ROWS ? upcoming : calls.slice(-Math.max(MAX_ROWS, upcoming.length))).slice(0, MAX_ROWS);
  const rows = shown.length
    ? shown
        .map((c) => {
          const delayed = !c.cancelled && c.lateMins !== null && c.lateMins >= DELAY_THRESHOLD_MIN;
          return `
            <div class="dep-item${c.cancelled ? " is-cancelled" : ""}${delayed ? " is-delayed" : ""}">
              <span class="dep-dot" style="background:${EUROSTAR_YELLOW};"></span>
              <span class="dep-time es-time">${londonTime(c.scheduled)}</span>
              <span class="dep-dest">${c.place}${c.platform ? ` <span class="muted">· Plat ${c.platform}</span>` : ""}</span>
              <span class="dep-time">${renderStatus(c, verb)}</span>
            </div>`;
        })
        .join("")
    : `<div class="muted station-no-deps">None in the next few hours</div>`;
  return `<div class="dir-col"><div class="dir-heading">${title}</div>${rows}</div>`;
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
          <div class="station-lines"><span class="tfl-line-badge" style="background:${EUROSTAR_YELLOW};color:#0b0f17;">Eurostar</span></div>
        </div>
        <div class="station-deps work-dirs">
          ${renderColumn("Departures", data.departures || [], "Left")}
          ${renderColumn("Arrivals", data.arrivals || [], "Arrived")}
        </div>
        <div class="muted">${updated}</div>
      </div>`
    );
  } catch (err) {
    setHtml("eurostarBoard", renderMutedRow(err.message));
  }
}
