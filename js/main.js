import { CONFIG } from "./config.js";
import { setHtml } from "./dom.js";
import { renderClocks } from "./clocks.js";
import { updateWeather } from "./weather.js";
import { updateFlights } from "./flights.js";
import { updateStations, initStationTabs } from "./tfl-stations.js";
import { updateBuses } from "./tfl-buses.js";
import { updateNews } from "./news.js";
import { startSidebarRotation } from "./sidebar.js";

async function refreshAll() {
  await Promise.all([
    updateWeather(),
    updateFlights(),
    updateStations(),
    updateBuses(),
    updateNews()
  ]);
  setHtml("headerStatus", `Updated ${new Date().toLocaleTimeString("en-GB")}`);
}

renderClocks();
setInterval(() => renderClocks(), 1000);
startSidebarRotation();
initStationTabs();
refreshAll();
setInterval(refreshAll, CONFIG.refreshIntervalMs);