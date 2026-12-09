export function setHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

export function renderMutedRow(message) {
  return `<div class="row"><span class="muted">${message}</span></div>`;
}

export function formatMinutesUntil(seconds) {
  const mins = Math.max(0, Math.round(seconds / 60));
  return mins === 0 ? "Due" : `${mins} min`;
}

// Minutes from now (London time) until "HH:MM" today, allowing for times just past midnight.
export function minutesUntil(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || "");
  if (!m) return null;
  const [h, mm] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date())
    .split(":")
    .map(Number);
  let diff = Number(m[1]) * 60 + Number(m[2]) - (h * 60 + mm);
  if (diff < -720) diff += 1440;
  if (diff > 720) diff -= 1440;
  return diff;
}

// A service counts as delayed once it is this many minutes behind its timetable.
export const DELAY_THRESHOLD_MIN = 2;

// Minutes late (expected minus scheduled, both "HH:MM"), or null if either time is missing.
export function minutesLate(scheduled, expected) {
  const toMin = (t) => {
    const m = /^(\d{2}):(\d{2})$/.exec(t || "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const s = toMin(scheduled);
  const e = toMin(expected);
  if (s === null || e === null) return null;
  let diff = e - s;
  if (diff < -720) diff += 1440; // scheduled 23:58, expected 00:05
  return diff;
}

// The "Delayed +7" tag shown on late trains and buses.
export function delayTag(lateMins) {
  return `<span class="delay-tag">Delayed${lateMins ? ` +${lateMins}` : ""}</span>`;
}
