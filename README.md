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
| `firestore.rules`, `firebase.json` | Firestore security rules (see below). |
| `tests/` | Tests for the security rules (Firestore emulator) and the script that publishes them. |
| `.github/workflows/` | Tests and publishes the security rules automatically (see below). |

## Data (Firestore)
| Collection | Contents |
|---|---|
| `discounts` | Offers. `by` holds the user ID of the editor who added it. |
| `cards` | Bank cards. |
| `wallets` | Named sets of cards: `{name, cards, owner}`. Editors create them from the card picker (＋). Only the owner can change or remove a wallet; older wallets with no `owner` can be changed by any editor. Ticks on someone else's wallet stay on that device. |
| `users` | `{name}` per editor, shown next to "Added by". Written by the app when an editor signs in; email addresses are never stored here. |
| `meta/editors` | `emails`: the editors' email addresses, **in lower case**. Change it in the Firebase console. |

Writes are checked by the security rules in `firestore.rules`, not by the page: anyone signed in can read, and only editors can write. The rules also refuse an offer without a name or discount.

### Publishing the rules
You don't publish the rules by hand. When `firestore.rules` changes on `main`, the **Firestore rules** GitHub Action (`.github/workflows/firestore-rules.yml`) tests them on the Firestore emulator and, if the tests pass, publishes them to the live database. Pull requests that change the rules run the tests only. To publish again without a change, open **Actions → Firestore rules → Run workflow**.

One-time setup: GitHub needs a key that is allowed to publish rules, and nothing else.
1. In the [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts?project=cardperks-18004) (project `cardperks-18004`): **Create service account**, name it `rules-publisher`, give it the role **Firebase Rules Admin**, then **Done**.
2. Open the new account → **Keys** → **Add key** → **Create new key** → **JSON**. A key file downloads.
3. In this repository on GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Name: `FIREBASE_SERVICE_ACCOUNT`; value: the whole contents of the key file.
4. Delete the downloaded key file.

To run the rule tests on your own computer (needs Node and Java): `cd tests && npm install && npm test`.

## Maps
`GMAPS` near the top of the map code holds the Google Maps browser key and Map ID (restricted to this site's address and to the Maps JavaScript API). If the key is empty, rejected or Google fails to load, the page falls back to OpenStreetMap automatically.

## Caching / offline
`sw.js` fetches the page network-first (a new deploy shows up on the next load), and serves the Firebase SDK, map libraries, icons, `geo.json` and `logos.json` from cache. Bump `V` in `sw.js` when files in `vendor/` or `icons/` change. Open the site with `?nosw` to remove the worker and its caches.

## Updating coordinates
Re-run the geocoding for new or changed branch addresses and rebuild `geo.json`. Google's terms limit how long geocoding results may be stored, so refresh them periodically.

## Freshness watcher
Every morning at 07:00 Lahore time the **Freshness watcher** GitHub Action (`.github/workflows/freshness.yml`, code in `freshness/`) compares the app's offers with the **banks' own Lahore deal pages**, their Peekaboo portals (e.g. `bop-web.peekaboo.guru/lahore/…`), opened in a headless browser like a visitor's. No other site is used. Editors see a "🔔 N offers to check" bar above the list, and a review sheet with:
- **Discount changed** / **Days changed**: *Update* opens the offer with the bank's values filled in.
- **No longer listed for this card**: the bank's Lahore page for the place lists other cards only, or no deals at all. *Edit* opens the offer.
- **New on your cards**: the bank's Lahore page has an offer on one of your cards that the app doesn't have. *Add* opens a new offer, filled in.
- *Dismiss* hides a finding for all editors until the bank says something different. A finding also disappears once the offer matches.

How it works:
1. For each bank of the app's cards, the watcher opens the bank's Lahore categories (Food, Lifestyle, the day lists…) and taps "See More" to the end, collecting the places the bank has deals at in Lahore, with their portal ids (about 2–3 minutes per bank).
2. The app's places are matched to those by name (spellings with "&", "The", "Lahore" and so on are tried; a chain the bank lists per branch, such as "Cafe Aylanto - Gulberg 3 Lahore", counts as one place). The lists can miss places that do have deals, so places not found there are looked up with the portal's own search. A place found nowhere is reported as such: the banks may have dropped it, or name it differently.
3. For each place it reads the place's page on the banks the app has offers from there, and on the app's other banks that list it (to find new offers): roughly 600–900 pages, one at a time with a pause, so a run takes about 1–2 hours.

A bank is compared only where its page was read; a page that fails to load never counts as "no deals". If many pages fail, a bank's lists come back nearly empty, or suspiciously few pages show deals, the job stops and keeps the previous report. Expiry dates are shown but never flagged.

Cards are matched in `freshness/cards.json`: app card id → "<bank> <card name>", with the card named exactly as on the bank's portal. Cards not listed are not compared; the review sheet lists them.

One-time setup: GitHub needs a key that can read the offers and save the report.
1. In the [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts?project=cardperks-18004): **Create service account**, name it `freshness-watcher`, give it the role **Cloud Datastore User**, then **Done**.
2. Open it → **Keys** → **Add key** → **Create new key** → **JSON**.
3. In this repository: **Settings → Secrets and variables → Actions → New repository secret**. Name: `FRESHNESS_SERVICE_ACCOUNT`; value: the whole key file.
4. Delete the downloaded key file. To run a check now: **Actions → Freshness watcher → Run workflow**.

Unit tests: `cd freshness && npm test`.

## Importing a card's deals
`freshness/import-card.mjs` adds a bank card's Lahore deals from the bank's Peekaboo portal, in two steps:
1. **Plan** (on any computer with Node and Playwright): reads the card's list on the portal (the page you get by choosing the card, e.g. `meezan-web.peekaboo.guru/lahore/places/_all/all?…&associationTypeId=1740&card=mastercard-world-debit-card`) and every place's page, and writes the offers in the app's format: discount, days, cap, end date, branches with addresses, terms. Places the app already has keep their name and category, so the new offers join the same card. Branch coordinates go into `geo.json`, so the places appear on the map. Deals without Lahore branches (airlines, online shops) are marked "Online".
   ```
   cd freshness && LIST_URL='…' BANK='Meezan Bank' CARD_NAME='Mastercard World Debit Card' APP_CARD=meezan-world-debit APP_CARD_NAME='Meezan Bank Mastercard World Debit Card' APP_CARD_SHORT='Meezan World' APP_CARD_KIND=Debit node import-card.mjs plan imports/meezan-world-debit.json
   ```
2. **Apply**, after reviewing the plan and committing it under `freshness/imports/`: **Actions → Import card deals → Run workflow** with the plan's path. It adds the card and the offers to Firestore with the `FRESHNESS_SERVICE_ACCOUNT` key. Offers have fixed ids (`imp-<bank>-<place>-<deal>`) and existing documents are never overwritten, so running it again adds nothing twice. Each offer keeps the bank page it came from (`source`).

Add the card to `freshness/cards.json` too, so the freshness watcher checks it.

## Data export (encrypted)
The **Data export** GitHub Action (`.github/workflows/data-export.yml`) lets a Claude session (or you) read the app's data without making it public: it reads offers, cards, wallets, editor display names and the freshness report with the `FRESHNESS_SERVICE_ACCOUNT` key, encrypts them for an RSA public key given when it is started, and saves only the encrypted files, deleted after one day. The editor email list is not included. Because this repository is public, the data is never printed or saved unencrypted.

`freshness/fetch-export.sh <empty-folder>` does the whole round trip: it makes a key pair, starts the export, downloads the result and decrypts it into `data.json`; the private key never leaves that machine and is deleted afterwards. Only people with write access to the repository can start the export.
