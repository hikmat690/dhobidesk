# Dhobi Desk

Dhobi Desk is an installable order book for laundry and dry-cleaning shops. It keeps the existing mobile-first English/Urdu order workflow and adds shop accounts with cross-browser cloud sync through a Cloudflare Worker and D1.

## Run locally

```powershell
py -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/`. Service workers and installation require HTTPS or localhost. For local API integration, run `npx wrangler dev` in another terminal after configuring the Worker secrets and D1 binding.

## Shopkeeper workflow

1. Create an account with the shop name, a city and area selected from the owner-managed list (or a custom area), Pakistani mobile number, and a password, or sign in from another browser to restore the shop's cloud state.
2. Add one or more items to a token, then save it. Use the separate phone and token searches to find orders.
3. Mark an order ready to open the active WhatsApp message in `wa.me`; review it and send it manually. No message is sent automatically.
4. Edit orders, move them between Pending and Done, or restore deletions from the 30-day trash.
5. In Settings, shop name and login-synced city/area are read-only until **Edit**; **Save** updates the profile together. Signup validation appears under the field that needs correction. Edit rates and message templates there too. New installs start with one message template; more can be added. Urdu mode translates the built-in item names, order details, and message copy while numbers stay in English numerals.
6. Customer QR posters open `track.html?shopId=...`. Public tracking shows the token, item names and quantities, total, and only the phone's last four digits.

## Owner administration

`admin.html` is not linked from the shop app. It requires Worker secrets `ADMIN_ID`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET`, and provides an owner dashboard for shop accounts, activity counts, Pro dates, suspension, location lists, and sponsor configuration. Pro access is synced from the D1 subscription; URL flags cannot grant ad-free status. Rotate the admin password with `npx wrangler secret put ADMIN_PASSWORD` and the session secret with `npx wrangler secret put ADMIN_SESSION_SECRET`.

Shop state and credentials are stored in the Cloudflare D1 database configured by `wrangler.toml`. Passwords are PBKDF2 hashes and cannot be viewed from the admin panel. An owner can reset a shop password; the new value is shown only in the open reset window and is never stored as plaintext. The browser keeps a short-lived bearer session. Public tracking status is a separate sanitized record and never contains full phone numbers or private order notes. Central shop and sponsor changes use the authenticated Worker API. The admin Settings tab exports a JSON backup of the live shops list and provides support/payment details.

Cities and areas are managed dynamically in the admin Cities & Areas tab and stored in D1; the app does not embed a location catalogue. Sponsor ads are managed in the admin Sponsor ads tab and can target a specific area, city, or all shops nationally. Ads resolve in area, then city, then national order and must be active and unexpired. With no valid sponsor the sponsor slot stays empty. The shopkeeper app footer places the sponsor line on the left for eligible Free shops and always shows an English LTR WhatsApp help/sponsorship link to `03317253853` on the right; the slots stack on narrow screens.

Sponsor resolution comes from the Worker database in area, city, then national order. Only active sponsors with a valid current expiry date (or no expiry) are returned. Without a valid sponsor the placement is hidden. Pro shops do not see sponsor placements or WhatsApp attribution.

## Deploy

1. Install Wrangler and authenticate with Cloudflare.
2. Apply the D1 migrations: `npx wrangler d1 migrations apply dhobidesk-tracking --remote`.
3. Configure `ADMIN_ID`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET` as Worker secrets.
4. Deploy the API: `npx wrangler deploy`.
5. Deploy the static app: `npx wrangler pages deploy . --project-name=dhobidesk`.

The `migrations/` directory is the source of truth for the remote D1 schema. `shops.json` is retained as an empty compatibility file; central shop accounts are held in D1.

## Verify

Requires Node.js 18+. Run `npm test` for app, account, sync, admin, sponsor, and privacy behavior checks. Run `node --check worker.mjs` to verify Worker syntax.
