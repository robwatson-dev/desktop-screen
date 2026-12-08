import { CONFIG, tflAuthQuery } from "./config.js";
import { setHtml } from "./dom.js";

export async function updateStations() {
  try {
    const res = await fetch(
      `https://api.tfl.gov.uk/Line/Mode/tube,overground,dlr,elizabeth-line/Status${tflAuthQuery()}`
    );
    const lines = await res.json();
    const statusByLine = new Map(
      lines.map((l) => [l.id, l.lineStatuses?.[0]?.statusSeverityDescription || "Good Service"])
    );

    const html = CONFIG.stations
      .map((st) => {
        const statuses = st.modes.map((m) => statusByLine.get(m) || "Check TfL");
        const issue = statuses.find((s) => s !== "Good Service");
        return `
          <div class="row">
            <div><strong>${st.name}</strong><div class="muted">${st.note}</div></div>
            <span class="pill ${issue ? "warn" : "good"}">${issue || "Good Service"}</span>
          </div>`;
      })
      .join("");

    setHtml("stationsList", html);
  } catch {
    const fallbackHtml = CONFIG.stations
      .map(
        (st) => `
          <div class="row">
            <div><strong>${st.name}</strong><div class="muted">${st.note}</div></div>
            <span class="pill good">Ready</span>
          </div>`
      )
      .join("");
    setHtml("stationsList", fallbackHtml);
  }
}