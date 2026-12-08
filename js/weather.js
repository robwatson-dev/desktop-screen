import { CONFIG } from "./config.js";
import { setHtml, renderMutedRow } from "./dom.js";

const WMO_ICONS = {
  0: "☀️",
  1: "🌤️",
  2: "⛅",
  3: "☁️",
  45: "🌫️",
  48: "🌫️",
  51: "🌦️",
  53: "🌦️",
  55: "🌧️",
  56: "🌧️",
  57: "🌧️",
  61: "🌧️",
  63: "🌧️",
  65: "🌧️",
  66: "🌧️",
  67: "🌧️",
  71: "🌨️",
  73: "❄️",
  75: "❄️",
  77: "🌨️",
  80: "🌦️",
  81: "🌦️",
  82: "⛈️",
  85: "🌨️",
  86: "🌨️",
  95: "⛈️",
  96: "⛈️",
  99: "⛈️"
};

function getWeatherIcon(code) {
  if (code == null) return "🌡️";
  if (WMO_ICONS[code]) return WMO_ICONS[code];
  if (code >= 50 && code < 60) return "🌦️";
  if (code >= 60 && code < 70) return "🌧️";
  if (code >= 70 && code < 80) return "❄️";
  if (code >= 80 && code < 90) return "🌦️";
  if (code >= 90) return "⛈️";
  return "🌡️";
}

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
        const icon = getWeatherIcon(cur.weather_code);
        const temp = cur.temperature_2m !== undefined ? `${Math.round(cur.temperature_2m)}°C` : "--";
        const wind =
          cur.wind_speed_10m !== undefined
            ? `${Math.round(cur.wind_speed_10m)} km/h`
            : "--";

        return `
          <div class="row weather-row">
            <strong class="weather-loc">${loc.name}</strong>
            <span class="weather-icon" aria-hidden="true">${icon}</span>
            <span class="weather-stat">${temp} / ${wind}</span>
          </div>`;
      })
      .join("");

    setHtml("weatherList", html);
  } catch (err) {
    setHtml("weatherList", renderMutedRow(`Weather fetch error: ${err.message}`));
  }
}