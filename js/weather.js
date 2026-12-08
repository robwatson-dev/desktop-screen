import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow } from "./dom.js";

function buildWeatherUrl(locations) {
  const lats = locations.map((w) => w.lat).join(",");
  const lons = locations.map((w) => w.lon).join(",");
  return `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`;
}

export async function updateWeather() {
  try {
    const res = await fetch(buildWeatherUrl(CONFIG.weatherLocations));
    const data = await res.json();
    const list = Array.isArray(data) ? data : [data];

    const html = CONFIG.weatherLocations
      .map((loc, idx) => {
        const cur = list[idx]?.current || {};
        const temp = cur.temperature_2m !== undefined ? `${Math.round(cur.temperature_2m)}°C` : "--";
        const wind = cur.wind_speed_10m !== undefined ? `${Math.round(cur.wind_speed_10m)} km/h` : "";
        return `
          <div class="row">
            <div><strong>${loc.name}</strong> <span class="muted">Code ${cur.weather_code ?? "-"}</span></div>
            <div><span class="pill good">${temp}</span> <span class="muted">${wind}</span></div>
          </div>`;
      })
      .join("");

    setHtml("weatherList", html);
  } catch (err) {
    setHtml("weatherList", renderMutedRow(`Weather fetch error: ${err.message}`));
  }
}