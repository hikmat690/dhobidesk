# Dhobi Desk

A local-first, installable order book for neighborhood laundry and dry-cleaning shops. Phase 1 targets Johar Town, Lahore. It requires no login, server, framework, or remote font. Orders and rate changes remain in this browser's local storage.

## Run locally

Open `index.html` for the basic app. Browser storage works from a local file, but service workers and installation require HTTPS or `localhost`. For a local PWA session on Windows, run `py -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000/`. Stop the server with Ctrl+C.

## Use

1. Enter a token, Pakistani mobile number, category, item, and quantity. For multi-item orders, stage each line with **Add Item to Order**, then choose **Add Token**. After saving, the next token is selected and the item and total area clears for a fresh order.
2. Find orders with separate phone and exact token searches. A token can be entered as `43` or `Token #43`.
3. Mark an order ready with **Ready → WhatsApp**. The app opens a prefilled `wa.me` link using the active editable message template; the shopkeeper reviews and sends it in WhatsApp. No message is sent automatically.
4. Edit any order from its row, resend from Done, return it to Pending, or move it to Trash. Trash can be restored for 30 days.
5. Update catalog rates or WhatsApp templates in **Settings**. Three templates are included; add, edit, activate, or delete templates as needed (up to 30, with one active at a time). Insert `{items}`, `{token}`, `{total}`, or `{shop}` in English mode; Urdu mode shows `{اشیا}`, `{ٹوکن}`, `{رقم}`, or `{دکان}`. Both formats work in message templates.
6. Use **EN / UR** for language. Urdu mode translates built-in garment names, order details, settings guidance, and its separate editable Urdu WhatsApp templates. Phone, token, quantity, and price digits stay in English numerals.
7. Set the shop name and **Location / Area** from **Settings**. Both are saved in this browser and used in the header; the shop name is also used in the page title and WhatsApp messages. `?shop=...` and `?area=...` URL values take priority and are saved for future opens. The area is normalized to a lowercase slug (for example, `johar-town`).

The app reads optional `shop`, `area`, and registered `shopId` query parameters. `?pro=1` hides sponsor UI and excludes sponsor copy from WhatsApp messages. Sponsor configs use `area`, `active`, `sponsorText`, `expiryDate` (`YYYY-MM-DD`), and `paymentRef`; `sponsorTextUr` is optional. Valid, unexpired national ads take priority over the selected area's ad, then `sponsors/default.json` is used. Valid national and area ads are cached in browser storage for offline use, and their expiry is checked again offline. The service worker uses network-first requests with a cache fallback for sponsor JSON, `shops.json`, and public status JSON.

The standalone `admin.html` is not linked from the app. Its default PIN (`7860`) is visible in its source and is only a convenience lock; it cannot provide secure access control on a static site. The optional GitHub publishing token is stored in this browser's local storage. Use a fine-grained, repository-scoped token and clear it when finished, or download/copy JSON and publish it through your hosting workflow. The panel manages `shops.json`, generates onboarding links, and creates printable QR posters. Shops with a matching `shopId` sync their name, area, Pro plan, and status from that file; the app uses its local directory cache when offline and displays an inactive notice for suspended shops.

Customer QR posters open `track.html?shopId=...`. The public page fetches `status/<shopId>.json`, supports ready/done and pending lists, and searches by token or the last four phone digits. Public status files contain only shop metadata and each order's token, last four phone digits, item names/quantities, and total; never add full phone numbers or other customer details there. The app queues these privacy-safe payloads locally and updates GitHub when online if GitHub publishing settings are present in that browser. With a static site, every client that should upload status would need a publishing credential; do not distribute a repository token to shopkeeper/customer browsers. A backend or trusted relay is needed for secure multi-shop writes.

## Privacy and limits

This MVP stores shop preferences, settings, and customer orders only in the current browser profile on this device. Clearing site data or changing browsers can remove access to it; there is no order sync or backup in Phase 1. Sponsor config and the registered shops directory are public static content when hosted; `shops.json` contains shopkeeper WhatsApp numbers and optional notes, so publish only details approved for public access. It must never contain customer records.

## Verify

Requires Node.js 18+. Run `npm test` for automated behavioral and product-shell checks.
