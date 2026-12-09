import { CONFIG } from "./config.js";
import { setHtml } from "./dom.js";

function renderTickerItems(items) {
  return items
    .map(
      (it) => `
        <a class="ticker-item${it.breaking ? " is-breaking" : ""}" href="${it.link}" target="_blank" rel="noopener">
          ${it.breaking ? `<span class="breaking-tag">Breaking</span>` : ""}<span class="source-tag">${it.source}</span>${it.title}
        </a>`
    )
    .join("");
}

export async function updateNews() {
  let items = [];

  try {
    const res = await fetch("/api/news");
    if (res.ok) {
      const data = await res.json();
      items = data.items || [];
    }
  } catch {
    items = [];
  }

  if (!items.length) {
    items = CONFIG.newsFeeds.map((f) => ({
      source: f.source,
      title: `${f.source} feed configured`,
      link: f.fallbackUrl
    }));
  }

  const batch = items.slice(0, 12);
  const trackEl = document.getElementById("newsList");
  if (trackEl) {
    const durationSec = Math.max(25, batch.length * 7);
    trackEl.style.setProperty("--ticker-duration", `${durationSec}s`);
  }

  setHtml("newsList", renderTickerItems(batch) + renderTickerItems(batch));
}