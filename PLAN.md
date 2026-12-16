# Product roadmap

## Phase 1 — Johar Town MVP + hyper-local sponsor engine
- Offline-capable, zero-login order entry for neighborhood dhobis and walk-in cleaners, including multi-item orders on one token.
- English/Urdu UI, editable rates and up to 30 WhatsApp templates (one polished default and one active at a time), token and phone search, phone validation, ready/done workflow, recoverable 30-day trash, and user-initiated WhatsApp messages. Template previews show variables without fabricated sample orders. Urdu mode localizes built-in garment names and message copy while keeping numeric entry and display in English numerals.
- Resolve sponsor configs in national, selected local area, then default priority. Require active status, a one-line sponsor message, and a valid future-or-today expiry date. Cache valid national and area configs for offline use and enforce expiry from cache. Hide sponsor placements and message attribution in Pro mode.
- Allow each shop to set a local area slug in Settings or via `?area=...`; persist it locally and show its formatted name in the header. Provide a standalone static `admin.html` premium dashboard for the registered-shop directory, sponsor JSON management, optional shared GitHub publishing, and onboarding links. Its PIN is a convenience lock only; static hosting cannot provide strong admin authentication.
- Maintain an optional `shops.json` registered-shop directory from the admin panel with validated Pakistani WhatsApp numbers, Free / time-limited Pro / Suspended status, subscription start and expiry dates, payment reference, search, edit/delete, export, and GitHub publishing. Offer 30, 90, 180-day, one-year, and custom terms; early renewals extend from the current expiry, and expired or invalid Pro dates revert to Free with ads. Resolve `?shopId=...` against the online directory or local cache so registered shops can sync their name, area, current Pro/status settings, and suspended notice. The static directory is public and must not include customer records.
- Give unregistered shops a random persistent `shopId` automatically and provide a self-contained QR SVG that opens the public `track.html` page without admin approval. Store a random per-shop write key only in that shop's browser; queue privacy-limited updates offline and retry automatically through the Cloudflare Worker + D1 API when online. The public data contains only shop metadata, token, items/quantities, total, and last four phone digits. Full phone numbers remain in local browser storage.
- Keep the order book and preferences local to the browser. The separate public tracking feed is hosted in Cloudflare D1 and visible to anyone who scans the shop's QR; never send full customer phone numbers or private notes there. Static hosting over HTTPS enables service workers and installation.

## Phase 2 — Pro cloud sync and counter operations
- Optional Pro cloud sync with explicit consent, conflict handling, backups, and clear data ownership.
- Multi-staff Counter/Press view for intake, work status, and handoff.
- Udhar / pending bill tracking and customer reminder workflows with explicit human initiation.
- Evaluate privacy, security, costs, and connectivity before selecting any backend.

## Phase 3 — Horizontal neighborhood templates
- Adapt the reusable local-first workflow for Mochi/Cobblers, Key Makers, Optical Shops, Picture Framers, and Stamp Typists.
- Per-trade catalogs and status labels, preserving accessibility, offline use, and straightforward data export.
