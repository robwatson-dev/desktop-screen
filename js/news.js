import { CONFIG } from "./config.js";
import { setHtml } from "./dom.js";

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

  const html = items
    .slice(0, 8)
    .map(
      (it) => `
        <a class="headline" href="${it.link}" target="_blank" rel="noopener">
          <span class="source-tag">${it.source}</span>${it.title}
        </a>`
    )
    .join("");

  setHtml("newsList", html);
}