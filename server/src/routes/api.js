import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { SCENE_IDS } from '../config/defaults.js';
import { evaluateDishPairing } from '../domain/pairing.js';
import { getOrCreateSessionId } from '../providers/food/oauthManager.js';

const reservationBodySchema = z
  .object({
    batchId: z.string().min(1).max(80),
    generation: z.number().int().min(1),
  })
  .strict();

const sceneBodySchema = z
  .object({
    scene: z.string().min(1).max(60),
  })
  .strict();

const demoActionBodySchema = z
  .object({
    generation: z.number().int().min(1),
    action: z.enum([
      'seed14',
      'failNextPayment',
      'closeWindow',
      'finishRefunds',
      'clearDiscoveryFault',
      'simulateScanFeatured',
      'replayLastScan',
    ]),
  })
  .strict();

const preferenceBodySchema = z
  .object({
    messOnly: z.boolean(),
  })
  .strict();

const kitchenActionBodySchema = z
  .object({
    batchId: z.string().min(1).max(80),
    generation: z.number().int().min(1),
    action: z.enum(['start', 'pack']),
  })
  .strict();

const pickupActionBodySchema = z
  .object({
    batchId: z.string().min(1).max(80),
    generation: z.number().int().min(1),
    action: z.enum(['collectBatch', 'confirmHandoff']),
  })
  .strict();

const redeemBodySchema = z
  .object({
    batchId: z.string().min(1).max(80),
    generation: z.number().int().min(1),
    code: z.string().min(1).max(16).optional(),
    token: z.string().min(1).max(128).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.code) !== Boolean(v.token), {
    message: 'Provide exactly one of code or token.',
  });

const foodRestaurantsSchema = z
  .object({
    query: z.string().min(1).max(80),
    offset:z.number().int().nonnegative().safe().optional(),
  })
  .strict();

const foodMenuSchema = z
  .object({
    restaurantId: z.string().min(1).max(80),
    page: z.number().int().min(1).safe().optional().default(1),
    pageSize: z.number().int().min(1).max(8).optional().default(5),
  })
  .strict();

const foodDishesSchema = z
  .object({
    restaurantId: z.string().min(1).max(80),
    query: z.string().min(1).max(80),
    vegOnly: z.boolean().optional().default(true),
    offset: z.number().int().min(0).safe().optional().default(0),
  })
  .strict();

const operatorDraftSchema = z
  .object({
    generation: z.number().int().min(1),
    sourceSelectionId: z.string().min(1).max(80),
  })
  .strict();

const operatorOpenSchema = z
  .object({
    generation: z.number().int().min(1),
    draftId: z.string().min(1).max(80).optional(),
  })
  .strict();

function sendError(res, status, code, message, extra = {}) {
  return res.status(status).json({
    ok: false,
    error: { code, message, ...extra },
  });
}

function parseOrRespond(schema, body, res) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message))
      .join('; ');
    sendError(res, 400, 'VALIDATION_ERROR', detail || 'Invalid request payload.');
    return null;
  }
  return parsed.data;
}

function hashPayload(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

export function createApiRouter({ config, store, foodDiscovery, sseClients }) {
  const router = express.Router();
  const session = (req,res) => getOrCreateSessionId(req,res,{secure:config.redirectUri.startsWith('https://')});
  router.use((_req,res,next)=>{
    res.setHeader('Cache-Control','no-store');
    next();
  });

  // Origin check for state-changing requests (same-origin loopback protection).
  router.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (!origin) return next(); // Non-browser automated HTTP checks / curl
    try {
      const u = new URL(origin);
      const isLoopback =
        u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1';
      if (isLoopback) return next();
    } catch {
      // fall through
    }
    return sendError(res, 403, 'ORIGIN_FORBIDDEN', 'Cross-origin state-changing requests are blocked.');
  });

  // Health & public state
  router.get('/health', async (_req, res) => {
    const foodStatus = await foodDiscovery.getStatus({});
    res.json({
      ok: true,
      service: 'mess-plus',
      sourceMode: foodStatus.sourceMode,
      localTransportAvailable: foodStatus.localTransportAvailable,
      demoControls: config.demoControls,
    });
  });

  router.get('/state', (_req, res) => {
    res.json({ ok: true, data: store.getPublicSnapshot() });
  });

  router.get('/student/me', (_req, res) => {
    res.json({ ok: true, data: store.getFeaturedStudentView() });
  });

  // SSE invalidation stream (lightweight revision hints only; zero secrets/codes)
  router.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (eventName, payload) => {
      try {
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
      } catch {
        // Ignore broken pipe; close handler cleans up
      }
    };

    const snap = store.getPublicSnapshot();
    sendEvent('state', {
      generation: snap.generation,
      revision: snap.revision,
      reason: 'connected',
    });

    const onUpdate = (payload) => sendEvent('state', payload);
    const unsubscribe = store.subscribe(onUpdate);
    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        // cleaned up on close
      }
    }, 15_000);
    heartbeat.unref?.();

    const clientEntry = { res, unsubscribe, heartbeat };
    sseClients.add(clientEntry);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      sseClients.delete(clientEntry);
    });
  });

  // Student routes
  router.post('/student/preference', (req, res) => {
    const body = parseOrRespond(preferenceBodySchema, req.body, res);
    if (!body) return;
    const result = store.setMessOnlyPreference(body.messOnly);
    return res.status(200).json(result);
  });

  router.post('/student/reservations', (req, res) => {
    const body = parseOrRespond(reservationBodySchema, req.body, res);
    if (!body) return;
    const idempotencyKey = String(req.headers['idempotency-key'] || '').trim();
    if (!idempotencyKey || idempotencyKey.length > 120) {
      return sendError(
        res,
        400,
        'MISSING_IDEMPOTENCY_KEY',
        'A valid Idempotency-Key header is required for simulated payment.'
      );
    }
    const payloadHash = hashPayload({ batchId: body.batchId, generation: body.generation });
    const result = store.reserveFeatured({
      generation: body.generation,
      batchId: body.batchId,
      idempotencyKey,
      payloadHash,
    });
    if (!result.ok) {
      return sendError(res, result.status, result.code, result.message);
    }
    return res.status(result.status || 201).json({
      ok: true,
      data: result.data,
      revision: result.revision,
    });
  });

  // Presenter / demo routes
  router.post('/demo/scene', (req, res) => {
    const body = parseOrRespond(sceneBodySchema, req.body, res);
    if (!body) return;
    if (!SCENE_IDS.has(body.scene)) {
      return sendError(res, 400, 'UNKNOWN_SCENE', `Unknown scene "${body.scene}".`);
    }
    const result = store.loadScene(body.scene);
    if (!result.ok) return sendError(res, result.status, result.code, result.message);
    return res.status(200).json({ ok: true, data: result.data });
  });

  router.post('/demo/action', (req, res) => {
    const body = parseOrRespond(demoActionBodySchema, req.body, res);
    if (!body) return;
    const result = store.runDemoAction({ generation: body.generation, action: body.action });
    if (!result.ok) return sendError(res, result.status, result.code, result.message);
    return res.status(result.status || 200).json({
      ok: true,
      data: result.data,
      revision: result.revision,
    });
  });

  // Kitchen routes
  router.post('/kitchen/action', (req, res) => {
    const body = parseOrRespond(kitchenActionBodySchema, req.body, res);
    if (!body) return;
    const result = store.kitchenAction({
      generation: body.generation,
      batchId: body.batchId,
      action: body.action,
    });
    if (!result.ok) return sendError(res, result.status, result.code, result.message);
    return res.status(200).json({ ok: true, data: result.data, revision: result.revision });
  });

  // Pickup routes
  router.post('/pickup/action', (req, res) => {
    const body = parseOrRespond(pickupActionBodySchema, req.body, res);
    if (!body) return;
    const result = store.pickupAction({
      generation: body.generation,
      batchId: body.batchId,
      action: body.action,
    });
    if (!result.ok) return sendError(res, result.status, result.code, result.message);
    return res.status(200).json({ ok: true, data: result.data, revision: result.revision });
  });

  router.post('/pickup/redeem', (req, res) => {
    const body = parseOrRespond(redeemBodySchema, req.body, res);
    if (!body) return;
    const result = store.redeem({
      generation: body.generation,
      batchId: body.batchId,
      code: body.code,
      token: body.token,
    });
    if (!result.ok) return sendError(res, result.status, result.code, result.message);
    return res.status(200).json({ ok: true, data: result.data, revision: result.revision });
  });

  // Food Discovery routes (strictly read-only 3-tool allowlist)
  router.get('/food/status', async (req, res) => {
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    const status = await foodDiscovery.getStatus({ sessionId });
    res.json({
      ok: true,
      data: {
        ...status,
        inspectorLog: foodDiscovery.getInspectorLog(sessionId),
      },
    });
  });

  router.post('/food/restaurants', async (req, res) => {
    const body = parseOrRespond(foodRestaurantsSchema, req.body, res);
    if (!body) return;
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    const result = await foodDiscovery.searchRestaurants({ sessionId, query: body.query, offset:body.offset });
    if (!result.ok) {
      return sendError(res, result.status || 502, result.code, result.message, {
        retryAfterSec: result.retryAfterSec ?? null,
      });
    }
    return res.json({ ok: true, data: result.data });
  });

  router.post('/food/menu', async (req, res) => {
    const body = parseOrRespond(foodMenuSchema, req.body, res);
    if (!body) return;
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    const result = await foodDiscovery.getRestaurantMenu({
      sessionId,
      restaurantId: body.restaurantId,
      page: body.page,
      pageSize: body.pageSize,
    });
    if (!result.ok) {
      return sendError(res, result.status || 502, result.code, result.message, {
        retryAfterSec: result.retryAfterSec ?? null,
      });
    }
    return res.json({ ok: true, data: result.data });
  });

  router.post('/food/dishes', async (req, res) => {
    const body = parseOrRespond(foodDishesSchema, req.body, res);
    if (!body) return;
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    const result = await foodDiscovery.searchMenu({
      sessionId,
      restaurantId: body.restaurantId,
      query: body.query,
      vegOnly: body.vegOnly,
      offset: body.offset,
    });
    if (!result.ok) {
      return sendError(res, result.status || 502, result.code, result.message, {
        retryAfterSec: result.retryAfterSec ?? null,
      });
    }
    return res.json({ ok: true, data: result.data });
  });

  router.post('/food/use-local', async (req, res) => {
    const switched = foodDiscovery.useLocalExamples();
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    const status = await foodDiscovery.getStatus({ sessionId });
    return res.json({
      ok: true,
      data: {
        ...switched,
        status,
        inspectorLog: foodDiscovery.getInspectorLog(sessionId),
      },
    });
  });

  router.post('/food/enable-swiggy', (req,res)=>{
    if(!req.is('application/json') || req.body?.confirm!==true)
      return sendError(res,400,'CONFIRM_REQUIRED','Choose Connect Swiggy first.');
    const result=foodDiscovery.enableSwiggy();
    if(!result.ok) return sendError(res,result.status,result.code,result.message);
    return res.json(result);
  });

  router.post('/food/use-configured', (_req,res)=>{
    res.json({ok:true,data:foodDiscovery.useConfiguredSource()});
  });

  router.post('/operator/menu', (req,res)=>{
    const body=parseOrRespond(z.object({
      generation:z.number().int().positive(),
      messItems:z.array(z.string().trim().min(1).max(45).regex(/^(?:\d{1,2} )?[\p{L}][\p{L}\p{M} &()'-]*$/u)).min(1).max(10),
    }).strict(),req.body,res);
    if(!body) return;
    const result=store.setMenu(body);
    if(!result.ok) return sendError(res,result.status,result.code,result.message);
    return res.json(result);
  });

  // Operator draft & batch open (strict server-side resolution from previously seen discovery item)
  router.post('/operator/draft', (req, res) => {
    const body = parseOrRespond(operatorDraftSchema, req.body, res);
    if (!body) return;
    const raw = store.getRawState();
    if (body.generation !== raw.generation) {
      return sendError(res, 409, 'STALE_GENERATION', 'Stale demo generation.');
    }

    const seen = foodDiscovery.selectionFor(session(req,res),body.sourceSelectionId);
    if (!seen) {
      return sendError(
        res,
        404,
        'SELECTION_NOT_FOUND',
        'Dish selection not found in recent discovery results. Search again.'
      );
    }

    const evalResult = evaluateDishPairing({
      dish: seen.item,
      selectedRestaurant: seen.selectedRestaurant,
      messItems: raw.messItems,
    });

    if (!evalResult.eligible) {
      return sendError(res, 409, evalResult.code, evalResult.reason, { checks: evalResult.checks });
    }

    const draft = {
      draftId: `draft-${raw.generation}-${crypto.randomBytes(4).toString('hex')}`,
      sourceSelectionId: seen.sourceSelectionId,
      itemId: seen.item.id,
      dishName: seen.item.name,
      restaurantId: seen.item.restaurantId,
      restaurantName: seen.selectedRestaurant.name,
      sideKey: evalResult.recipeKey,
      pairingReason: evalResult.reason,
      retailPriceDisplay: seen.item.retailPriceDisplay,
      retailPriceVerified: seen.item.retailPriceVerified,
      sourceMode: seen.sourceMode,
      sourceAttribution: seen.sourceAttribution,
      sourceLabel: seen.sourceLabel,
      pairingChecks: evalResult.checks,
      trace: {tool:'search_menu',source:seen.sourceAttribution},
      createdAt: raw.clockIso,
    };

    const result = store.setDraft({ generation: body.generation, draft });
    if (!result.ok) return sendError(res, result.status, result.code, result.message);
    return res.status(200).json({ ok: true, data: result.data, revision: result.revision });
  });

  router.post('/operator/open', (req, res) => {
    const body = parseOrRespond(operatorOpenSchema, req.body, res);
    if (!body) return;
    const draft=store.getRawState().draft;
    if (draft && !foodDiscovery.selectionFor(session(req,res),draft.sourceSelectionId)) {
      return sendError(res,409,'SELECTION_EXPIRED','Refresh this kitchen and choose the dish again.');
    }
    const result = store.openDraft({ generation: body.generation, draftId: body.draftId });
    if (!result.ok) return sendError(res, result.status, result.code, result.message);
    return res.status(201).json({ ok: true, data: result.data, revision: result.revision });
  });

  // Only an explicit browser action starts OAuth.
  router.get('/connect/swiggy/start', async (req, res) => {
    res.setHeader('Referrer-Policy','no-referrer');
    const remote=foodDiscovery.connectionConfig || config;
    if ((await foodDiscovery.getStatus({})).sourceMode==='mock') {
      if(req.accepts(['json','html'])==='html') return res.redirect(302,'/operator');
      return sendError(res,400,'MOCK_MODE_NO_OAUTH','Choose Connect Swiggy first.');
    }
    if (remote.remoteReadyForAuth && req.get('host') !== new URL(remote.redirectUri).host) {
      return res.redirect(302, '/operator?auth=error&reason=CALLBACK_ORIGIN');
    }
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    const result = await foodDiscovery.oauthManager.beginAuthorization({ sessionId });
    if (!result.ok) {
      if(req.accepts(['json','html'])==='html') return res.redirect(302,'/operator?auth=error&reason='+encodeURIComponent(result.code));
      return sendError(res, result.status, result.code, result.message);
    }
    return res.redirect(302, result.authorizationUrl);
  });

  router.get('/connect/swiggy/callback', async (req, res) => {
    res.setHeader('Referrer-Policy','no-referrer');
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    const result = await foodDiscovery.oauthManager.handleCallback({
      sessionId,
      code: typeof req.query.code === 'string' ? req.query.code : null,
      state: typeof req.query.state === 'string' ? req.query.state : null,
      error: typeof req.query.error === 'string' ? req.query.error : null,
      errorDescription:
        typeof req.query.error_description === 'string' ? req.query.error_description : null,
    });
    if (!result.ok) {
      // Redirect cleanly to Operator with non-sensitive status code (no tokens/raw dumps in URL!)
      const msgCode = encodeURIComponent(result.code || 'OAUTH_FAILED');
      return res.redirect(302, `/operator?auth=error&reason=${msgCode}`);
    }
    foodDiscovery.resetSession(sessionId);
    return res.redirect(302, '/operator?auth=connected');
  });

  router.post('/connect/swiggy/disconnect', (req, res) => {
    const sessionId = getOrCreateSessionId(req, res, { secure: config.redirectUri.startsWith('https://') });
    foodDiscovery.oauthManager.disconnect(sessionId);
    foodDiscovery.resetSession(sessionId);
    return res.json({ ok: true, data: { disconnected: true } });
  });

  // Explicit 404 for unknown /api paths so SPA fallback never swallows them!
  router.use((_req, res) => {
    return sendError(res, 404, 'API_NOT_FOUND', 'API endpoint not found.');
  });

  return router;
}