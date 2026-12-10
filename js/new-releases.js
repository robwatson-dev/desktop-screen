import { setHtml } from "./dom.js";

// New Releases tab: the user's Tidal New Release Mix, grouped into albums (see /api/new-releases).
const PER_PAGE = 8; // two columns of four
const PAGE_MS = 10000;

let albums = [];
let page = 0;
let pager = null;
let sonosStatus = null; // { html, expires }: a short note in the footer after sending an album to Sonos

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function releaseLabel(iso) {
  if (!iso) return "";
  const date = new Date(`${iso}T12:00:00`);
  const days = Math.round((Date.now() - date.getTime()) / 86400000);
  const text = date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  if (days < 0) return `Out ${text}`;
  return days <= 7 ? `<span class="release-new">New</span> ${text}` : text;
}

const TYPE_LABEL = { ALBUM: "Album", EP: "EP", SINGLE: "Single" };

function renderAlbum(a) {
  const cover = a.cover
    ? `<img class="release-cover" src="${esc(a.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<div class="release-cover is-empty"></div>`;
  return `
    <a class="release" href="${esc(a.link)}" data-album-id="${esc(a.id)}">
      ${cover}
      <div class="release-text">
        <div class="release-title">${esc(a.title)}</div>
        <div class="release-artist">${esc(a.artist)}</div>
        <div class="release-meta">${esc(TYPE_LABEL[a.type] || "")}${a.type ? " · " : ""}${releaseLabel(a.releaseDate)}</div>
      </div>
    </a>`;
}

function renderPage() {
  const pages = Math.max(1, Math.ceil(albums.length / PER_PAGE));
  page %= pages;
  setHtml("newReleasesList", albums.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(renderAlbum).join(""));
  setHtml(
    "newReleasesFoot",
    (sonosStatus && sonosStatus.expires > Date.now()
      ? `<span class="release-sonos">${sonosStatus.html}</span>`
      : `<span>Your Tidal New Release Mix · ${albums.length} releases</span>`) +
      (pages > 1 ? `<span>${page + 1} / ${pages}</span>` : "")
  );
}

function showMessage(html) {
  albums = [];
  setHtml("newReleasesList", `<div class="release-message">${html}</div>`);
  setHtml("newReleasesFoot", "");
}

// At home (E7 selected in the sidebar area bar) a click plays the album on Sonos; elsewhere it opens the Tidal app.
const atHome = () => document.querySelector("[data-switches-area] .tab.is-active")?.dataset.tab === "home";

function setSonosStatus(html, ms = 8000) {
  sonosStatus = { html, expires: Date.now() + ms };
  if (albums.length) renderPage();
  setTimeout(() => albums.length && renderPage(), ms + 50);
}

document.getElementById("newReleasesList")?.addEventListener("click", async (event) => {
  const link = event.target.closest(".release[data-album-id]");
  if (!link || !atHome()) return;
  event.preventDefault();
  const album = albums.find((a) => a.id === link.dataset.albumId);
  const name = esc(album?.title || "album");
  setSonosStatus(`Sending ${name} to Sonos…`);
  try {
    const res = await fetch(`/api/sonos/play-album?id=${encodeURIComponent(link.dataset.albumId)}`, { method: "POST" });
    if (res.status === 404) throw new Error("restart the server to enable Sonos");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `status ${res.status}`);
    setSonosStatus(`▶ Playing ${name} on ${esc(data.room)}`);
  } catch (err) {
    setSonosStatus(`<span class="release-sonos-error">Sonos: ${esc(err.message)}</span>`, 12000);
  }
});

export async function updateNewReleases() {
  try {
    const res = await fetch("/api/new-releases");
    if (res.status === 404) throw new Error("restart the server to load /api/new-releases");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `status ${res.status}`);

    if (data.state === "setup") {
      showMessage("Add <code>TIDAL_CLIENT_ID</code> and <code>TIDAL_CLIENT_SECRET</code> to .env, then restart the server.");
      return;
    }
    if (data.state === "signin") {
      const failed = data.error ? `Sign-in failed: ${esc(data.error)}. ` : "";
      showMessage(`${failed}<a class="release-signin" href="/tidal/login">Sign in to Tidal</a> to show your New Release Mix.`);
      return;
    }
    if (!data.albums.length) {
      showMessage("Your New Release Mix is empty right now.");
      return;
    }
    albums = data.albums;
    renderPage();
    if (!pager) {
      pager = setInterval(() => {
        if (albums.length > PER_PAGE) {
          page += 1;
          renderPage();
        }
      }, PAGE_MS);
    }
  } catch (err) {
    showMessage(esc(err.message));
  }
}
