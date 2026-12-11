# Desktop Screen

`npm start` (loads `.env`, needed for National Rail, Eurostar and Tidal). `node server.js` also works, without those.

Open on given tabs with a hash, e.g. `http://localhost:8686/#tn17`, `#bus`, `#tn17,bus` or `#work,rail`
(tabs: tube, status, rail, clippers, bus, eurostar).

## Flights Overhead

Shows the 12 flights nearest the selected area, at any height and including helicopters and light
aircraft: London for E7 and W1, around Cranbrook for TN17 (`flightAreas` in `js/config.js`). One
OpenSky call (`/api/flights`) covers both areas. Routes come from adsbdb (`/api/routes`): where each
flight is from and going to, and whether it's arriving at or departing from a London airport, or just
passing over. adsbdb stores one route per callsign and airlines reuse callsigns, so a route that
doesn't pass anywhere near the aircraft is left blank rather than shown wrong.

Shown on a split-flap board: each character is a tile that flips through the letters to its new
value. Each flight keeps its row while it's on the board, so a refresh only flips the height and
speed. A row only changes completely when its flight leaves and a new one takes its place. Heathrow
and Gatwick are blue, London City green; police, air ambulance and military aircraft get blue, red
and green letters.

## New Releases

Under Flights Overhead: albums from the Tidal New Release Mix, with artwork, 8 per page, paging every
10 seconds (`/api/new-releases`). Needs `TIDAL_CLIENT_ID` and `TIDAL_CLIENT_SECRET` in `.env`, plus a
one-time sign-in at `/tidal/login`. With E7 selected, clicking an album plays it on the Office Sonos;
otherwise it opens in the Tidal app.

## Transport (Tube / TfL Status / National Rail / Clippers / Bus / Eurostar tabs)

Trains, line status, boats, buses and Eurostar share one card, switched with its tabs.
The tabs above the right-hand panel pick the area (E7, W1 or TN17). TN17 only has National Rail and
Bus.

### Tube

E7 and W1: TfL stations, one tab per station. Each line has its own card with its status, and its
two directions side by side (E7 Westbound | Eastbound) on dot-matrix panels like Underground platform
displays:

- E7: Forest Gate, Stratford, Upton Park, Woodgrange Park
- W1: Tottenham Court Road, Oxford Circus

### TfL Status

E7 and W1. Every TfL line: tube, Elizabeth line, DLR, Overground, Tram and Cable Car.
Disrupted lines come first, with TfL's reason; lines with a good service follow in two columns.

### National Rail

Departure boards from National Rail, laid out like the Eurostar board: a split-flap board of the next
8 departures, with when it was last updated. Full-width boards show full destination names; boards
side by side use station-board abbreviations (Charing X, Clapham Jn, LHR T5).
London Overground is left out everywhere, and the Elizabeth line at Stratford and Paddington, as both
are already on the Tube tab.

- **E7**: Stratford and Stratford International, one tab each, each split into two boards side by side:
  Stratford (Eastbound) and Stratford to Liverpool St; Stratford International (Eastbound) and
  Stratford International to St Pancras (Intl). Trains are sorted by where they call next, so the
  Lea Valley trains north don't appear.
- **W1**: Charing Cross, Waterloo, Euston, King's Cross, St Pancras and Paddington, one tab each.
- **TN17**: Staplehurst to London (All) and London (All) to Staplehurst, side by side. The London
  side merges Charing Cross and Cannon Street, showing each train once.

Needs a free key: register at [Rail Data Marketplace](https://raildata.org.uk), subscribe to
"Live Departure Board", then copy `.env.example` to `.env` and set `RDM_API_KEY`. The key stays
on the server.

Stations are in `js/config.js` (`stations` for Tube, `nationalRailStations` for National Rail).

### Clippers

E7 and W1 only. Uber Boat by Thames Clippers departures, live from TfL:

- **E7**: Barking Riverside Pier, westbound only (it's the end of RB1).
- **W1**: Embankment Pier, RB1 and RB6, eastbound and westbound.

### Bus

The Bus tab follows the E7 / W1 / TN17 tabs (stops are in `busStops` in `js/config.js`). Every stop is
a full-width list, from bustimes.org (`/api/bus-departures`, 1 min cache): live times when the bus is
tracked, otherwise the timetable, marked "sched". bustimes.org has no official departures API, so
this reads its stop page and could break if that page changes.

- **E7**: Green St and St Dunstan's Rd. bustimes has no live tracking for these, so they show the
  timetable. Set a stop's `source` to `"tfl"` for TfL live times instead.
- **W1**: none yet.
- **TN17**: route 5 towards Maidstone from Cranbrook, opp Congregational Church.

### Eurostar

E7 and W1. Departures and arrivals at St Pancras International on split-flap boards, from the
[Realtime Trains API](https://api-portal.rtt.io) (free for personal use). Set `RTT_TOKEN` in `.env`.
The free limit is 1,000 calls a day, so one call is made at most every 3 minutes (about 480 a day).

## Right-hand panel

Rotates between six views every 10 seconds. Time & Weather shows first on load.

### Time & Weather
Local time and current weather (Open-Meteo) for each place in `places` in `js/config.js`:

- London
- Cranbrook
- Rotterdam
- Indianapolis
- St. Louis
- Vancouver
- Christchurch

### Premier League
Table from ESPN's public (unofficial, keyless) standings feed (`/api/premier-league`, 10 min cache).
Top 4 blue, bottom 3 red.

### Fixtures
Also from ESPN, via `/api/fixtures`:

- Liverpool's next 3 fixtures, all competitions (30 min cache).
- Today's games in the Premier League, Champions League, Europa League, Conference League,
  FA Cup and League Cup, with live scores (2 min cache).
- Tomorrow's games in the same competitions, if there are any (30 min cache).
- If they don't all fit, tomorrow's are cut first and the list ends with "+N more".

### News Headlines and Sports Headlines
The Guardian, The Independent and BBC News and Sport (`/api/news`), newest first, each with a photo
where the feed has one. Stories that don't fit are dropped.

A story is marked **Breaking** only if it was first published in the last hour. Updates don't
reset that: the first-published time comes from the article page's `datePublished`, and is saved in
`.cache/news-first-published.json` (not committed) so restarts remember it.

### Music News
The latest stories from [Louder](https://www.loudersound.com) (which publishes Metal Hammer, Classic
Rock and Prog; Metal Hammer has no separate live feed) and Kerrang!, with photos from Louder. No keys.
Kerrang!'s site blocks automated requests, so its stories come from Google News' public feed for
kerrang.com (no photos) and can lag the site by several hours. Each source gives its 6 newest stories,
merged by time (`/api/music-news`, 15 min cache). Feeds are listed in `MUSIC_FEEDS` in `server.js`.
