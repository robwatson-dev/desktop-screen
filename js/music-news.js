import { setHtml, renderMutedRow } from "./dom.js";

const MAX_ROWS = 12;

// "45m ago", "3h ago", "2d ago" from the publish time.
function ago(iso) {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (Number.isNaN(mins)) return "";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

const sourceClass = (source) => `src-${source.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "")}`;

function renderItem(item) {
  return `
    <a class="row news-row" href="${item.link}" target="_blank" rel="noopener">
      <div class="news-title">${item.title}</div>
      <div class="news-side">
        <span class="pill ${sourceClass(item.source)}">${item.source}</span>
        <span class="news-age">${ago(item.publishedAt)}</span>
      </div>
    </a>`;
}

export async function updateMusicNews() {
  try {
    const res = await fetch("/api/music-news");
    if (res.status === 404) throw new Error("restart the server to load /api/music-news");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `status ${res.status}`);
    const note = data.failed?.length ? renderMutedRow(`Not loading: ${data.failed.join(", ")}`) : "";
    setHtml("musicNewsList", data.items.slice(0, MAX_ROWS).map(renderItem).join("") + note);
  } catch (err) {
    setHtml("musicNewsList", renderMutedRow(err.message));
  }
}
