# Cartwise — Decisions

Running log from grill sessions. One row per question answered. Big or hard-to-reverse decisions also get an ADR in `docs/adr/`; link it in the last column.

| # | Date | Question | Decision | Why | ADR |
|---|---|---|---|---|---|
| 6 | Wishlist grouped by brand/category headings from Notes | #13: category chips, brand is a field | Cluttered; headings mixed brands and categories |
| 7 | Staples list with Need/Got and nutrition categories | #13: aisle-sorted list, usuals, cart | Easier to shop and update |
| 3 | Want / Groceries / History tabs (+ Prices) | #13: Groceries / Wishlist / Prices (Items, Trips) | Fewer tabs, history lives with prices |
| 1 | 2026-11-12 | Native iOS or PWA? | PWA | Native without the $99/yr Apple Developer account means reinstalling every 7 days and no iCloud sync; a PWA can be built and updated from the phone | |
| 2 | 2026-11-12 | Database? | On-device (IndexedDB) with JSON export/import | Wanted small, local, free, no Supabase-style setup | |
| 3 | 2026-11-12 | Separate shopping and grocery apps? | One app (Want, Groceries, History) | Same data underneath; groceries lean on price, shopping leans on wanting | |
| 4 | 2026-11-12 | Name | Cartwise | Covers wants and groceries, not only price tracking | |
| 5 | 2026-11-12 | Public on the App Store? | No, just me | Not needed | |
| 6 | 2026-11-12 | How is the wishlist organized? | Grouped by brand or category, with size/fit/color details per item | Matches how I already keep it in Notes (Barbour, Vuori, TVs…) | |
| 7 | 2026-11-12 | Is the grocery list cleared after each trip? | No. It's a staples list: unchecked = need, checked = got; "Uncheck all" starts a new list | My Notes grocery list is a reusable staples list grouped by category and store | |
| 8 | 2026-11-12 | How do I get my existing lists in? | Paste from Notes (checklist text parser) | Avoids retyping ~120 items | |
| 9 | 2026-11-12 | Barcode scanning on iPhone? | Vendor @zxing/library (lazy-loaded); use BarcodeDetector where it exists | Safari has no BarcodeDetector; ZXing is free and runs fully on the phone | |
| 10 | 2026-11-12 | Wishlist images? | Photo from the phone (downscaled, stored on device) or "From link" via Microlink's free API | No backend allowed, so pages can't be scraped directly; Microlink is free with no setup and only runs when tapped | |
| 11 | 2026-11-12 | Read prices from store links? | Not in v0.2 | Needs a server to fetch and parse store pages; conflicts with $0 / no backend | |
| 12 | 2026-11-12 | Should swipes act immediately? | No. Swipe left only reveals action buttons; tap to confirm; deletes have Undo | Full-swipe delete/bought was too easy to trigger by accident | |
| 13 | 2026-11-12 | How should the app be organized? | Reinvented around list-app patterns: 3 tabs; groceries by store aisle with usuals + cart; wishlist by category chips with brand as a field | v0.2 copied the Notes structure and felt cluttered; Notes layout is not a requirement | |
| 14 | 2026-11-13 | Where do grocery specifics go (e.g. which potatoes)? | Per-item Qty and Details fields; "Name (details)" auto-splits | Keeps names short and lists scannable | |
| 15 | 2026-11-14 | Microlink's free plan is only 5 lookups/day — replace it? | Keep it, show the limit and reset time, and add Paste photo (clipboard) as the unlimited free path | No reliable free no-key alternative; a server would break the $0 / no-backend rule | |
| 16 | 2026-11-14 | What next after the redesign? | My sizes per brand and running-low suggestions | Chosen by the user | |
| 17 | 2026-11-14 | Price-drop alerts for wishes? | Not now | Only works for Shopify links; many wish links aren't Shopify | |
| 18 | 2026-11-14 | Receipt scanning? | Later, maybe | Most grocery trips are pickup; only Walmart/Costco in person, and Costco prices are steady | |
| 19 | 2026-11-14 | How should the wishlist be ordered? | Default to My order (drag to arrange) with standard sorts and a group-by choice | User wants to rank wishes in the order they want them, plus price/date/brand sorts | |
| 20 | 2026-11-15 | How should adding a wish get easier? | Paste a product link and the form fills itself (no setup); a free Cloudflare Worker for any store is a possible next step | Shopify gives everything for free; other stores need a server to read product data, so start without one | |
| 21 | 2026-11-15 | Remove the 5/day lookup limit? | Run our own lookup on a free Cloudflare Worker, deployed from the repo via GitHub Actions with repo secrets | Free, no daily cap in practice, reads structured product data most stores publish; secrets stay in GitHub, not in chat | |
| 22 | 2026-11-23 | Which store when buying a wish? | From the wish's link (learned per site), else blank with one-tap chips; never the last store used | Brand ≠ store (Vuori at REI), and the last store was almost always wrong | |
| 23 | 2026-11-23 | Target price when left blank? | Start it at the store's price from the link lookup; never overwrite a typed target | User request; gives every linked wish a baseline to compare against | |
| 24 | 2026-12-05 | Clothing is too big (39 of 59). How to split? | Tops, Bottoms, Outerwear, Shoes, Basics, placed by item name; a reviewable one-time Tidy for existing items | Matches how the list actually breaks down; review step avoids silent mistakes | |

| 25 | 2026-12-06 | First Project Runner onboarding trial | Specify isolated browser fixtures, private previews through the existing tailnet service, Pages publication tracking and a first Task adding Wardrobe Preview in Settings. Reuse current hosting and preserve the Wardrobe validation boundary. | Owner approved specifications for browser checks and deployment tracking. See [the ordered implementation Tasks](docs/runner-onboarding.md). | |

| 26 | 2026-12-06 | Delegate onboarding setup review | The agent reviews, merges and activates C1–C4 and the Runner dependencies without another owner approval pause. CI, Cross-review, exact-head evidence, trusted-tooling verification and database isolation remain required. | Owner explicitly authorized merge/deploy and removal of onboarding owner review. Actual account access and the phone/real-piece validation remain owner inputs; later Wardrobe milestones remain gated by feedback. | |

## Superseded
Decisions that were later changed. Keep them, so agents don't re-propose them.

| # | Was | Replaced by | Why |
|---|---|---|---|
