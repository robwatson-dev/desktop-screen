import { CONFIG } from "./config.js";
import { setHtml } from "./dom.js";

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

function buildWeatherUrl(places) {
  const lats = places.map((p) => p.lat).join(",");
  const lons = places.map((p) => p.lon).join(",");
  return `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`;
}

// Latest weather per place (same order as CONFIG.places). Clocks re-render every second
// from this cache; the weather itself only refreshes with the rest of the board.
let weatherByPlace = [];
let weatherError = null;

function formatTime(tz, now) {
  return {
    time: new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(now),
    date: new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(now)
  };
}

function formatWeather(cur) {
  if (!cur) return { icon: "", temp: "--", wind: weatherError ? "No weather" : "" };
  return {
    icon: getWeatherIcon(cur.weather_code),
    temp: cur.temperature_2m !== undefined ? `${Math.round(cur.temperature_2m)}°C` : "--",
    wind: cur.wind_speed_10m !== undefined ? `${Math.round(cur.wind_speed_10m)} km/h` : ""
  };
}

export function renderTimeWeather(now = new Date()) {
  const html = CONFIG.places
    .map((place, idx) => {
      const { time, date } = formatTime(place.tz, now);
      const { icon, temp, wind } = formatWeather(weatherByPlace[idx]);
      return `
        <div class="place-box">
          <div class="place-main">
            <div class="place-city">${place.label}</div>
            <div class="place-time">${time}</div>
            <div class="place-date">${date}</div>
          </div>
          <div class="place-weather">
            <span class="weather-icon" aria-hidden="true">${icon}</span>
            <span class="place-temp">${temp}</span>
            <span class="place-wind">${wind}</span>
          </div>
        </div>`;
    })
    .join("");
  setHtml("timeWeather", html);
}

export async function updateWeather() {
  try {
    const res = await fetch(buildWeatherUrl(CONFIG.places));
    if (!res.ok) throw new Error(`Open-Meteo status ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : [data];
    weatherByPlace = list.map((d) => d?.current);
    weatherError = null;
  } catch (err) {
    // Keep showing the last good reading; only flag the error if we never had one.
    weatherError = err.message;
  }
  renderTimeWeather();
}
