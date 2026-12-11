import { setHtml, renderMutedRow } from "./dom.js";

// Sidebar headline panels (News Headlines, Sports Headlines, Music News): stories stacked with a
// photo where the feed has one. The panels can't scroll, so stories that don't fit are dropped.

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// "45m ago", "3h ago", "2d ago" from the publish time.
export function ago(iso) {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (Number.isNaN(mins)) return "";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

// The panel says News or Sport, so "Guardian Sport" shows as "Guardian".
function renderStory(item) {
  // A photo that fails to load is removed, and the headline takes the full width.
  const img = item.image
    ? `<img class="story-img" src="${esc(item.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" />`
    : "";
  return `
    <a class="story${item.breaking ? " is-breaking" : ""}" href="${esc(item.link)}" target="_blank" rel="noopener">
      ${img}
      <div class="story-text">
        <div class="story-title">${esc(item.title)}</div>
        <div class="story-meta">
          ${item.breaking ? `<span class="breaking-tag">Breaking</span>` : ""}<span class="source-tag">${esc(item.source.replace(/ (News|Sport)$/, ""))}</span><span class="news-age">${ago(item.publishedAt)}</span>
        </div>
      </div>
    </a>`;
}

// Drop stories from the bottom until the rest fit the panel.
function fitStories(box) {
  if (!box) return;
  const stories = box.querySelectorAll(".story");
  for (let i = stories.length - 1; i > 0 && box.scrollHeight > box.clientHeight + 1; i--) stories[i].remove();
}

// Puts the stories in the panel; the extra rows let it fill however tall the sidebar is.
export function renderStories(id, items, note = "") {
  setHtml(id, items.slice(0, 15).map(renderStory).join("") + note);
  requestAnimationFrame(() => fitStories(document.getElementById(id)));
}

export async function updateNews() {
  try {
    const res = await fetch("/api/news");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `status ${res.status}`);
    const items = data.items || [];
    const news = items.filter((i) => i.kind !== "sport");
    const sport = items.filter((i) => i.kind === "sport");
    if (news.length) renderStories("newsHeadlines", news);
    else setHtml("newsHeadlines", renderMutedRow("No news headlines right now"));
    if (sport.length) renderStories("sportHeadlines", sport);
    else setHtml("sportHeadlines", renderMutedRow("No sports headlines right now"));
  } catch (err) {
    const msg = renderMutedRow(`Headlines unavailable: ${err.message}`);
    setHtml("newsHeadlines", msg);
    setHtml("sportHeadlines", msg);
  }
}
