# Mess+ · Student Dinner Concept

**Tagline:** *Keep the rice. Change the curry.*

An independent student concept for **Swiggy Food for Thought 2.0 (NIT Jamshedpur)**. A hostel resident can add one restaurant side to the mess dinner they already have, pay individually, and collect their own sealed portion from one shared campus drop.

> **Important disclaimer:** Mess+ is a **student concept · simulated checkout**. It is not affiliated with, endorsed by, or approved by Swiggy, NIT Jamshedpur, or any restaurant. Orders, payments and pickup are simulated. The default offline mode needs no account. Optional official Food MCP discovery uses Swiggy-hosted OAuth. See the [configuration, sign-in and recording guide](docs/SWIGGY-MCP.md).

---

## Start here

The configured private preview opens at [Plan dinner](http://localhost:4182/operator). Choose **Connect Swiggy**, finish sign-in with Swiggy, select **Find restaurants**, then choose an open restaurant. Mess+ checks the menu and searches for your side. Review it and select **Publish to students**. **Try sample restaurants instead** runs the same flow offline.

## Quick Start (Windows / macOS / Linux)

No `.env`, Docker, Unix shell commands, global CLIs, database, or API keys are required.

```bash
npm ci
npm run dev
```

Open **`http://localhost:5173`** in your browser.

- Vite serves the React UI on `http://localhost:5173` and proxies `/api` (including unbuffered SSE) to the Express server on `http://127.0.0.1:4174`.
- One root command (`npm run dev`) starts both processes, propagates errors, and terminates children cleanly on exit.

### Production Build Preview

```bash
npm run build
npm start
```

Open the localhost URL printed by the server (port 4174 by default, or the port in your local file). Express serves built static files, `/api/*`, and SPA fallback (unknown `/api/*` paths return JSON `404` and are never swallowed by `index.html`).

---

## Role Views (Demo Navigation)

| Route | View | Purpose |
| --- | --- | --- |
| `/student` | **Student** | Dinner decision, overhead mess thali & chana bowl toggle, ₹59 add-on vs dignified ₹0 mess-only choice |
| `/student/review` | **Review** | Fixed qty 1 checkout confirmation (`Demo payment · No money will move`) |
| `/student/order` | **My reservation** | Live timeline, single-use 6-digit pickup code & local QR token (only after Counter A handoff), or refund status |
| `/kitchen` | **Kitchen** | Single consolidated batch ticket issued *only* after cutoff when paid count >= 15 |
| `/pickup` | **Pickup** | One shared trip handoff to Counter A, individual 6-digit verification, simulated scan & replay protection |
| `/operator` | **Operator** | Pairing (MCP discovery), Batch ledger & anonymised event log, Economics calculator |

[Private walkthrough and recording cues](docs/ASTRA-WALKTHROUGH.md)

The **Demo tools** drawer in the header provides deterministic scene switching, paused demo clock display, `Jump to 6:30 PM`, `Finish simulated refunds`, `Fail next payment`, `Simulate 14 other residents joining`, role links, and **Recording view** (`Esc` exits).

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express API (`4174`) + Vite dev server (`5173`) |
| `npm run build` | Build production React bundle into `client/dist` |
| `npm start` | Serve built app + API from Express on `PORT \|\| 4174` |
| `npm test` | Run isolated unit, domain, economics, MCP SDK, fake-OAuth, and HTTP integration tests (`node --test`) |
| `npm run test:e2e` | Run Playwright browser tests on isolated port `4199` (also writes private `.qa/` screenshots) |
| `npm run lint` | Run ESLint across `server`, `client/src`, `tests`, and `scripts` |

---

## State & Reset Behavior

- A single Node.js process holds demo state in memory and starts with **One more needed** in mock mode (14 simulated payments, minimum 15, capacity 20). Staging and live start with an empty draft.
- Refreshing any browser tab restores state from the server.
- Multiple tabs sync automatically via Server-Sent Events (`/api/events`) with polling fallback.
- Switching or resetting a scene advances a `generation` ID, immediately invalidating old requests, dialogs, and pickup codes.
- Restarting the Node process resets the demo to its initial state and clears any in-memory OAuth sessions.

---

## API Reference (Local Demo Only)

All JSON POST routes enforce strict Zod schemas (unknown fields such as client-supplied prices, roles, quantities, or raw tool names are rejected with `400`).

| Method & Path | Payload / Notes |
| --- | --- |
| `GET /api/health` | Health status, active source mode, no secrets |
| `GET /api/state` | Public demo snapshot (no private pickup credentials or tokens) |
| `GET /api/student/me` | Featured student reservation & own pickup code/token only when `AT_COUNTER` |
| `GET /api/events` | Server-Sent Events invalidation hints + 15 s heartbeats |
| `POST /api/student/preference` | `{ messOnly: boolean }` |
| `POST /api/student/reservations` | `{ batchId, generation }` + `Idempotency-Key` header |
| `POST /api/demo/scene` | `{ scene }` (`one-more`, `missed-min`, `plan-dinner`, `final-portion`, `sold-out`, `ready-to-collect`, `no-suitable-side`, `discovery-unavailable`) |
| `POST /api/demo/action` | `{ generation, action }` (`seed14`, `failNextPayment`, `closeWindow`, `finishRefunds`, `clearDiscoveryFault`, `simulateScanFeatured`, `replayLastScan`) |
| `POST /api/kitchen/action` | `{ batchId, generation, action }` (`start` \| `pack`) |
| `POST /api/pickup/action` | `{ batchId, generation, action }` (`collectBatch` \| `confirmHandoff`) |
| `POST /api/pickup/redeem` | `{ batchId, generation, code }` OR `{ batchId, generation, token }` |
| `GET /api/food/status` | Source label, transport status, allowed tools, redacted inspector log |
| `POST /api/food/restaurants` | `{ query, offset? }` (`search_restaurants`) |
| `POST /api/food/menu` | `{ restaurantId, page?, pageSize? }` (`get_restaurant_menu`, `pageSize <= 8`) |
| `POST /api/food/dishes` | `{ restaurantId, query, vegOnly?, offset? }` (`search_menu`) |
| `POST /api/food/use-local` | Explicitly revert to local MCP simulator examples without mutating paid batches |
| `POST /api/food/enable-swiggy` | Explicitly switch sample discovery to the configured Swiggy source or live campus preset with `{confirm:true}` |
| `POST /api/food/use-configured` | Return to the configured provider after choosing examples |
| `POST /api/operator/menu` | `{ generation, messItems }` sets the menu before publishing |
| `POST /api/operator/draft` | `{ generation, sourceSelectionId }` (server resolves from previously seen eligible dish) |
| `POST /api/operator/open` | `{ generation, draftId? }` (opens batch at `0` paid in `plan-dinner` only) |
| `GET /api/connect/swiggy/start` | Owner-initiated OAuth 2.1 PKCE start (staging/live only; returns `400` in mock) |
| `GET /api/connect/swiggy/callback` | One-time state verification, token exchange, clean redirect to `/operator` |
| `POST /api/connect/swiggy/disconnect` | Clears session tokens without affecting demo state |

---

## Illustrative Scenario Assumptions

All values live in `server/src/config/defaults.js`:

- **Campus / residence:** NIT Jamshedpur · Hostel H (example location)
- **Service date / clock:** 21 December 2026, paused at `6:20 PM IST` (`Asia/Kolkata`)
- **Cutoff / ready / pickup:** `6:30 PM` / `7:05 PM` / `7:20–7:40 PM IST` at `Mess entrance · Counter A (proposed)`
- **Example mess plate:** Steamed rice, dal tadka, lauki sabzi, two rotis
- **Proposed add-on:** Chana masala, 125 g, vegetarian, medium spice, `₹59` total per student
- **Kitchen:** Campus Curry Co. (fictional demo kitchen); example mock retail price `₹75` (serving size unspecified — no savings claim)
- **Batch economics model (illustrative):** `₹43` kitchen payout incl. packaging, `₹6` other variable costs, `₹120` shared trip & staffed handoff, minimum `15`, capacity `20` (break-even `12` in base case vs operating minimum `15`)

All anonymous demo activity is excluded from research data. No invented survey responses, testimonials, verified savings, or claimed partnerships are displayed.

---

## Troubleshooting

- **Port 4174 or 5173 already in use:** Stop the existing process or set `PORT=4180` before running `npm start` (note: `npm run dev` proxies `/api` to `PORT || 4174` while Vite binds `5173`).
- **Cannot connect to Swiggy in mock mode:** Expected — mock mode makes zero external requests. See [`docs/SWIGGY-MCP.md`](docs/SWIGGY-MCP.md) to configure staging or live later.
- **Playwright browsers missing:** Run `npx playwright install chromium` once, then `npm run test:e2e`.