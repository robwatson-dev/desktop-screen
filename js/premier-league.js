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
