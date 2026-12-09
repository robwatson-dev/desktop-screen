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

Rotates between two views. Time & Weather shows first on load.

### Time & Weather (30s)
Local time and current weather (Open-Meteo) for each place in `places` in `js/config.js`:

- London
- Chicago
- Vancouver
- Wellington
- Tokyo

### Premier League table (20s)
Live table from ESPN's public standings feed, via `/api/premier-league` (cached 10 min).
Top 4 marked blue, bottom 3 red.

## News Headlines
