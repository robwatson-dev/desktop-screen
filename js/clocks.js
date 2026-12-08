import { CONFIG } from "./config.js";
import { setHtml } from "./dom.js";

function formatClock(tz, now) {
  return {
    time: new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    }).format(now),
    date: new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      weekday: "short",
      day: "numeric",
      month: "short"
    }).format(now)
  };
}

export function renderClocks(now = new Date()) {
  const html = CONFIG.clocks
    .map(({ label, tz }) => {
      const { time, date } = formatClock(tz, now);
      return `
        <div class="clock-box">
          <div class="clock-city">${label}</div>
          <div class="clock-time">${time}</div>
          <div class="clock-date">${date}</div>
        </div>`;
    })
    .join("");
  setHtml("clocks", html);
}