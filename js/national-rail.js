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
// London Bridge keeps its name, as "Bridge" alone would make no sense.
const shortName = (name = "") => (/^London Bridge/.test(name) ? name : name.replace(/^London /, ""));

// A serviceID is the train's number plus the station's code ("11542808CHRX____",
// "11542808LNDNBDE_"), so the number alone identifies the same train at each London station.
const trainKey = (id) => (id ? id.replace(/[A-Z_]+$/, "") : null);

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
              <span class="dep-dest">${svc.from ? `${shortName(svc.from)} <span class="muted">→ ${shortName(svc.destination)}</span>` : shortName(svc.destination)}${svc.platform ? ` <span class="muted">· Plat ${svc.platform}</span>` : ""}</span>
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

async function fetchBoard(crs, st) {
  const query = new URLSearchParams({ crs, rows: String(st.limit || 8) });
  if (st.filterCrs) {
    query.set("filterCrs", st.filterCrs);
    query.set("filterType", st.filterType || "to");
  }
  const res = await fetch(`/api/national-rail?${query}`);
  if (res.status === 404) throw new Error("restart the server to load /api/national-rail");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `status ${res.status}`);
  return data;
}

// Minutes past midnight of the expected (or scheduled) time, for sorting merged boards.
function sortKey(svc) {
  const time = /^\d{2}:\d{2}$/.test(svc.etd || "") ? svc.etd : svc.std || "99:99";
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  const mins = h * 60 + m;
  // A train after midnight sorts after one just before it.
  return mins < now.getHours() * 60 + now.getMinutes() - 360 ? mins + 1440 : mins;
}

// Several stations (e.g. London (All)) merged into one board. A train that calls at more than
// one of them is kept once, at the first station in the list, so list them in calling order.
async function fetchMergedBoard(st) {
  const boards = await Promise.all(st.crs.map((crs) => fetchBoard(crs, st).catch((err) => ({ err }))));
  const ok = boards.filter((b) => !b.err);
  if (!ok.length) throw boards[0].err;
  const seen = new Set();
  const services = [];
  ok.forEach((board) => {
    board.services.forEach((svc) => {
      const key = trainKey(svc.id);
      if (key && seen.has(key)) return;
      if (key) seen.add(key);
      services.push({ ...svc, from: board.station || "" });
    });
  });
  services.sort((a, b) => sortKey(a) - sortKey(b));
  return { services, messages: [...new Set(ok.flatMap((b) => b.messages || []))] };
}

export async function updateNationalRail() {
  const stations = CONFIG.nationalRailStations;
  if (!stations.length) return;

  const cards = await Promise.all(
    stations.map(async (st) => {
      try {
        const data = Array.isArray(st.crs) ? await fetchMergedBoard(st) : await fetchBoard(st.crs, st);
        return renderStation(st, data);
      } catch (err) {
        return `<div class="station-card"><strong>${st.name}</strong>${renderMutedRow(err.message)}</div>`;
      }
    })
  );
  // Two or more stations sit side by side, each taking an equal share of the width.
  setHtml("stationsTn17", cards.length > 1 ? `<div class="nr-columns">${cards.join("")}</div>` : cards.join(""));
}
