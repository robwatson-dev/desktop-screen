import { CONFIG } from "./config.js";
import { setHtml } from "./dom.js";
import { renderTimeWeather, updateWeather } from "./time-weather.js";
import { updatePremierLeague, updateFixtures } from "./premier-league.js";
import { updateFlights } from "./flights.js";
import { updateMusicNews } from "./music-news.js";
import { updateNewReleases } from "./new-releases.js";
import { updateStations, initStationTabs } from "./tfl-stations.js";
import { updateBuses } from "./tfl-buses.js";
import { updateNationalRail } from "./national-rail.js";
import { updateEurostar } from "./eurostar.js";
import { updateNews } from "./news.js";
import { startSidebarRotation } from "./sidebar.js";

async function refreshAll() {
  await Promise.all([
    updateWeather(),
    updatePremierLeague(),
    updateFixtures(),
    updateFlights(),
    updateMusicNews(),
    updateNewReleases(),
    updateStations(),
    updateNationalRail(),
    updateEurostar(),
    updateBuses(),
    updateNews()
  ]);
  setHtml("headerStatus", `Updated ${new Date().toLocaleTimeString("en-GB")}`);
}

renderTimeWeather();
setInterval(() => renderTimeWeather(), 1000);
startSidebarRotation();
initStationTabs();
refreshAll();
setInterval(refreshAll, CONFIG.refreshIntervalMs);