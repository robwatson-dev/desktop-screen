# desktop-screen

Rob's personal wallboard for a 1920×1080 screen. It shows flights overhead, new releases, live transport and a rotating sidebar (time and weather, Premier League, fixtures, news, music news and sports headlines).

## Run

- `npm start` runs `node --env-file-if-exists=.env server.js`. It needs Node 24 and has no dependencies. Rob's own instance runs on port 8686 (moved off 3000, which Rob uses for web development).
- For testing, use a different port so Rob's server isn't touched: `PORT=3999 node --env-file-if-exists=.env server.js`.
- Check the UI with a headless Chrome screenshot, then read the PNG:
  ```
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
    --window-size=1920,1080 --virtual-time-budget=12000 --screenshot=<scratchpad>/shot.png "http://localhost:3999/#hash"
  ```
- A URL hash selects tabs, e.g. `#tn17,bus` or `#work,rail` (tab names: tube, status, rail, clippers, bus, eurostar).
- Changes to server.js only take effect after the server restarts. Remind Rob to restart port 8686. A "Not found" JSON error usually means Rob's server is stale.

## Architecture

- **server.js** is a plain `http` server (an ES module). It serves static files and `/api/*` proxies, each with an in-memory cache. API keys stay on the server.
  - `/api/news`: RSS from the Guardian, Independent and BBC (news and sport, 5 stories each, each tagged `kind: news|sport`, with a photo from `media:thumbnail`/`media:content` where there is one). Send `User-Agent: Wallboard/1.0`: the Guardian returns 403 to any UA starting `Mozilla/5.0`. "Breaking" is based on each story's *first* published time, which is persisted in `.cache/news-first-published.json`.
  - `/api/flights`: OpenSky state vectors, fetched at most once a minute (anonymous OpenSky allows about 400 calls a day). If OpenSky fails or returns 429, the last good copy is served with `stale: true` and the board notes its time; after a 429 nothing is sent until OpenSky's retry-after has passed. Sample flights only show if there's never been a good copy. `/api/routes`: adsbdb callsign lookup, returning origin and destination IATA codes plus city.
  - `/api/premier-league` and `/api/fixtures`: ESPN's unofficial soccer feeds. Fixtures covers the PL, Champions League, Europa League, Conference League, FA Cup and League Cup, with live scores.
  - `/api/national-rail`: Rail Data Marketplace Live Departure Board. Needs `RDM_API_KEY`.
  - `/api/bus-departures?stop=`: scrapes the bustimes.org departures HTML. Used for every bus stop (E7 and TN17).
  - `/api/eurostar`: the Realtime Trains new API (data.rtt.io), using `RTT_TOKEN` as a Bearer token. Limited to 1,000 calls a day.
  - `/api/music-news`: Louder RSS (which includes Metal Hammer, with photos), plus Google News RSS for kerrang.com (no photos).
  - `/api/new-releases`: Rob's Tidal New Release Mix (openapi.tidal.com/v2), going mix → playlist → tracks → albums with cover art. It needs `TIDAL_CLIENT_ID` and `TIDAL_CLIENT_SECRET`, plus a one-time sign-in at `/tidal/login` (PKCE, scope `recommendations.read`). The redirect URI is the board page itself, `http://localhost:8686` with no trailing slash, which must match the Tidal app exactly or login gives error 11102 (override with `TIDAL_REDIRECT_URI`); the server spots Tidal's `?code=&state=` there, saves the token and redirects to `/#releases`. Sign-in errors show on the New Releases tab. The app must have the `recommendations.read` scope ticked (error 1002 = scope not allowed). The device-code sign-in isn't allowed for this app. The refresh token lives in `.cache/tidal-token.json`. Tracks and albums are read with an app-only (client credentials) token. Album links use `tidal://album/ID`, which opens the Tidal app installed on Rob's Mac.
  - `/api/sonos/play-album?id=` (POST): plays a Tidal album on Sonos using the speakers' local UPnP/SOAP API on port 1400. This is unofficial: the official cloud Control API can't play arbitrary Tidal albums. It only works on the same network as the speakers. It finds them by SSDP (override with `SONOS_HOST`), sends commands to the group coordinator for `SONOS_ROOM` (default `Office`), clears the queue, adds `x-rincon-cpcontainer:1004206calbum%2f<ID>?sid=174&flags=8300&sn=<sn>`, then plays. The Tidal account `sn` (10 on Rob's system) is read from a Tidal favourite or queue item and cached in `.cache/sonos.json` (override with `SONOS_TIDAL_SN`).
- **Front end** is ES modules in `js/`. `main.js` runs `refreshAll` every 60s. `sidebar.js` rotates the sidebar panels every 10s (`data-duration`). `news.js` renders the headline panels (shared by `music-news.js`) and drops stories that don't fit.
  - `config.js` holds the stations, bus stops (each with `area` and `source`: tfl or bustimes), National Rail pairs, Eurostar, places and news feeds. Rob edits this file directly.
  - `tfl-stations.js` holds `initStationTabs`, which drives every `.tabs[role=tablist]`. The sidebar area bar (`data-switches-area`) toggles every `[data-area]` element (E7 = home, W1 = work, TN17). This file also holds `lineBadge()`.
  - `dom.js` has the delay helpers: `DELAY_THRESHOLD_MIN = 2`, `delayTag`, `minutesLate`, `minutesUntil`.
- **Layout** lives in `css/styles.css`. The grid has flights and new releases on the left and the transport card on the right, with a fixed sidebar on the right. Spacing comes from `--panel-gap` (28px). There's no bottom ticker any more, so the page and sidebar run to the bottom of the screen.
  - The desktop layout is the same at every window width. Don't add width-only breakpoints that hit desktop browsers: Rob found the desktop broken when a 1280px breakpoint caught narrower or zoomed windows.
  - The iPad/phone layout only applies on touch screens up to 1366px wide, or windows under 760px: `(max-width: 1366px) and (pointer: coarse), (max-width: 759px)`. Then the E7 / W1 / TN17 `.sidebar-tabs` become a fixed bar at the top of the screen and the sidebar becomes a normal block under the cards (`.sidebar-body` 900px tall). It's one column under 1000px (touch) or 760px (any window). Under 600px the direction columns, the TN17 boards and New Releases stack.
  - On those screens only, the flights board switches to a compact layout (Flight, From, To, Status, with airport codes) when it's under 620px wide (`SMALL_SCREEN` and `COMPACT_BELOW_PX` in `flights.js`).
  - To check other sizes, screenshot over the DevTools protocol with `Emulation.setDeviceMetricsOverride` (e.g. 1180×820 iPad landscape, 820×1180 portrait, 390×844 phone). For iPad sizes also send `Emulation.setTouchEmulationEnabled` (maxTouchPoints 5), or the coarse-pointer query won't match. `setEmulatedMedia` with a pointer feature doesn't work.

## Panels (what's been built)

- **Flights Overhead**: a working split-flap (Solari) board built by `js/split-flap.js`: a fixed grid of character tiles (12 rows), each flipping through the character drum to its new letter when a value changes. Each flight keeps its row while it's on the board, and its Flight, From, To and Status are fixed when it first appears, so a refresh only flips Feet and Knots. A row only changes completely when its flight leaves (lands or moves out of range) and a new flight takes its place. Switching area starts the board afresh, nearest first. Letter colours are amber, with Heathrow and Gatwick blue, London City green and Arriving green. It shows the 12 flights nearest the selected area's centre inside its box (`flightAreas` in `config.js`): London for E7 and W1, Cranbrook for TN17, at any height. One OpenSky call covers both boxes (anonymous calls cost the same up to 25 square degrees), and the board redraws straight away when the area tab changes. It includes helicopters and light aircraft. Columns are Flight, From, To, Feet, Knots and Status. From and To come from the adsbdb route: London airports by name (Heathrow and Gatwick blue, London City green), anywhere else by city, and blank when the route is unknown. adsbdb stores one route per callsign, and airlines reuse callsigns, so some routes are stale (e.g. THY0AG listed as Tbilisi to Istanbul). `plausible()` in `flights.js` blanks a route when going via the aircraft's position adds more than 25% of the route's length or 300km, whichever is more. The server passes the airport positions as `originPos`/`destinationPos`. Status is ARRIVING or DEPARTED for London airports, otherwise OVERHEAD. Police helicopters (callsign `UKP…`, the National Police Air Service, which flies for the Met) get blue letters across the row with status POLICE. London's Air Ambulance (`HLE27`/`HLE28`; other `HLE` callsigns are other UK air ambulances) gets red letters with status MEDICAL. Military aircraft (transponder code in the UK `43C…` or US `AE…` military block, or callsign `RRR`/`RCH`) get green letters with status MILITARY. Aircraft that switch off their position broadcast can't appear. 
  - Headless screenshots with `--virtual-time-budget` catch the tiles stuck mid-flip, because the animations run in real time. To see the settled board, screenshot after a real wait (e.g. over the DevTools protocol).
- **New Releases**: sits under the flights board. Rob's Tidal New Release Mix as albums with artwork, 8 per page, paging every 10s.
  - Clicking an album with E7 selected plays it on the Office Sonos, with the result shown in the footer. With W1 or TN17 selected, it opens the Tidal app.
- **Transport**: one card with Tube / TfL Status / National Rail / Clippers / Bus / Eurostar tabs on E7 and W1. TN17 only has National Rail / Bus: the tabs marked `data-area="home work"` hide there, and a hidden active tab falls back to the first visible one. Station tabs (`js/station-tabs.js`) remember the selected station per panel across refreshes.
  - Tube (E7 and W1): TfL stations, one tab per station. Each line has its own card, split into its two directions (E7 Westbound | Eastbound, W1 Eastbound | Westbound), 3 trains each (`limit` in `config.js`). Jubilee and Mildmay terminate at Stratford, so their Eastbound side is always empty there.
  - TfL Status (E7 and W1): every TfL line (tube, Elizabeth line, DLR, Overground, Tram, Cable Car). Disrupted lines come first, full width with the reason (severe before delays, then TfL's order). Lines running normally follow in two columns. A line with several statuses is coloured by the worst one (`worstStatus`), and the line badges on the Tube tabs use it too.
  - National Rail (`nationalRailStations` in `config.js`): departures only, laid out like the Eurostar board: a split-flap board of 8 rows (Time, To, Expected) and an "Updated HH:MM" line that notes a stale board. Tiles are the same size as Eurostar's. The tabbed E7/W1 boards span the full width with a 35-character destination column (`WIDE_PLACE_CHARS`), so they show full names. Side-by-side boards (TN17's and the split Stratford ones) have 10 characters, so they use the abbreviations in `ABBREVIATIONS` and `RULES` in `national-rail.js` (e.g. Charing X, Clapham Jn, LHR T5); a dividing train shows its first destination there. Arrivals would need a second Rail Data Marketplace subscription ("Live Arrival Board"); Rob chose departures only.
    - E7: Stratford (SRA) and Stratford International (SFA), one tab each, each split into two boards side by side (`group` in `config.js`): Stratford (Eastbound) and Stratford to Liverpool St; Stratford International (Eastbound) and Stratford International to St Pancras (Intl). The split uses each train's calling points (`callsAt`; the server sends them as `calling`): Stratford eastbound = calls at Maryland, Romford, Shenfield, Chelmsford or Colchester; HS1 eastbound = calls at Ebbsfleet. Overground and Lea Valley trains from Stratford appear on neither. London Overground is left out of every National Rail board (`ALWAYS_EXCLUDED` in `national-rail.js`), and the Elizabeth line out of the Stratford and Paddington boards (`excludeOperators`), as both are on the Tube tab. Every board fetches 40 rows (the next two hours or so) and filters them, so boards on the same station share one cached call.
    - W1: Charing Cross, Waterloo, Euston, King's Cross, St Pancras and Paddington, one tab each.
    - TN17 shows two boards side by side: Staplehurst to London (All), which is the SPU board filtered to trains calling at London Bridge, and London (All) to Staplehurst. The second one merges the Charing Cross and Cannon Street boards (London Bridge and Waterloo East are left out at Rob's request, so trains show their terminus departure time). Each train appears once, at the first of those stations it still leaves from, matched on the number part of its serviceID (e.g. `11542808` in `11542808CHRX____`).
  - Bus: every stop is a full-width list, stacked one under another (E7 matches TN17).
    - E7 uses the same bustimes source and display as TN17 (timetable times, as bustimes has no live tracking for these London stops). Switching a stop back to TfL live times is `source: "tfl"` in `config.js`.
    - W1 is intentionally blank.
    - TN17 shows the route 5 towards Maidstone from Cranbrook, opp Congregational Church (stop 2400A023550A, via bustimes).
  - Clippers (E7 and W1): Uber Boat (Thames Clippers) live from TfL's river-bus feed, in one card per pier (`clippers: true` in `config.js`). E7 is Barking Riverside Pier (930GBRVS), the end of RB1, so Westbound only (`bounds`). W1 is Embankment Pier (930GEMB), RB1 and RB6, split Eastbound | Westbound. TfL's inbound boats head west and outbound east. River boat statuses colour the badges but stay off the TfL Status tab. RB1/RB6 colours are our own picks. `data-area` can list several areas ("home work").
  - Eurostar (E7 and W1): St Pancras (STP) arrivals and departures for operator ES.
  - National Rail and Eurostar boards use the same split-flap tiles as the flights board (Time, To/From, Expected), via `flapSlot`/`fillFlapSlots` in `js/split-flap.js`, which keep each board's tiles between refreshes. Station names are abbreviated to fit (Charing X, Cannon St, Paris, Brussels).
  - Split-flap was tried on the TfL (E7/W1) tube boards too, but Rob thought it looked terrible there and it was reverted. Tube boards are dot-matrix panels instead, like Underground platform displays (`.dmx` in `styles.css`): numbered rows of amber LED text (destination and minutes) with a dot grid laid over them, and a small block in each line's colour.
  - Delayed or cancelled trains and buses are highlighted.
  - TfL line badges are split pills. "Good service" is hidden, and delays and severe disruption are highlighted.
- **Sidebar** (420px wide): area tabs (E7 / W1 / TN17) sit above the rotating panels. A rail of icon tabs (inline SVGs in `index.html`) runs down the left of the panels, one per panel. The current panel's tab is lit, and clicking one jumps to that panel and holds it for a minute (`HOLD_MS` in `sidebar.js`) before rotation carries on from there.
  - Time and weather (Open-Meteo) is the default panel.
  - The Premier League table is second.
  - Fixtures is third: Liverpool's next 3 games, then that day's games in the competitions listed above, then the next day's if any. Rows that don't fit are trimmed to "+N more".
  - Then News Headlines, Music News (6 stories from each of Louder and Kerrang!) and Sports Headlines: stories stacked newest first with a thumbnail where the feed has one. Breaking stories (first published in the last hour) get a yellow tag.

## Decisions and things tried

- Removed, at Rob's request: airport arrivals/departures boards (FlightAware and scraping airport sites), and the gig announcements panel.
  - Ticketmaster won't give personal keys.
  - Skiddle lacks major shows.
  - Matching gigs in news articles gave false positives.
- Kerrang!, the Realtime Trains website, Gatwick and LCY are behind bot protection. Do not try to get around it. Use RSS or official APIs instead.
- The Metal Hammer tag feed is stale. Louder already covers it.
- The old Realtime Trains API was retired, so use data.rtt.io.
- New-release sources tried for the Music tab:
  - Metal Archives, Metal Storm, Album of the Year and Rate Your Music all serve Node a Cloudflare challenge, so they're out.
  - MusicBrainz genre tags are too sparse (about 3 albums a week).
  - Tidal has no public new-releases-by-genre endpoint, so we use the personal New Release Mix instead.
- **No Spotify, ever.** Rob objects to it on ethical grounds. Don't suggest it as a source, link or option. Use Tidal for streaming links.

## Pending

- Tidal works live (10 Dec 2026): `recommendations.read` alone is enough for the mix, and the code exchange sends the client secret and scope like Tidal's SDK. `tidal://album/ID` links open the exact album in the Tidal app (confirmed).
- TN17 trains work with live data (10 Dec 2026). Eurostar works with live data (11 Dec 2026): STP and operator ES return Paris, Brussels and Amsterdam services.

## Working rules

- Never print or share `.env` contents. To check whether a key exists, use `grep -qE '^KEY=.+' .env`. Never commit `.env` or `.cache/`.
- Commit or push only when Rob asks, usually with "commit and push it". Before staging, check `git status` and `git diff`. Rob edits files too, so ask before including Rob's changes.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Verify UI changes with a screenshot before reporting them as done.
