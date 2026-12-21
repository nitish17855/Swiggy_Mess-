# Mess+ · Swiggy Food discovery

## Use the app

1. Open [Plan dinner](http://localhost:4182/operator) while the local server is running. To start it again, run `npm start` from the project folder. This workspace is set to production discovery on port 4182.
2. Check dinner and choose **Edit menu** if needed. Press **Connect Swiggy** and complete sign-in on Swiggy’s own page. Keep your phone, OTP and sign-in screens private.
3. Press **Find restaurants**. Pick an open restaurant. Mess+ opens the menu and checks the suggested curry automatically. To change the restaurant search, edit the cuisine or restaurant field.
4. Review the preview. **View restaurant menu** shows categories. **How we found it** shows the MCP calls and source. Select **Publish to students**, then **View as student**.
5. For an offline rehearsal choose **Try sample restaurants instead**. A reproducible example is to enter `Rice, Chana masala, Roti`, select **Find sample restaurants**, and choose **Tiffin Lane**. Rajma appears on the student screen after publication.

A published dinner stays locked. **New dinner** asks before resetting simulated payments and pickup codes. The original sample process on 4174 keeps its own reservations. Its **Connect Swiggy** button opens the new sign-in page on 4182.

The updated app connects Operator discovery to the published Student meal. It uses the same batch, payment simulation, kitchen, pickup, QR and refund flows. No cart, order, payment or customer-address tools are allowed. The existing 125 g, ₹59 and cost model are hypothetical campus terms. They carry no restaurant agreement or savings claim.

## Choose a source

| FOOD_PROVIDER | Source | Evidence to show |
|---|---|---|
| mock | Local SDK with fictional data, no credentials | Local MCP simulator or explicitly labelled direct fixtures |
| staging | https://mcp-staging.swiggy.com/food | Successful calls on Swiggy staging, with seeded results |
| live | https://mcp.swiggy.com/food | Successful production calls with a real account and serviceable location |

A configuration value, OAuth redirect or successful tool listing alone cannot establish a successful restaurant search. **How we found it** shows the active source, session status, latest attempts, result counts and elapsed times including transport setup. Counts are returned records before eligibility checks. A blocked attempt did not dispatch a tool. A failed attempt leaves the provider unchanged. The switch to local examples is manual and affects the whole local demo. Select **Connect Swiggy** to return to remote discovery. Switching clears incompatible drafts while preserving published batches.

## Optional configuration for a new installation

Use a fresh PowerShell terminal in the project root. The example below uses Express on port 4182 to coexist with the offline preview on 4181. If dependencies are missing, run `npm install` first.

```powershell
if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
```

Edit the following entries in the local, ignored `.env`. Use the [public NIT Jamshedpur campus reference](https://www.wikidata.org/wiki/Q12062406), or supply both campus pickup coordinates to override it. The preset represents the campus generally. Service at a particular hostel gate may vary. Leave the endpoint and client ID empty to select the official endpoint by mode and use dynamic registration.

```dotenv
FOOD_PROVIDER=staging
PORT=4182
SWIGGY_OAUTH_REDIRECT_URI=http://localhost:4182/api/connect/swiggy/callback
SWIGGY_CAMPUS=nit-jamshedpur
SWIGGY_LATITUDE=
SWIGGY_LONGITUDE=
SWIGGY_MCP_URL=
SWIGGY_CLIENT_ID=
SWIGGY_REMOTE_PRICE_UNIT=unknown
SWIGGY_TIMEOUT_MS=15000
```

Use `FOOD_PROVIDER=live` for a real production search when available. If Swiggy has issued a client ID, use that ID with its exact approved callback. Leave retail units unknown until Swiggy confirms the unit for the relevant response. The UI withholds unverified retail prices. Never set tokens, OTPs, phone numbers, home addresses or client secrets in this file.

```powershell
npm run build
npm start
```

Check the printed mode and port. Existing shell environment variables take priority over the file. Restart Node after changing configuration. Restarting clears sign-ins and demo state. For the alternative Vite development workflow use the original Express port 4174 and set the callback to `http://localhost:5173/api/connect/swiggy/callback` before running `npm run dev`.

## Sign in

1. Open [Operator](http://localhost:4182/operator) using the exact host and port from the callback. Use the same browser throughout.
2. Select **Connect Swiggy**. The server checks the callback origin, discovers OAuth metadata and uses dynamic registration when needed. It requests `mcp:tools` and generates a single-use state and S256 PKCE challenge.
3. Complete phone, OTP and consent only on Swiggy's hosted screen. Keep the sign-in, address bar and browser developer tools out of the recording.
4. On return to `/operator?auth=connected`, Mess+ has verified state and exchanged the code using a server-side JSON request. An HttpOnly session cookie links the browser to in-memory tokens. A signed-in session still needs a successful tool response. The server refreshes expiring tokens and retries authentication once on a 401. **Disconnect Swiggy** clears the local session.
5. If the provider rejects a callback, confirm the exact scheme, hostname, port and path against your registration. For 403, check Food access. For 429, wait for the displayed retry interval. DNS errors require a reachable provider host. Do not substitute an arbitrary endpoint.

Swiggy documents [OAuth and localhost callbacks](https://mcp.swiggy.com/builders/docs/start/authenticate/) and [access requirements](https://mcp.swiggy.com/builders/docs/operate/access/). The published onboarding route includes callback allowlisting, seeded staging and at least 48 hours of healthy staging before production access. Check any competition-specific entitlement with the organisers or use [Builders Club access](https://mcp.swiggy.com/builders/access/). Registration alone does not grant production approval.

## What each call does

- [search_restaurants](https://mcp.swiggy.com/builders/docs/reference/food/search_restaurants/) uses the campus location and cuisine or restaurant query. Only open restaurants with verified IDs are selectable.
- [get_restaurant_menu](https://mcp.swiggy.com/builders/docs/reference/food/get_restaurant_menu/) loads the selected restaurant's menu, including nested categories.
- [search_menu](https://mcp.swiggy.com/builders/docs/reference/food/search_menu/) uses that restaurant ID, location, dish query and vegFilter=1. Publication requires a dish ID, matching restaurant, confirmed vegetarian status and stock. A conflict with the retrieved menu blocks publication. Scoped results can supply omitted dishes when the browse menu is partial. Remote selections expire after five minutes.

The recommendation rules support chana masala, rajma masala and paneer butter masala. They use English dish names and common transliterations to avoid repeating an ingredient already in dinner. The photographs are illustrations.

## Competition recording

Start after sign-in. Show the meal and the suggested ingredient gap, run the three searches, and pause on the inspector. Follow the dish from preview to Student in a single take. Open **Why this side?** and explain that discovery supplied the kitchen and dish, while ₹59 and the batch are a campus simulation. If using staging, say “Swiggy staging with seeded data”. If using mock, say “local MCP simulator with fictional data”. Use “live” only after the production inspector shows successful calls. The offline example works with **Tiffin Lane → Rajma masala**.

## Local evidence

Run `npm run lint`, `npm run build`, `npm test` and `npm run test:e2e`. The remote contract tests inject controlled HTTP responses into the real SDK and OAuth manager. They make no upstream calls. The browser test writes a sanitized simulator trace to `.qa/mcp/evidence.json` plus private desktop and mobile screenshots. These files stay outside public assets. Never publish credentials, campus coordinates, session cookies, raw provider bodies or pickup credentials.