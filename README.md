# Desktop Screen

`node server.js`

## Flight Boards
Will track flights overhead LHR and LYC plu anything else in the airspace

## Train Departures
From 

- Forest Gate
- Stratford
- Woodgrand Park
- Wansted Park
- Upton Park
- Tottenham Court Road

## Bus departures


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
