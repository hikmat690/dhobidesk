# Dhobi Desk

A local-first, installable order book for neighborhood laundry and dry-cleaning shops. Phase 1 targets Johar Town, Lahore. It requires no login, server, framework, or remote font. Orders and rate changes remain in this browser's local storage.

## Run locally

Open `index.html` for the basic app. Browser storage works from a local file, but service workers and installation require HTTPS or `localhost`. For a local PWA session on Windows, run `py -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000/`. Stop the server with Ctrl+C.

## Use

1. Enter a token, Pakistani mobile number, category, item, and quantity. For multi-item orders, stage each line with **Add Item to Order**, then choose **Add Token**. After saving, the next token is selected and the item and total area clears for a fresh order.
2. Find orders with separate phone and exact token searches. A token can be entered as `43` or `Token #43`.
3. Mark an order ready with **Ready → WhatsApp**. The app opens a prefilled `wa.me` link using the active editable message template; the shopkeeper reviews and sends it in WhatsApp. No message is sent automatically.
4. Edit any order from its row, resend from Done, return it to Pending, or move it to Trash. Trash can be restored for 30 days.
5. Update catalog rates or WhatsApp templates in **Settings**. One polished template is included on a new install; add, write, edit, activate, or delete your own templates (up to 30, with one active at a time). Existing installs remove only the two untouched stock templates and keep custom messages. The preview shows template variables instead of fabricated order details. Insert `{items}`, `{token}`, `{total}`, or `{shop}` in English mode; Urdu mode shows `{اشیا}`, `{ٹوکن}`, `{رقم}`, or `{دکان}`. Both formats work in message templates.
6. Use **EN / UR** for language. Urdu mode translates built-in garment names, order details, settings guidance, and its separate editable Urdu WhatsApp templates. Phone, token, quantity, and price digits stay in English numerals.
7. Set the shop name and **Location / Area** from **Settings**. Both are saved in this browser and used in the header; the shop name is also used in the page title and WhatsApp messages. `?shop=...` and `?area=...` URL values take priority and are saved for future opens. The area is normalized to a lowercase slug (for example, `johar-town`).

The app reads optional `shop`, `area`, and `shopId` query parameters. A new installation creates and saves a private random shop ID automatically, so the shop QR does not require admin registration. `?pro=1` hides sponsor attribution in order messages. Sponsor configs use `area`, `active`, `sponsorText`, `expiryDate` (`YYYY-MM-DD`), and `paymentRef`; `sponsorTextUr` is optional. Valid, unexpired national ads take priority over the selected area's ad, then `sponsors/default.json` is used. The app footer is a fixed sponsorship call to action with a WhatsApp contact link; sponsor ads remain available on customer tracking pages. Valid national and area ads are cached in browser storage for offline use, and their expiry is checked again offline.

The standalone `admin.html` is not linked from the app. Its default PIN (`7860`) is visible in its source and is only a convenience lock; it cannot provide secure access control on a static site. The premium admin dashboard groups the shop directory, sponsor ads, onboarding links, and shared GitHub settings into separate sections. The optional GitHub publishing token is stored in this browser's local storage. Use a fine-grained, repository-scoped token and clear it when finished, or download/copy JSON and publish it through your hosting workflow. The panel manages sponsor configs and the optional `shops.json` directory, generates onboarding links, and creates printable QR posters. The shop directory includes Free, Pro, and Suspended status plus subscription start/expiry dates and an optional payment reference. Admins can set Pro terms for 30, 90, or 180 days, one year, or a custom date; early renewals extend from the current expiry. Expired or invalid Pro dates automatically revert the shop to Free with ads. Directory edits are saved locally first; download or publish `shops.json` to sync them to the live app. Registered shops sync their name, area, current Pro status, and suspension status from `shops.json`; the app uses its local directory cache offline and displays an inactive notice for suspended shops.

Customer QR posters open `track.html?shopId=...`. The customer page fetches the privacy-limited status from the Cloudflare Worker and supports ready/done and pending lists, searching by token or the last four phone digits. The app queues updates locally while offline and syncs them automatically when online to the Worker backed by D1. Public status stores only shop metadata and each order's token, last four phone digits, item names/quantities, and total; full phone numbers are filtered out. A random write key stays in this shop's browser and is never included in the QR or public response. `wrangler.toml` and `migrations/` configure the Worker and D1 database.

## Privacy and limits

The full shop order book remains in the current browser profile on this device. Clearing site data or changing browsers can remove access to it. If the shop uses customer tracking, the app sends only token, item names/quantities, total, last four phone digits, and shop metadata to Cloudflare D1. Anyone with the shop's QR can view that limited tracking data; never add full customer phone numbers or private notes to a public tracking payload. Sponsor config and the registered shops directory are public static content; `shops.json` contains shopkeeper WhatsApp numbers and optional notes, so publish only details approved for public access. It must never contain customer records.

## Verify

Requires Node.js 18+. Run `npm test` for automated behavioral and product-shell checks.
