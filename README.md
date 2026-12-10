# Desktop Screen

`npm start` (loads `.env`, needed for the TN17 trains). `node server.js` also works, without TN17.

Open on given tabs with a hash, e.g. `http://localhost:3000/#tn17`, `#bus` or `#tn17,bus`.

## Flight Boards
Will track flights overhead LHR and LYC plu anything else in the airspace

## Music News

Under Flights Overhead: the latest stories from [Louder](https://www.loudersound.com) (which publishes
Metal Hammer, Classic Rock and Prog; Metal Hammer has no separate live feed) and Kerrang!. No keys.
Kerrang!'s site blocks automated requests, so its stories come from Google News' public feed for
kerrang.com and can lag the site by several hours. Each source gives its 6 newest stories, merged
by time (`/api/music-news`, 15 min cache). Feeds are listed in `MUSIC_FEEDS` in `server.js`.

## Transport (Train / Bus tabs)

Trains and buses share one card, switched with its Train / Bus tabs.
The tabs above the right-hand panel pick the train area:

- **E7** and **W1**: TfL stations (below).
- **TN17**: Staplehurst trains to London, from National Rail. Needs a free key: register at
  [Rail Data Marketplace](https://raildata.org.uk), subscribe to "Live Departure Board", then copy
  `.env.example` to `.env` and set `RDM_API_KEY`. The key stays on the server.
From 

- Forest Gate
- Stratford
- Woodgrand Park
- Wansted Park
- Upton Park
- Tottenham Court Road

## Eurostar

A Eurostar tab in the Transport card shows departures and arrivals at St Pancras International,
from the [Realtime Trains API](https://api-portal.rtt.io) (free for personal use). Set `RTT_TOKEN`
in `.env`. The free limit is 1,000 calls a day, so one call is made at most every 3 minutes
(about 480 a day). Built from the API's published spec and tested with mock data; not yet
checked against the live API.

## Bus departures

The Bus tab follows the E7 / W1 / TN17 tabs (stops are in `busStops` in `js/config.js`):

- **E7**: Green St and St Dunstan's Rd, TfL live times.
- **W1**: none yet.
- **TN17**: route 5 towards Maidstone from Cranbrook, opp Congregational Church, via
  bustimes.org (`/api/bus-departures`, 1 min cache). Live times when the bus is tracked,
  otherwise the timetable, marked "sched". bustimes.org has no official departures API, so
  this reads its stop page and could break if that page changes.


## Right-hand panel

Rotates between three views every 10 seconds. Time & Weather shows first on load.

### Time & Weather
Local time and current weather (Open-Meteo) for each place in `places` in `js/config.js`:

- London
- Chicago
- Vancouver
- Wellington
- Tokyo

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

## News Headlines

A story is marked **Breaking** only if it was first published in the last hour. Updates don't
reset that: the first-published time comes from the article page's `datePublished`, and is saved in
`.cache/news-first-published.json` (not committed) so restarts remember it.
