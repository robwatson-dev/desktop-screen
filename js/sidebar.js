// Rotates the right-hand sidebar panels. Each panel stays visible for its data-duration (ms):
// World Clocks 10s -> Weather 30s -> World Clocks 10s -> ...
export function startSidebarRotation() {
  const panels = Array.from(document.querySelectorAll(".sidebar-panel"));
  if (panels.length < 2) return;

  let index = 0;

  function show(next) {
    panels.forEach((panel, i) => {
      const active = i === next;
      panel.classList.toggle("is-active", active);
      panel.setAttribute("aria-hidden", active ? "false" : "true");
    });
    index = next;
    const duration = Number(panels[index].dataset.duration) || 10_000;
    setTimeout(() => show((index + 1) % panels.length), duration);
  }

  show(0);
}
