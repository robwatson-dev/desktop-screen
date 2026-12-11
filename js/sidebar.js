// Rotates the right-hand sidebar panels. Each panel stays visible for its data-duration (ms):
// Time & Weather (shown first on load) -> Premier League -> Fixtures -> News Headlines ->
// Music News -> Sports Headlines -> Time & Weather ..., 10s each.
// The icon tabs down the side show the current panel, and clicking one jumps to that panel and
// holds it for HOLD_MS before the rotation carries on from there.
const HOLD_MS = 60_000;

export function startSidebarRotation() {
  const panels = Array.from(document.querySelectorAll(".sidebar-panel"));
  const tabs = Array.from(document.querySelectorAll(".sidebar-rail [data-panel]"));
  if (!panels.length) return;

  let index = 0;
  let timer = null;

  function show(next, hold = 0) {
    clearTimeout(timer);
    panels.forEach((panel, i) => {
      const active = i === next;
      panel.classList.toggle("is-active", active);
      panel.setAttribute("aria-hidden", active ? "false" : "true");
    });
    tabs.forEach((tab) => {
      const active = tab.dataset.panel === panels[next].id;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    index = next;
    if (panels.length < 2) return;
    const duration = hold || Number(panels[index].dataset.duration) || 10_000;
    timer = setTimeout(() => show((index + 1) % panels.length), duration);
  }

  tabs.forEach((tab) =>
    tab.addEventListener("click", () => {
      const i = panels.findIndex((p) => p.id === tab.dataset.panel);
      if (i !== -1) show(i, HOLD_MS);
    })
  );

  show(0);
}
