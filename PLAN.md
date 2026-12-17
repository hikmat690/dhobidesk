# Product roadmap

## Phase 1 — Dhobi Desk shop accounts and order book
- Keep the mobile-first English/Urdu order book, multi-item tokens, editable rates and WhatsApp templates, token/phone search, ready/done flow, and recoverable 30-day trash.
- Register each shop with a name, area, Pakistani phone number, and password. Store password hashes and shop account/order state in Cloudflare D1. Use signed, expiring sessions and sync state across browsers. No customer data is included in owner analytics or sponsor records.
- Show owner-only shop totals, daily active shops, order counts, WhatsApp click counts, area, plan, and last activity in the protected admin dashboard. Support Free, Pro with an expiry date, and suspended status; only the D1 subscription can grant Pro.
- Manage cities and areas in the protected Admin panel. Shop registration, shop settings, onboarding links, and sponsor targeting read the D1 location catalogue; shops may also save a custom area under a selected city.
- Keep the owner directory focused on shop contact, plan, renewal, status, and actions. Passwords remain one-way PBKDF2 hashes and are never exposed in the table; the owner can reset one and copy the new temporary value from the active reset dialog.
- Record only aggregated event counts for order creation, WhatsApp opens, and daily activity. WhatsApp remains a user-initiated `wa.me` flow; the app does not send messages in the background.
- Keep customer tracking separate from the private order book. Public QR data contains only shop name/area, token, item names and quantities, total, and the phone's last four digits.
- Resolve paid sponsor ads as area, then city, then national. Enforce active and expiry checks; admin can add/edit/toggle/delete ads through the authenticated API. Pro shops see no sponsor placements or message attribution, and no ad is shown when no valid sponsor is configured.
- Show a fixed split footer: active sponsor copy on the left for Free shops, and an always-visible English LTR help/sponsorship WhatsApp link on the right. On narrow screens the slots stack. Admin Settings shows official contact/pricing and exports the live shop list as JSON.
- Use Cloudflare Pages for static assets and a Cloudflare Worker backed by D1 for accounts, sync, analytics, sponsorship configuration, and admin actions. Cache the static app shell for offline starts; queue order updates locally and sync when online.

## Phase 2 — Shop operations
- Add staff roles and access only after defining data ownership, account recovery, and audit requirements.
- Evaluate backups, conflict handling, export, and account recovery for shop data.
- Consider inventory, credit tracking, and reminder workflows with explicit user actions.

## Phase 3 — Other neighborhood businesses
- Adapt the reusable workflow for cobblers, key makers, optical shops, picture framers, and stamp typists, with trade-specific catalogs and statuses.
