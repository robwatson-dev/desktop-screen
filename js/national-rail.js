import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow, formatMinutesUntil } from "./dom.js";

const SOUTHEASTERN = "#389cff";

// Minutes from now (London time) until "HH:MM" today, allowing for times just past midnight.
function minutesUntil(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || "");
  if (!m) return null;
  const [h, mm] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date())
    .split(":")
    .map(Number);
  let diff = Number(m[1]) * 60 + Number(m[2]) - (h * 60 + mm);
  if (diff < -720) diff += 1440;
  if (diff > 720) diff -= 1440;
  return diff;
}

// "12 min (17:52)" like the TfL rows, using the expected time when the train is running late.
function renderTime(svc) {
  if (svc.cancelled) return `<span class="dep-status is-bad">Cancelled</span> <span class="muted">(${svc.std})</span>`;
  const expected = /^\d{2}:\d{2}$/.test(svc.etd || "") ? svc.etd : svc.std;
  const mins = minutesUntil(expected);
  const when = mins === null ? "" : `${formatMinutesUntil(Math.max(0, mins) * 60)} `;
  if (expected !== svc.std) {
    return `${when}<span class="muted">(<s>${svc.std}</s> <span class="dep-status is-late">${expected}</span>)</span>`;
  }
  if (/delayed/i.test(svc.etd || "")) return `<span class="dep-status is-late">Delayed</span> <span class="muted">(${svc.std})</span>`;
  return `${when}<span class="muted">(${svc.std})</span>`;
}

function renderStation(st, data) {
  const rows = data.services.length
    ? data.services
        .slice(0, st.limit || 8)
        .map(
          (svc) => `
            <div class="dep-item${svc.cancelled ? " is-cancelled" : ""}">
              <span class="dep-dot" style="background:${SOUTHEASTERN};"></span>
              <span class="dep-dest">${svc.destination}${svc.platform ? ` <span class="muted">· Plat ${svc.platform}</span>` : ""}</span>
              <span class="dep-time">${renderTime(svc)}</span>
            </div>`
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
  setHtml("stationsTn17", cards.join(""));
}
