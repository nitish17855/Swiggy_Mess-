# Mess+ · NIT Jamshedpur student prototype

Open [the local site](http://localhost:4210/). Use Node 20.20+ and the project root. On a new checkout run `npm ci` once. Run `npm run dev` to serve React and the API together on loopback. For a production build stop the dev process, run `npm run build` and then `npm start`. One local process holds the single-student demo, cart, order, OAuth and timer state in memory. Refresh keeps the state. Restart clears it.

The new client is in `consumer/`. The server entry is `server/src/campus.js`. Prior screens and their documentation remain separate in `client/` and `docs/previous-README.md`. Older environment keys PORT and FOOD_PROVIDER do not control the consumer app. Do not record the old ports.

Demo time starts immediately with 14 simulated participants. Set `MESS_SCHEDULE=clock` to use IST dinner times (noon analysis, 2 PM publication, 6:30 PM cutoff, 7:20 PM pickup). Use `MESS_DEMO_DAY=tuesday` for the rehearsal script. Use the active CAMPUS_PORT in all links and callbacks.

## Live discovery

1. Open [Mess+](http://localhost:4210/mess) in one normal browser tab. Choose **Connect Swiggy** beside the menu source, or open **Student**. This starts Swiggy-hosted sign-in. Keep consent, phone and OTP off the recording.
2. Complete consent and return to the same browser. The exact callback is `http://localhost:4210/api/connect/swiggy/callback`. The site refreshes the restaurant query. It uses the public campus area for discovery only. The pickup gate is illustrative.
3. Mess+ ranks open restaurants by rating and distance and checks for a complementary vegetarian curry. To restrict live selection privately, set `MESS_RESTAURANT_ID` before startup. Students see one shared special. An empty list is a valid outcome. **Swiggy menu** identifies actual returned data. Local illustrations fill missing images.
4. While still on that menu, run `npm run verify:swiggy` in a second terminal. It reads the current server's redacted call evidence. The three rows should show PASS with meaningful counts. Check the selected restaurant and eligible ADD row too. A successful empty response cannot establish availability. BLOCKED means missing evidence or a failed call. Sample actions never generate official evidence.
5. The ellipsis at bottom right opens rehearsal controls including retry and a collapsed activity list. Reset with **1** before recording. It retains authentication.

The app uses the pinned MCP SDK Streamable HTTP client, trusted metadata, dynamic registration, PKCE S256, one-time state, server-side token exchange and refresh. It restricts the broad mcp:tools grant to [search_restaurants](https://mcp.swiggy.com/builders/docs/reference/food/search_restaurants/), [get_restaurant_menu](https://mcp.swiggy.com/builders/docs/reference/food/get_restaurant_menu/) and [search_menu](https://mcp.swiggy.com/builders/docs/reference/food/search_menu/). See [authentication](https://mcp.swiggy.com/builders/docs/start/authenticate/) and [access requirements](https://mcp.swiggy.com/builders/docs/operate/access/) if the exact redirect or account needs approval. No secrets go in frontend config.

## Modes and tests

No configuration is required. Optional local settings are in `.env.example`. The default `FOOD_MODE=auto` tries authorized discovery first. Without a session it uses labelled samples. A failed remote request switches to a sample restaurant list and preserves existing checkout snapshots. Retry live from rehearsal controls. Set `$env:FOOD_MODE='live'` in PowerShell before starting for strict verification, or use `sample` for offline demos. Only production Food MCP is targeted. No real order, quote, cart mutation, payment or delivery API is called.

Run `npm test` for domain, HTTP and controlled transport checks. The isolated tests use synthetic responses including timeouts and never prove upstream access. Run `npm run lint` and `npm run build` then `npm run test:e2e`. A new machine may need `npx playwright install chromium`. The browser rehearsal uses an isolated local server with external browser traffic blocked. `npm run record` produces a private sample WebM. See [the recording script](docs/RECORD.md).

## Data and limits

The 28 cells in `consumer/meals.js` were transcribed visually from the supplied photo. Question marks denote uncertain readings. Veg, non-veg and alternative choices stay separate. The timetable can show a private local image from `private/hostel-menu.jpg` or a browser-only file selection. The inline photo was visible for transcription but unavailable as a local attachment file. The Tuesday dinner default is deliberate.

The eight sample restaurants, their ratings, dishes and times are fictional. Food images under `consumer/public/food` are original generated illustrations using the built-in image tool, cropped and encoded locally as WebP. Private prompts are in `.qa/live/art.txt`. The previous generated paneer bowl was reused. None of these pictures verifies a merchant's menu. The header mark is a local SVG recreation for this private competition concept. Retail prices with unknown units are omitted. No agreement, savings, endorsement or production approval is claimed. Only the selected trial side is priced at the simulated ₹59 for 125 g. All counts, times, pickup, QR and refunds are simulated.