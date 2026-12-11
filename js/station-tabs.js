// Station tabs inside a Transport panel (Tube and National Rail on E7 and W1): one tab per station,
// with only the selected station's board shown. Panels are redrawn every refresh, so the choice is
// remembered per panel and the click handler is attached once to the panel itself.
const selected = new Map(); // panel element id -> selected station name

// items: [{ name, html }]. Returns the tab bar followed by one panel per station.
export function renderStationTabs(panelId, items) {
  const names = items.map((item) => item.name);
  const current = names.includes(selected.get(panelId)) ? selected.get(panelId) : names[0];
  const tabs = names
    .map((name) => {
      const active = name === current;
      return `<button class="tab${active ? " is-active" : ""}" role="tab" aria-selected="${active}" data-station="${name}">${name}</button>`;
    })
    .join("");
  const panels = items
    .map(({ name, html }) => `<div class="station-panel" data-station="${name}"${name === current ? "" : " hidden"}>${html}</div>`)
    .join("");
  return `<div class="tabs station-tabs" role="tablist" aria-label="Stations">${tabs}</div>${panels}`;
}

export function bindStationTabs(panelId) {
  const el = document.getElementById(panelId);
  el.addEventListener("click", (e) => {
    const tab = e.target.closest(".station-tabs .tab");
    if (!tab) return;
    selected.set(panelId, tab.dataset.station);
    el.querySelectorAll(".station-tabs .tab").forEach((t) => {
      const active = t === tab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-selected", String(active));
    });
    el.querySelectorAll(".station-panel").forEach((p) => (p.hidden = p.dataset.station !== tab.dataset.station));
  });
}
