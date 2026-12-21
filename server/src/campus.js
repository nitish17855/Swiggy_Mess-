import express from 'express';
import { randomUUID, randomInt } from 'node:crypto';
import fs from 'node:fs';
import { loadConfig, loadLocalEnvFile } from './config/env.js';
import { createOAuthManager, getOrCreateSessionId } from './providers/food/oauthManager.js';
import { createRemoteMcpClient } from './providers/food/remoteMcpClient.js';
import {
  extractToolPayload,
  normalizeRestaurants,
  normalizeRestaurantMenu,
  normalizeSearchMenuItems,
} from './providers/food/normalizers.js';
import { mealFor, family } from '../../consumer/meals.js';
import { samples, sampleSearch } from './sample.js';
import { campusClock, selectDaily, pilot } from './daily.js';
loadLocalEnvFile();
const scheduled = process.env.MESS_SCHEDULE === 'clock';
let specials = new Map();
function clearOffers() {
  if (!state?.order && !state?.cart) specials = new Map();
}

const isVercel = Boolean(process.env.VERCEL);
const port = Number(process.env.CAMPUS_PORT || 4210);
const mode = process.env.FOOD_MODE || 'auto';
if (!['auto', 'live', 'sample'].includes(mode)) throw Error('Expected FOOD_MODE=auto, live or sample');
const origin = isVercel && process.env.VERCEL_URL
  ? 'https://' + process.env.VERCEL_URL
  : 'http://localhost:' + port;
const config = loadConfig({
  ...process.env,
  FOOD_PROVIDER: 'live',
  PORT: port,
  SWIGGY_LATITUDE: process.env.SWIGGY_LATITUDE || '22.77701',
  SWIGGY_LONGITUDE: process.env.SWIGGY_LONGITUDE || '86.14392',
  SWIGGY_OAUTH_REDIRECT_URI:
    process.env.SWIGGY_OAUTH_REDIRECT_URI || origin + '/api/connect/swiggy/callback',
  SWIGGY_TIMEOUT_MS: 6000,
});
const oauth = createOAuthManager({ config: { ...config, timeoutMs: 20000 } });
const remote = createRemoteMcpClient({ config, oauthManager: oauth });
const app = express(),
  photo = 'private/hostel-menu.jpg';
app.use((req, res, next) => {
  const host = req.headers.host || '';
  const allowedLocalHost = ['localhost:' + port, '127.0.0.1:' + port].includes(host);
  const reqOrigin = req.headers.origin;
  const sameOriginOk =
    !reqOrigin ||
    reqOrigin === 'http://' + host ||
    (isVercel && reqOrigin === 'https://' + host);
  if (
    (!isVercel && !allowedLocalHost) ||
    (req.method === 'POST' && (!req.is('application/json') || !sameOriginOk))
  )
    return res.sendStatus(403);
  res.set({ 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' });
  next();
});
app.use(express.json({ limit: '8kb' }));
const sid = (req, res) => getOrCreateSessionId(req, res);
let authSession,
  forceSample = mode === 'sample',
  proof = [],
  trace = [],
  scope = 0,
  context = {},
  timer,
  state,
  token,
  pin,
  failNext = false;
function invalidate() {
  scope++;
  context = {};
}
function reset(others) {
  clearTimeout(timer);
  specials = new Map();
  invalidate();
  token = pin = null;
  failNext = false;
  state = {
    generation: randomUUID(),
    meal: mealFor(!scheduled && process.env.MESS_DEMO_DAY === 'tuesday' ? 7 : campusClock().dinner),
    date: campusClock().date,
    joined: others,
    price: pilot.price,
    cart: null,
    order: null,
    stage: '',
    paused: false,
    trips: 0,
    tickets: 0,
  };
}
reset(14);
function schedule() {
  clearTimeout(timer);
  if (scheduled && state.stage !== 'refund') return;
  const g = state.generation;
  if (!state.paused && ['paid', 'confirmed', 'preparing', 'travelling', 'refund'].includes(state.stage))
    timer = setTimeout(
      () => {
        if (state.generation === g) advance();
      },
      state.stage === 'paid' ? 2000 : state.stage === 'refund' ? 1650 : 2700,
    );
}
function advance() {
  switch (state.stage) {
    case 'paid':
      state.stage = state.joined < pilot.minimum ? 'refund' : 'confirmed';
      if (state.stage === 'confirmed') state.tickets = 1;
      break;
    case 'confirmed':
      state.stage = 'preparing';
      break;
    case 'preparing':
      state.stage = 'travelling';
      state.trips = 1;
      break;
    case 'travelling':
      state.stage = 'ready';
      pin = String(randomInt(1000000)).padStart(6, '0');
      token = randomUUID();
      break;
    case 'refund':
      state.stage = 'refunded';
      break;
  }
  schedule();
}
function view(session) {
  return {
    ...state,
    mode,
    forceSample,
    photo: fs.existsSync(photo),
    signedIn: !!session && session === authSession && oauth.isConnected(session),
    trace,
    ...(state.stage === 'ready' ? { pin, token } : {}),
  };
}
app.get('/api/state', (req, res) => res.json(view(sid(req, res))));
app.get('/api/photo', (_, res) =>
  fs.existsSync(photo) ? res.sendFile(photo, { root: process.cwd() }) : res.sendStatus(404),
);
app.get('/api/connect/swiggy/start', async (req, res) => {
  if (mode === 'sample') return res.redirect('/');
  if (!config.remoteReadyForAuth || new URL(config.redirectUri).origin !== origin)
    return res.redirect('/?auth=blocked');
  if (req.headers.host !== new URL(config.redirectUri).host)
    return res.redirect(origin + '/api/connect/swiggy/start');
  const result = await oauth.beginAuthorization({ sessionId: sid(req, res) });
  res.redirect(result.ok ? result.authorizationUrl : '/?auth=blocked');
});
app.get('/api/connect/swiggy/callback', async (req, res) => {
  const sessionId = sid(req, res);
  const result = await oauth.handleCallback({
    sessionId,
    code: req.query.code,
    state: req.query.state,
    error: req.query.error,
  });
  if (result.ok) {
    await remote.close();
    authSession = sessionId;
    proof = [];
    invalidate();
    forceSample = false;
    clearOffers();
  }
  res.redirect(result.ok ? '/mess' : '/?auth=blocked');
});
const tools = ['search_restaurants', 'get_restaurant_menu', 'search_menu'];
app.get('/api/proof', (_, res) =>
  res.json({
    mode,
    calls: tools.map((tool, i) => ({ tool, ...proof[i], status: proof[i]?.ok ? 'PASS' : 'BLOCKED' })),
  }),
);
function check(ok, message = 'Selection changed. Please try again.') {
  if (!ok) throw Error(message);
}
async function discover(index, args, normalize, requestScope) {
  const start = performance.now();
  let timeout,
    record = { at: new Date().toISOString(), ok: false };
  try {
    const call = await Promise.race([
      remote.callAllowedTool({
        sessionId: authSession,
        toolName: tools[index],
        canonicalArgs: { ...args, ...config.location },
      }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error('Timeout')), 6700);
      }),
    ]);
    check(call.ok, call.code);
    const parsed = extractToolPayload(call.result);
    check(parsed.ok, parsed.code);
    const data = normalize(parsed.payload);
    check(data.ok, data.code);
    if (index === 2)
      record.identified = data.items.filter((i) => i.id && i.restaurantId === args.restaurantId).length;
    record = {
      ...record,
      ok: true,
      count:
        data.restaurants?.length ??
        data.items?.length ??
        data.categories?.reduce(
          (n, c) => n + c.items.length + c.subcategories.reduce((v, g) => v + g.items.length, 0),
          0,
        ),
    };
    return data;
  } catch (error) {
    record.reason = /^[A-Z_]+$/.test(error.message) ? error.message : 'UNAVAILABLE';
    throw error;
  } finally {
    clearTimeout(timeout);
    if (scope === requestScope || requestScope === specials) {
      record.ms = Math.round(performance.now() - start);
      proof = proof.slice(0, index);
      proof[index] = record;
      trace = [{ tool: tools[index], ...record }, ...trace].slice(0, 8);
    }
  }
}
function windowKey() {
  return [state.date, state.meal.index, state.meal.choice].join('/');
}
async function prepare() {
  if (state.order || state.cart) return state.order || state.cart;
  const key = windowKey(),
    cache = specials,
    meal = state.meal,
    date = state.date;
  if (!cache.has(key)) {
    const live = !forceSample && authSession && oauth.isConnected(authSession);
    const call = (...args) => discover(...args, cache);
    const task = (async () => {
      if (!live && mode === 'live') return null;
      try {
        return await selectDaily(meal, date, !!live, call);
      } catch {
        if (mode === 'auto') return selectDaily(meal, date, false, call);
        return null;
      }
    })();
    cache.set(key, { task });
    task.then((value) => {
      if (cache.get(key)?.task === task) cache.get(key).value = value;
    });
  }
  return cache.get(key).task;
}
function tick() {
  const { date, minute } = campusClock();
  if (date !== state.date && (!state.order || ['collected', 'refunded'].includes(state.stage)))
    reset(14);
  if (!scheduled) {
    if (!specials.has(windowKey())) void prepare();
    return;
  }
  if (minute >= 720 && minute < 1110) void prepare();
  if (state.paused) return;
  if (minute >= 1110 && state.stage === 'paid') advance();
  if (minute >= 1120 && state.stage === 'confirmed') advance();
  if (minute >= 1140 && state.stage === 'preparing') advance();
  if (minute >= 1160 && state.stage === 'travelling') advance();
}
tick();
if (!isVercel) {
  setInterval(tick, 15000).unref();
}
const openWindow = () => !scheduled || (campusClock().minute >= 840 && campusClock().minute < 1110);
app.get('/api/special', async (req, res) => {
  const session = sid(req, res);
  const current = state,
    meal = state.meal,
    cache = specials;
  const special = state.order || (openWindow() ? await prepare() : null);
  if (current !== state || meal !== state.meal || cache !== specials)
    return res.status(409).json({ error: 'Dinner changed. Reopen Mess+.' });
  res.json({ ...view(session), special, open: openWindow() });
});
app.post('/api/browse', async (req, res) => {
  const { query, id, key, page = 1, dish } = req.body;
  const session = sid(req, res);
  if (
    typeof query !== 'string' ||
    !query.trim() ||
    query.length > 90 ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100
  )
    return res.sendStatus(400);
  const authenticated = session === authSession && oauth.isConnected(session);
  const sample = forceSample || (!authenticated && mode === 'auto');
  if (id && (!context.list || key !== context.key || context.session !== session))
    return res.status(409).json({ error: 'Please reopen the restaurant list.' });
  const current = ++scope;
  try {
    if (!id) {
      context = {};
      if (!sample) proof = [];
      check(sample || authenticated, 'Sign in first');
      const list = sample
        ? sampleSearch(query)
        : (await discover(0, { query }, normalizeRestaurants, current)).restaurants;
      check(current === scope);
      context = { session, list, key: randomUUID(), sample };
      return res.json({ key: context.key, list, sample });
    }
    check(context.sample === sample);
    const r = context.list.find((a) => a.id === id && a.selectable);
    check(r);
    const local = sample ? samples.find((a) => a.id === id) : null;
    context.offer = null;
    if (!dish) {
      if (!sample) proof = proof.slice(0, 1);
      const menu = sample
        ? {
            restaurant: r,
            categories: [
              { name: 'House favourites', items: local.items.slice(0, 2), subcategories: [] },
              { name: 'More from our kitchen', items: local.items.slice(2), subcategories: [] },
            ],
            pagination: { page: 1, hasMore: false },
          }
        : await discover(
            1,
            { restaurantId: id, page, pageSize: 5 },
            (p) => normalizeRestaurantMenu(p, { expectedRestaurantId: id }),
            current,
          );
      check(current === scope);
      if (context.r !== r || page === 1) context.items = new Map();
      for (const cat of menu.categories)
        for (const section of [cat, ...cat.subcategories])
          for (const item of section.items) context.items.set(item.id, item);
      context.r = r;
      return res.json({ menu, sample });
    }
    check(context.r === r);
    if (!sample) proof = proof.slice(0, 2);
    const data = sample
      ? local.items.filter(
          (it) =>
            it.name.toLowerCase().includes(query.toLowerCase()) ||
            (family(it.name) && family(it.name) === family(query)),
        )
      : (
          await discover(
            2,
            { restaurantId: id, query, vegOnly: true },
            (p) => normalizeSearchMenuItems(p, { expectedRestaurantId: id }),
            current,
          )
        ).items;
    check(current === scope);
    const scoped = data.filter((d) => d.restaurantId === id && d.id);
    res.json({ items: scoped, sample });
  } catch {
    if (scope !== current) return res.status(409).json({ error: 'Search changed. Try again.' });
    invalidate();
    if (mode === 'auto') {
      forceSample = true;
      const list = sampleSearch('North Indian');
      context = { session, list, key: randomUUID(), sample: true };
      return res.json({
        list,
        key: context.key,
        sample: true,
        notice: id
          ? 'Menu unavailable. Showing sample kitchens.'
          : 'Swiggy unavailable. Showing sample kitchens.',
      });
    }
    res.status(503).json({ error: 'Swiggy discovery unavailable. Check sign-in or retry.' });
  }
});
app.post('/api/action', (req, res) => {
  const { action, generation, handle, index, choice, stage } = req.body;
  const session = sid(req, res);
  try {
    check(generation === state.generation);
    switch (action) {
      case 'success':
      case 'miss':
        reset(action === 'miss' ? 13 : 14);
        break;
      case 'sample':
      case 'retry':
        check(action === 'sample' ? mode !== 'live' : mode !== 'sample');
        forceSample = action === 'sample';
        clearOffers();
        invalidate();
        break;
      case 'meal':
        check(!state.order && Number.isInteger(index) && ['base', 'meat', 'alt'].includes(choice));
        state.meal = mealFor(index, choice);
        state.cart = null;
        invalidate();
        break;
      case 'add': {
        const offer = specials.get(windowKey())?.value;
        check(
          openWindow() &&
            !state.order &&
            !state.cart &&
            offer &&
            offer.handle === handle &&
            state.joined < pilot.maximum,
        );
        state.cart = offer;
        break;
      }
      case 'remove':
        check(handle && state.cart?.handle === handle);
        state.cart = null;
        break;
      case 'fail':
        failNext = true;
        break;
      case 'pay':
        check(
          openWindow() &&
            !state.order &&
            state.cart &&
            state.cart.handle === handle &&
            state.joined < pilot.maximum,
        );
        if (failNext) {
          failNext = false;
          throw Error('Payment simulation failed. Please retry.');
        }
        state.order = state.cart;
        state.cart = null;
        state.joined++;
        state.stage = 'paid';
        schedule();
        break;
      case 'pause':
        state.paused = !state.paused;
        schedule();
        break;
      case 'next':
        check(state.stage === stage);
        advance();
        break;
      case 'scan':
        check(
          state.stage === 'ready' && token && req.body.token === token,
          'Already collected or code unavailable.',
        );
        state.stage = 'collected';
        pin = token = null;
        break;
      default:
        throw Error('Unknown action');
    }
    res.json(view(session));
  } catch (e) {
    res.status(409).json({ error: e.message });
  }
});
app.use('/api', (_, res) => res.sendStatus(404));
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: 'consumer',
    configFile: false,
    server: { middlewareMode: true, hmr: false, fs: { allow: [process.cwd()] } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else if (!isVercel) {
  app.use(express.static('consumer/dist'));
  app.use((_, res) => res.sendFile('consumer/dist/index.html', { root: process.cwd() }));
}
if (!isVercel) {
  const server = app.listen(port, '127.0.0.1', () => console.log('Mess+ · ' + origin + ' · ' + mode));
  server.on('error', () => {
    console.error('Could not listen on ' + origin + '. Check CAMPUS_PORT.');
    process.exit(1);
  });
  process.on('SIGINT', async () => {
    await remote.close();
    process.exit();
  });
}
export default app;
