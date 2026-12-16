# Product roadmap

## Phase 1 — Johar Town MVP + hyper-local sponsor engine
- Offline-capable, zero-login order entry for neighborhood dhobis and walk-in cleaners, including multi-item orders on one token.
- English/Urdu UI, editable rates and up to 30 WhatsApp templates (one active at a time), token and phone search, phone validation, ready/done workflow, recoverable 30-day trash, and user-initiated WhatsApp messages. Urdu mode localizes built-in garment names and message copy while keeping numeric entry and display in English numerals.
- Resolve sponsor configs in national, selected local area, then default priority. Require active status, a one-line sponsor message, and a valid future-or-today expiry date. Cache valid national and area configs for offline use and enforce expiry from cache. Hide sponsor placements and message attribution in Pro mode.
- Allow each shop to set a local area slug in Settings or via `?area=...`; persist it locally and show its formatted name in the header. Provide a standalone static `admin.html` for sponsor JSON export/copy, optional GitHub publishing, and onboarding links. Its PIN is a convenience lock only; static hosting cannot provide strong admin authentication.
- Maintain a `shops.json` registered-shop directory from the admin panel with validated Pakistani WhatsApp numbers, Free / Pro / Suspended status, search, edit/delete, export, and GitHub publishing. Resolve `?shopId=...` against the online directory or local cache so live shop name, area, and Pro/status settings can be previewed and synced. The static directory is public and must not include customer records.
- Provide a public `track.html` page and self-contained QR SVG for each registered shop. Publish only last-four phone digits, token, item names/quantities, and total in `status/<shopId>.json`. Queue GitHub updates offline and retry online when the current browser has publishing settings; static client-side publishing credentials are not a secure multi-shop sync mechanism.
- Local-only storage; customer information stays on the device. Static hosting over HTTPS enables service workers and installation.

## Phase 2 — Pro cloud sync and counter operations
- Optional Pro cloud sync with explicit consent, conflict handling, backups, and clear data ownership.
- Multi-staff Counter/Press view for intake, work status, and handoff.
- Udhar / pending bill tracking and customer reminder workflows with explicit human initiation.
- Evaluate privacy, security, costs, and connectivity before selecting any backend.

## Phase 3 — Horizontal neighborhood templates
- Adapt the reusable local-first workflow for Mochi/Cobblers, Key Makers, Optical Shops, Picture Framers, and Stamp Typists.
- Per-trade catalogs and status labels, preserving accessibility, offline use, and straightforward data export.
