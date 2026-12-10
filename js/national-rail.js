import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow, formatMinutesUntil, minutesUntil, minutesLate, delayTag, DELAY_THRESHOLD_MIN } from "./dom.js";

const SOUTHEASTERN = "#389cff";

// Late by DELAY_THRESHOLD_MIN or more, or flagged "Delayed" by National Rail with no estimate yet.
function delayOf(svc) {
  if (svc.cancelled) return null;
  if (/delayed/i.test(svc.etd || "")) return { mins: null };
  const late = minutesLate(svc.std, svc.etd);
  return late !== null && late >= DELAY_THRESHOLD_MIN ? { mins: late } : null;
}

// "12 min (17:52)" like the TfL rows, using the expected time when the train is running late.
function renderTime(svc, delay) {
  if (svc.cancelled) return `<span class="dep-status is-bad">Cancelled</span> <span class="muted">(${svc.std})</span>`;
  if (delay && delay.mins === null) return `${delayTag()} <span class="muted">(${svc.std})</span>`;
  const expected = /^\d{2}:\d{2}$/.test(svc.etd || "") ? svc.etd : svc.std;
  const mins = minutesUntil(expected);
  const when = mins === null ? "" : `${formatMinutesUntil(Math.max(0, mins) * 60)} `;
  if (delay) {
    return `${delayTag(delay.mins)} ${when}<span class="muted">(<s>${svc.std}</s> <span class="dep-status is-late">${expected}</span>)</span>`;
  }
  return `${when}<span class="muted">(${svc.std})</span>`;
}

// "London Charing Cross" -> "Charing Cross": saves room now the boards are half width.
const shortName = (name = "") => name.replace(/^London /, "");

function renderStation(st, data) {
  const rows = data.services.length
    ? data.services
        .slice(0, st.limit || 8)
        .map(
          (svc) => {
            const delay = delayOf(svc);
            return `
            <div class="dep-item${svc.cancelled ? " is-cancelled" : ""}${delay ? " is-delayed" : ""}">
              <span class="dep-dot" style="background:${SOUTHEASTERN};"></span>
              <span class="dep-dest">${shortName(svc.destination)}${svc.platform ? ` <span class="muted">· Plat ${svc.platform}</span>` : ""}</span>
              <span class="dep-time">${renderTime(svc, delay)}</span>
            </div>`;
          }
        )
        .join("")
    : `<div class="muted station-no-deps">No departures in the next couple of hours</div>`;

  const operators = [...new Set(data.services.map((s) => s.operator).filter(Boolean))];
  const badges = (operators.length ? operators : ["National Rail"])
    .map((op) => `<span class="tfl-line-badge" style="background:${SOUTHEASTERN};color:#ffffff;">${op}</span>`)
    .join("");
  const messages = data.messages.map((msg) => `<div class="nr-message">${msg}</div>`).join("");

  return `
    <div class="station-card">
      <div class="station-top">
        <strong>${st.name}</strong>
        <div class="station-lines">${badges}</div>
      </div>
      ${messages}
      <div class="dir-heading">${st.heading || "Departures"}</div>
      <div class="station-deps">${rows}</div>
    </div>`;
}

export async function updateNationalRail() {
  const stations = CONFIG.nationalRailStations;
  if (!stations.length) return;

  const cards = await Promise.all(
    stations.map(async (st) => {
      const query = new URLSearchParams({ crs: st.crs, rows: String(st.limit || 8) });
      if (st.filterCrs) {
        query.set("filterCrs", st.filterCrs);
        query.set("filterType", st.filterType || "to");
      }
      try {
        const res = await fetch(`/api/national-rail?${query}`);
        if (res.status === 404) throw new Error("restart the server to load /api/national-rail");
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `status ${res.status}`);
        return renderStation(st, data);
      } catch (err) {
        return `<div class="station-card"><strong>${st.name}</strong>${renderMutedRow(err.message)}</div>`;
      }
    })
  );
  // Two or more stations sit side by side, each taking an equal share of the width.
  setHtml("stationsTn17", cards.length > 1 ? `<div class="nr-columns">${cards.join("")}</div>` : cards.join(""));
}
