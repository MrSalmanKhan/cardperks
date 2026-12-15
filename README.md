# CardPerks

Bank-card discounts for Lahore, by weekday, place and card. A single static page (`index.html`) served by GitHub Pages, backed by Firebase (Auth + Firestore, project `cardperks-18004`).

## Files
| File | Purpose |
|---|---|
| `index.html` | The whole app (HTML, CSS, JS). No build step. |
| `geo.json` | Pre-computed coordinates. `m` = merchant + address (Google Places), `a` = address, `n` = branch name (older OpenStreetMap results, used as fallback). |
| `logos.json`, `logos/` | Merchant logos shown on offer cards and map pins. `logos.json` maps a merchant name (letters and digits only) to a file in `logos/` (`w` = wide logo) or to a small brand icon. Logos come from each place's own website or Wikimedia; places without one show a coloured initial. |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and "Add to Home screen". |
| `vendor/` | Leaflet, Leaflet.markercluster, @googlemaps/markerclusterer (self-hosted). |

## Data (Firestore)
`discounts` (offers), `cards`, `wallets`, `meta/editors` (list of editor emails). Writes are checked by the Firestore security rules, not by the page, so keep the rules strict: only signed-in editors may write.

## Maps
`GMAPS` near the top of the map code holds the Google Maps browser key and Map ID (restricted to this site's address and to the Maps JavaScript API). If the key is empty, rejected or Google fails to load, the page falls back to OpenStreetMap automatically.

## Caching / offline
`sw.js` fetches the page network-first (a new deploy shows up on the next load), and serves the Firebase SDK, map libraries, icons, `geo.json` and `logos.json` from cache. Bump `V` in `sw.js` when files in `vendor/` or `icons/` change. Open the site with `?nosw` to remove the worker and its caches.

## Updating coordinates
Re-run the geocoding for new or changed branch addresses and rebuild `geo.json`. Google's terms limit how long geocoding results may be stored, so refresh them periodically.
