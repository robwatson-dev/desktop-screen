import { setHtml, renderMutedRow } from "./dom.js";

// Top 4 = Champions League, bottom 3 = relegation.
function zoneClass(position, total) {
  if (position <= 4) return " is-ucl";
  if (position > total - 3) return " is-relegation";
  return "";
}

export async function updatePremierLeague() {
  try {
    const res = await fetch("/api/premier-league");
    if (res.status === 404) throw new Error("restart the server to load /api/premier-league");
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.table?.length) throw new Error(data.error || `status ${res.status}`);

    const total = data.table.length;
    const rows = data.table
      .map(
        (t) => `
          <tr class="league-row${zoneClass(t.position, total)}">
            <td class="league-pos">${t.position}</td>
            <td class="league-team">${t.team}</td>
            <td>${t.played}</td>
            <td>${t.goalDifference}</td>
            <td class="league-pts">${t.points}</td>
          </tr>`
      )
      .join("");

    setHtml(
      "leagueTable",
      `<table class="league-table">
        <thead><tr><th>#</th><th class="league-team">Team</th><th>P</th><th>GD</th><th>Pts</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`
    );
  } catch (err) {
    setHtml("leagueTable", renderMutedRow(`Table unavailable: ${err.message}`));
  }
}

const kickoffTime = (iso) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const kickoffDay = (iso) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" }).format(
    new Date(iso)
  );

// Score while live or finished, otherwise the London kick-off time.
function matchStatus(m) {
  if (m.state === "pre") return `<span class="match-ko">${kickoffTime(m.kickoff)}</span>`;
  const score = `${m.home.score ?? 0}–${m.away.score ?? 0}`;
  const live = m.state === "in";
  return `<span class="match-score${live ? " is-live" : ""}">${score}</span><span class="match-detail">${live ? m.detail : "FT"}</span>`;
}

function renderLiverpool(matches, liverpoolId) {
  if (!matches) return renderMutedRow("Liverpool fixtures unavailable");
  if (!matches.length) return renderMutedRow("No upcoming fixtures");
  return matches
    .map((m) => {
      const home = m.home.id === liverpoolId;
      const opponent = home ? m.away.team : m.home.team;
      const when = m.state === "pre" ? `${kickoffDay(m.kickoff)} ${kickoffTime(m.kickoff)}` : matchStatus(m);
      return `
        <div class="match-row">
          <span class="match-comp">${m.competition}</span>
          <span class="match-teams">${opponent} <span class="muted">(${home ? "H" : "A"})</span></span>
          <span class="match-when">${when}</span>
        </div>`;
    })
    .join("");
}

function renderGroups(groups, liverpoolId) {
  return groups
    .map((g) => {
      const rows = g.error
        ? renderMutedRow("Unavailable")
        : g.matches
            .map((m) => {
              const isLfc = m.home.id === liverpoolId || m.away.id === liverpoolId;
              return `
                <div class="match-row${isLfc ? " is-lfc" : ""}">
                  <span class="match-teams">${m.home.team} v ${m.away.team}</span>
                  <span class="match-when">${matchStatus(m)}</span>
                </div>`;
            })
            .join("");
      return `<div class="match-group"><div class="match-group-title">${g.competition}</div>${rows}</div>`;
    })
    .join("");
}

function renderDays(days, liverpoolId) {
  return days
    .map((day) => {
      const body = day.groups.length
        ? renderGroups(day.groups, liverpoolId)
        : renderMutedRow("No games in these competitions");
      return `<div class="match-day"><div class="football-heading">${day.label}</div>${body}</div>`;
    })
    .join("");
}

// The panel can't scroll, so drop matches from the bottom (tomorrow's first) until the list fits,
// then say how many are hidden.
// Re-runs whenever the space changes (window resize, full screen, the table above loading).
function fitMatches() {
  const box = document.getElementById("dayMatches");
  if (!box) return;
  box.querySelectorAll("[hidden]").forEach((el) => (el.hidden = false));
  box.querySelector(".match-more")?.remove();

  const rows = Array.from(box.querySelectorAll(".match-row"));
  let hidden = 0;
  while (box.scrollHeight > box.clientHeight + 1 && hidden < rows.length) {
    const row = rows[rows.length - 1 - hidden];
    row.hidden = true;
    hidden += 1;
    // Drop a competition heading left with no visible matches.
    const group = row.closest(".match-group");
    if (group && !group.querySelector(".match-row:not([hidden])")) group.hidden = true;
    // And a day heading left with no visible competitions.
    const day = row.closest(".match-day");
    if (day && !day.querySelector(".match-group:not([hidden])")) day.hidden = true;
    if (hidden === 1) box.insertAdjacentHTML("beforeend", `<div class="match-more muted"></div>`);
    box.querySelector(".match-more").textContent = `+${hidden} more`;
  }
}

// #dayMatches is sized by the panel, not its content, so trimming rows never retriggers this.
const matchesBox = typeof document !== "undefined" && document.getElementById("dayMatches");
if (matchesBox && "ResizeObserver" in window) new ResizeObserver(() => fitMatches()).observe(matchesBox);

export async function updateFixtures() {
  try {
    const res = await fetch("/api/fixtures");
    if (res.status === 404) throw new Error("restart the server to load /api/fixtures");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `status ${res.status}`);
    setHtml("liverpoolFixtures", renderLiverpool(data.liverpool, data.liverpoolId));
    setHtml("dayMatches", renderDays(data.days || [], data.liverpoolId));
    // Measure once the panel is laid out (it may be hidden behind another panel, which still has size).
    requestAnimationFrame(fitMatches);
  } catch (err) {
    setHtml("liverpoolFixtures", renderMutedRow(`Fixtures unavailable: ${err.message}`));
    setHtml("dayMatches", "");
  }
}
