export const CONFIG = {
  tflAppKey: "",
  refreshIntervalMs: 60_000,
  busStops: [
    {
      id: "490007497W",
      label: "Green St — Dir 1 (W / Stratford & West)",
      routes: new Set(["25", "425", "68", "352", "58"])
    },
    {
      id: "490007497E",
      label: "Green St — Dir 2 (E / Ilford & North)",
      routes: new Set(["25", "425", "68", "352", "58"])
    },
    {
      id: "490007497S",
      label: "St Dunstan's Rd — Southbound (East Ham / Pontoon Dock)",
      routes: new Set(["58", "330"])
    },
    {
      id: "490007497N",
      label: "St Dunstan's Rd — Northbound (Walthamstow / Wanstead Park)",
      routes: new Set(["58", "330"])
    }
  ],
  stations: [
    { name: "Forest Gate", modes: ["elizabeth"], note: "Elizabeth line" },
    { name: "Stratford", modes: ["central", "jubilee", "elizabeth", "dlr"], note: "Multi-line hub" },
    { name: "Woodgrange Park", modes: ["overground"], note: "Suffragette line" },
    { name: "Wanstead Park", modes: ["overground"], note: "Suffragette line" },
    { name: "Upton Park", modes: ["district", "hammersmith-city"], note: "District / H&C" },
    { name: "Tottenham Court Rd", modes: ["central", "northern", "elizabeth"], note: "Central / Northern / Eliz" }
  ],
  clocks: [
    { label: "London", tz: "Europe/London" },
    { label: "Chicago", tz: "America/Chicago" },
    { label: "Vancouver", tz: "America/Vancouver" },
    { label: "Wellington", tz: "Pacific/Auckland" },
    { label: "Tokyo", tz: "Asia/Tokyo" }
  ],
  weatherLocations: [
    { name: "Forest Gate, London", lat: 51.549, lon: 0.025 },
    { name: "Tottenham Court Rd", lat: 51.516, lon: -0.131 },
    { name: "Chicago", lat: 41.878, lon: -87.630 },
    { name: "Vancouver", lat: 49.283, lon: -123.121 },
    { name: "Wellington", lat: -41.287, lon: 174.776 },
    { name: "Tokyo", lat: 35.676, lon: 139.650 }
  ],
  flightBox: { lamin: 51.45, lamax: 51.65, lomin: -0.15, lomax: 0.20 },
  newsFeeds: [
    { source: "Guardian News", url: "https://www.theguardian.com/uk-news/rss", fallbackUrl: "https://www.theguardian.com/uk-news" },
    { source: "Guardian Sport", url: "https://www.theguardian.com/sport/rss", fallbackUrl: "https://www.theguardian.com/sport" },
    { source: "BBC News", url: "https://feeds.bbci.co.uk/news/rss.xml", fallbackUrl: "https://www.bbc.co.uk/news" },
    { source: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml", fallbackUrl: "https://www.bbc.co.uk/sport" }
  ]
};

export function tflAuthQuery() {
  return CONFIG.tflAppKey ? `?app_key=${encodeURIComponent(CONFIG.tflAppKey)}` : "";
}