import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow, minutesLate, DELAY_THRESHOLD_MIN } from "./dom.js";
import { flapSlot, fillFlapSlots } from "./split-flap.js";
import { renderStationTabs, bindStationTabs } from "./station-tabs.js";

const SOUTHEASTERN = "#389cff";

// Late by DELAY_THRESHOLD_MIN or more, or flagged "Delayed" by National Rail with no estimate yet.
function delayOf(svc) {
  if (svc.cancelled) return null;
  if (/delayed/i.test(svc.etd || "")) return { mins: null };
  const late = minutesLate(svc.std, svc.etd);
  return late !== null && late >= DELAY_THRESHOLD_MIN ? { mins: late } : null;
}

// The Expected column, as on a station board: ON TIME, EXP 17:52, DELAYED or CANCELLED.
function expectedOf(svc, delay) {
  if (svc.cancelled) return { text: "CANCELLED", cls: "is-bad" };
  if (delay && delay.mins === null) return { text: "DELAYED", cls: "is-late" };
  if (delay) return { text: `EXP ${svc.etd}`, cls: "is-late" };
  if (/on time/i.test(svc.etd || "") || /^\d{2}:\d{2}$/.test(svc.etd || "")) return { text: "ON TIME", cls: "is-ok" };
  return { text: String(svc.etd || "").toUpperCase(), cls: "" };
}

// "London Charing Cross" -> "Charing Cross": saves room now the boards are half width.
// London Bridge keeps its name, as "Bridge" alone would make no sense.
const shortName = (name = "") => (/^London Bridge/.test(name) ? name : name.replace(/^London /, ""));
// Split-flap boards are narrow, so use the abbreviations real station boards use.
const boardName = (name = "") =>
  shortName(name).replace(/Charing Cross/, "Charing X").replace(/ Street\b/, " St").replace(/London Bridge/, "London Bdg");

const NR_ROWS_DEFAULT = 8;

// A serviceID is the train's number plus the station's code ("11542808CHRX____",
// "11542808LNDNBDE_"), so the number alone identifies the same train at each London station.
const trainKey = (id) => (id ? id.replace(/[A-Z_]+$/, "") : null);

// Where each area's boards go. TN17's sit side by side (half width); E7 and W1 have one station per
// tab.
const AREA_PANELS = { home: "railHome", work: "railWork", tn17: "railTn17" };
const SIDE_BY_SIDE = new Set(["tn17"]);
Object.entries(AREA_PANELS).forEach(([area, id]) => SIDE_BY_SIDE.has(area) || bindStationTabs(id));

const londonTime = (iso) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "--:--";

// Laid out like the Eurostar board: a half-width Departures board of 8 rows, then when it was
// updated. TN17's boards already sit side by side, so theirs fill their own half.
function renderStation(st, data) {
  const limit = st.limit || NR_ROWS_DEFAULT;
  // The London (All) board lists trains by the London station they leave from.
  const merged = Array.isArray(st.crs);
  const fields = [
    { key: "time", label: "Time", width: 5 },
    { key: "place", label: merged ? "From" : "To", width: 10 },
    { key: "expected", label: "Expected", width: 9 }
  ];
  const rows = data.services.slice(0, limit).map((svc) => {
    const expected = expectedOf(svc, delayOf(svc));
    return {
      values: { time: svc.std, place: boardName(svc.from || svc.destination), expected: expected.text },
      classes: { place: svc.cancelled ? "is-dim" : "", expected: expected.cls }
    };
  });
  const id = `nr|${[].concat(st.crs).join(",")}|${st.filterCrs || ""}`;
  const board = flapSlot(id, { rows: limit, fields }, rows);
  const empty = data.services.length ? "" : `<div class="muted station-no-deps">None in the next couple of hours</div>`;

  const operators = [...new Set(data.services.map((s) => s.operator).filter(Boolean))];
  const badges = (operators.length ? operators : ["National Rail"])
    .map((op) => `<span class="tfl-line-badge" style="background:${SOUTHEASTERN};color:#ffffff;">${op}</span>`)
    .join("");
  const messages = data.messages.map((msg) => `<div class="nr-message">${msg}</div>`).join("");
  const updated = `Updated ${londonTime(data.fetchedAt)}${data.stale ? " (National Rail unreachable, showing last board)" : ""}`;
  const single = SIDE_BY_SIDE.has(st.tab) ? " is-single" : "";

  return `
    <div class="station-card">
      <div class="station-top">
        <strong>${st.name}</strong>
        <div class="station-badges">${badges}</div>
      </div>
      ${messages}
      <div class="station-deps work-dirs${single}">
        <div class="dir-col"><div class="dir-heading">${st.heading || "Departures"}</div>${board}${empty}</div>
      </div>
      <div class="muted">${updated}</div>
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
  return {
    services,
    messages: [...new Set(ok.flatMap((b) => b.messages || []))],
    // The oldest of the boards, so "Updated" never claims to be fresher than it is.
    fetchedAt: ok.map((b) => b.fetchedAt).filter(Boolean).sort()[0] || null,
    stale: ok.some((b) => b.stale) || ok.length < boards.length
  };
}

export async function updateNationalRail() {
  const stations = CONFIG.nationalRailStations;
  if (!stations.length) return;

  const cards = await Promise.all(
    stations.map(async (st) => {
      try {
        const data = Array.isArray(st.crs) ? await fetchMergedBoard(st) : await fetchBoard(st.crs, st);
        return { st, html: renderStation(st, data) };
      } catch (err) {
        return { st, html: `<div class="station-card"><strong>${st.name}</strong>${renderMutedRow(err.message)}</div>` };
      }
    })
  );
  Object.entries(AREA_PANELS).forEach(([area, id]) => {
    const own = cards.filter((c) => c.st.tab === area);
    if (!own.length) {
      setHtml(id, renderMutedRow("No National Rail stations configured"));
      return;
    }
    if (SIDE_BY_SIDE.has(area)) {
      // Two or more boards sit side by side, each taking an equal share of the width.
      setHtml(id, own.length > 1 ? `<div class="nr-columns">${own.map((c) => c.html).join("")}</div>` : own[0].html);
    } else {
      setHtml(id, renderStationTabs(id, own.map((c) => ({ name: c.st.name, html: c.html }))));
    }
    fillFlapSlots(document.getElementById(id));
  });
}
