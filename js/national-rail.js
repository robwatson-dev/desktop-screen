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

// The board's destination column is 10 characters, so long names are abbreviated the way station
// boards do. Known stations first; anything else longer than 10 goes through the general rules.
const BOARD_WIDTH = 10;
const ABBREVIATIONS = {
  "London Bridge": "London Bdg",
  "Charing Cross": "Charing X",
  "Cannon Street": "Cannon St",
  "Liverpool Street": "Liverpl St",
  "St Pancras (Intl)": "St Pancras",
  "Ashford International": "Ashford",
  "Basingstoke": "Basingstke",
  "Birmingham New Street": "Birmingham",
  "Bristol Temple Meads": "Bristol TM",
  "Cardiff Central": "Cardiff",
  "Chessington South": "Chessingtn",
  "Clacton-on-Sea": "Clacton",
  "Didcot Parkway": "Didcot",
  "Elephant & Castle": "Elephant",
  "Harrow & Wealdstone": "Harrow",
  "Dover Priory": "Dover",
  "Glasgow Central": "Glasgow C",
  "Glasgow Queen Street": "Glasgow QS",
  "Hampton Court": "Hampton Ct",
  "Heathrow Airport T4": "LHR T4",
  "Heathrow Airport T5": "LHR T5",
  "Heathrow Terminals 2 & 3": "LHR T2&3",
  "Lincoln Central": "Lincoln",
  "Liverpool Lime Street": "Liverpool",
  "Manchester Piccadilly": "Manchester",
  "Meridian Water": "Meridian W",
  "Milton Keynes Central": "M Keynes C",
  "Peterborough": "Peterboro",
  "Portsmouth Harbour": "Portsmth H",
  "Slade Green": "Slade Grn",
  "Southend Victoria": "Southend V",
  "Strawberry Hill": "Strawberry",
  "Three Bridges": "Three Brdg",
  "Tunbridge Wells": "Tun Wells",
  "Windsor & Eton Riverside": "Windsor",
  "Windsor & Eton Central": "Windsor"
};
const RULES = [
  [/\s*\([^)]*\)/g, ""], // "Hayes (Kent)" -> "Hayes"
  [/ Street\b/, " St"],
  [/ Road\b/, " Rd"],
  [/ Junction\b/, " Jn"],
  [/ International\b/, " Intl"],
  [/ Parkway\b/, " Pkwy"],
  [/ Central\b/, " C"],
  [/ Airport\b/, ""],
  [/ Harbour\b/, " Hbr"],
  [/ Green\b/, " Grn"]
];

function abbreviate(name) {
  if (ABBREVIATIONS[name]) return ABBREVIATIONS[name];
  let out = name;
  for (const [re, to] of RULES) {
    if (out.length <= BOARD_WIDTH) break;
    out = out.replace(re, to);
  }
  return out;
}

// "London Charing Cross" -> "Charing X". A train that divides ("Weymouth & Poole", "Sandwich &
// Canterbury West") shows its first destination, as only one fits; station names that contain
// "&" (Windsor & Eton Riverside, Elephant & Castle) are kept whole.
const boardName = (name = "") => {
  if (ABBREVIATIONS[name] || /^(Windsor & Eton|Elephant & Castle|Harrow & Wealdstone)/.test(name)) return abbreviate(name);
  const first = name.split(" & ")[0];
  return abbreviate(/^London Bridge/.test(first) ? first : first.replace(/^London /, ""));
};

// Boards that share their width with another (TN17's, and grouped ones like Stratford's two).
const isNarrow = (st) => SIDE_BY_SIDE.has(st.tab) || Boolean(st.group);

// Wide boards have room for the full name (and both halves of a dividing train); TN17's narrow
// ones use the abbreviations.
const placeName = (st, name = "") =>
  isNarrow(st) ? boardName(name) : name.replace(/^London (?!Bridge)/, "").replace(/ & London (?!Bridge)/g, " & ");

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

// Laid out like the Eurostar board: a Departures board of 8 rows, then when it was updated. Tabbed
// boards (E7, W1) span the full width with the same tile size as Eurostar's half-width boards, so
// their destination column is wider (35 characters, against 10 on TN17's side-by-side boards).
const WIDE_PLACE_CHARS = 35;
function renderStation(st, data) {
  const limit = st.limit || NR_ROWS_DEFAULT;
  // The London (All) board lists trains by the London station they leave from.
  const merged = Array.isArray(st.crs);
  const fields = [
    { key: "time", label: "Time", width: 5 },
    { key: "place", label: merged ? "From" : "To", width: isNarrow(st) ? BOARD_WIDTH : WIDE_PLACE_CHARS },
    { key: "expected", label: "Expected", width: 9 }
  ];
  const rows = data.services.slice(0, limit).map((svc) => {
    const expected = expectedOf(svc, delayOf(svc));
    return {
      values: { time: svc.std, place: placeName(st, svc.from || svc.destination), expected: expected.text },
      classes: { place: svc.cancelled ? "is-dim" : "", expected: expected.cls }
    };
  });
  const id = `nr|${st.name}`;
  const board = flapSlot(id, { rows: limit, fields }, rows);
  const empty = data.services.length ? "" : `<div class="muted station-no-deps">None in the next couple of hours</div>`;

  const operators = [...new Set(data.services.map((s) => s.operator).filter(Boolean))];
  const badges = (operators.length ? operators : ["National Rail"])
    .map((op) => `<span class="tfl-line-badge" style="background:${SOUTHEASTERN};color:#ffffff;">${op}</span>`)
    .join("");
  const messages = data.messages.map((msg) => `<div class="nr-message">${msg}</div>`).join("");
  const updated = `Updated ${londonTime(data.fetchedAt)}${data.stale ? " (National Rail unreachable, showing last board)" : ""}`;
  return `
    <div class="station-card">
      <div class="station-top">
        <strong>${st.name}</strong>
        <div class="station-badges">${badges}</div>
      </div>
      ${messages}
      <div class="station-deps work-dirs is-single">
        <div class="dir-col"><div class="dir-heading">${st.heading || "Departures"}</div>${board}${empty}</div>
      </div>
      <div class="muted">${updated}</div>
    </div>`;
}

// Every board asks for the next two hours or so of trains, then keeps the ones it wants (some
// operators are left out, and split boards keep one direction). Boards on the same station make the
// same request, which the server answers from its cache.
const SPLIT_ROWS = 40;
const ALWAYS_EXCLUDED = ["London Overground"];

async function fetchBoard(crs, st) {
  const query = new URLSearchParams({ crs, rows: String(SPLIT_ROWS) });
  if (st.filterCrs) {
    query.set("filterCrs", st.filterCrs);
    query.set("filterType", st.filterType || "to");
  }
  const res = await fetch(`/api/national-rail?${query}`);
  if (res.status === 404) throw new Error("restart the server to load /api/national-rail");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `status ${res.status}`);
  // Leave out trains shown on the Tube tab: the Overground everywhere, plus a board's own
  // excludeOperators (the Elizabeth line at Stratford and Paddington).
  const excluded = [...ALWAYS_EXCLUDED, ...(st.excludeOperators || [])];
  let services = data.services.filter((svc) => !excluded.includes(svc.operator));
  if (st.callsAt) {
    if (services.length && !services.some((svc) => svc.calling)) throw new Error("restart the server to split this board");
    services = services.filter((svc) => (svc.calling || []).some((c) => st.callsAt.includes(c)));
  }
  return { ...data, services };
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
      // Boards with the same group share a tab, side by side; the rest get a tab each.
      const tabs = [];
      own.forEach((c) => {
        const name = c.st.group || c.st.name;
        const tab = tabs.find((t) => t.name === name);
        if (tab) tab.cards.push(c.html);
        else tabs.push({ name, cards: [c.html] });
      });
      setHtml(
        id,
        renderStationTabs(
          id,
          tabs.map((t) => ({ name: t.name, html: t.cards.length > 1 ? `<div class="nr-columns">${t.cards.join("")}</div>` : t.cards[0] }))
        )
      );
    }
    fillFlapSlots(document.getElementById(id));
  });
}
