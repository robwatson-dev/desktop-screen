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