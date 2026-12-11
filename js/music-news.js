import { setHtml, renderMutedRow } from "./dom.js";
import { renderStories } from "./news.js";

// Music News sidebar panel: Louder (with photos) and Kerrang! (via Google News, no photos).
export async function updateMusicNews() {
  try {
    const res = await fetch("/api/music-news");
    if (res.status === 404) throw new Error("restart the server to load /api/music-news");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `status ${res.status}`);
    const note = data.failed?.length ? renderMutedRow(`Not loading: ${data.failed.join(", ")}`) : "";
    renderStories("musicNewsList", data.items, note);
  } catch (err) {
    setHtml("musicNewsList", renderMutedRow(err.message));
  }
}
