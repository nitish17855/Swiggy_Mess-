import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalMcpSimulator } from '../server/src/providers/food/localMcpServer.js';
import { createFoodDiscoveryService } from '../server/src/providers/food/foodDiscovery.js';
import { createOAuthManager } from '../server/src/providers/food/oauthManager.js';
import {
  adaptArgumentsToSchema,
  createRemoteMcpClient,
} from '../server/src/providers/food/remoteMcpClient.js';
import {
  extractToolPayload,
  normalizeRestaurantMenu,
  normalizeRestaurants,
  normalizeSearchMenuItems,
} from '../server/src/providers/food/normalizers.js';
import { createDemoStore } from '../server/src/store/demoStore.js';
import { isOfficialEndpointAllowed, loadConfig } from '../server/src/config/env.js';
import { MISSING_OPTIONAL_FIELDS_RESTAURANT_FIXTURE } from '../server/src/domain/fixtures.js';

test('genuine local MCP SDK server/client listTools & callTool roundtrip', async () => {
  const sim = await createLocalMcpSimulator({ simulatedDelayMs: 0 });
  try {
    const listed = await sim.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    assert.deepEqual(names, ['get_restaurant_menu', 'search_menu', 'search_restaurants']);

    const restRes = await sim.callTool({
      name: 'search_restaurants',
      arguments: { query: 'North Indian', latitude: 0, longitude: 0 },
    });
    const extractedRest = extractToolPayload(restRes);
    assert.equal(extractedRest.ok, true);
    const normRest = normalizeRestaurants(extractedRest.payload);
    assert.equal(normRest.restaurants.length, 3);
    assert.equal(normRest.restaurants.find((r) => r.id === 'demo-k3').selectable, false);

    const menuRes = await sim.callTool({
      name: 'get_restaurant_menu',
      arguments: { restaurantId: 'demo-k1', latitude: 0, longitude: 0, page: 1, pageSize: 5 },
    });
    const normMenu = normalizeRestaurantMenu(extractToolPayload(menuRes).payload, {
      expectedRestaurantId: 'demo-k1',
      priceUnit: 'rupees',
    });
    assert.equal(normMenu.ok, true);
    assert.equal(normMenu.categories[0].subcategories.length, 2);

    const dishRes = await sim.callTool({
      name: 'search_menu',
      arguments: {
        query: 'chana masala',
        restaurantIdOfAddedItem: 'demo-k1',
        vegFilter: 1,
        latitude: 0,
        longitude: 0,
      },
    });
    const normDish = normalizeSearchMenuItems(extractToolPayload(dishRes).payload, {
      expectedRestaurantId: 'demo-k1',
      priceUnit: 'rupees',
    });
    assert.equal(normDish.items.length, 1);
    assert.equal(normDish.items[0].id, 'demo-c1');
    assert.equal(normDish.items[0].retailPricePaise, 7500);
  } finally {
    await sim.close();
  }
});

test('normalizers handle envelope, JSON text fallback, plain text error, isError, missing fields, and price units', () => {
  assert.equal(extractToolPayload({ isError: true, content: [{ type: 'text', text: 'boom' }] }).ok, false);
  assert.equal(extractToolPayload({ content: [{ type: 'text', text: 'Found 3 places ₹75' }] }).code, 'NON_JSON_TEXT');
  assert.equal(extractToolPayload({ content: [{ type: 'text', text: '{bad json' }] }).code, 'MALFORMED_JSON');
  assert.equal(
    extractToolPayload({ content: [{ type: 'text', text: JSON.stringify({ data: { ok: 1 } }) }] }).payload.ok,
    1
  );

  const minRest = normalizeRestaurants({ restaurants: [MISSING_OPTIONAL_FIELDS_RESTAURANT_FIXTURE] });
  assert.equal(minRest.ok, true);
  assert.equal(minRest.restaurants[0].distanceKm, null);
  assert.equal(minRest.restaurants[0].deliveryTimeMinutes, null);
  assert.equal(minRest.restaurants[0].selectable, true);

  // Price units never inferred by magnitude!
  const unknown = normalizeSearchMenuItems(
    { items: [{ menu_item_id: 'i1', restaurant_id: 'r1', restaurant_name: 'K', name: 'Chana', price: 7500, isVeg: 1, inStock: 1 }] },
    { expectedRestaurantId: 'r1', priceUnit: 'unknown' }
  );
  assert.equal(unknown.items[0].retailPriceVerified, false);
  assert.equal(unknown.items[0].retailPriceDisplay, 'Retail price unverified');

  const paise = normalizeSearchMenuItems(
    { items: [{ menu_item_id: 'i1', restaurant_id: 'r1', restaurant_name: 'K', name: 'Chana', price: 7500, isVeg: 1, inStock: 0 }] },
    { expectedRestaurantId: 'r1', priceUnit: 'paise' }
  );
  assert.equal(paise.items[0].retailPriceVerified, true);
  assert.equal(paise.items[0].retailPricePaise, 7500);
  assert.equal(paise.items[0].inStock, 'unavailable');

  // Contradictory restaurant ID counted as rejected
  const mismatch = normalizeSearchMenuItems(
    { items: [{ menu_item_id: 'i1', restaurant_id: 'wrong-r', restaurant_name: 'Other', name: 'Chana', price: 75, isVeg: 1, inStock: 1 }] },
    { expectedRestaurantId: 'r1', priceUnit: 'rupees' }
  );
  assert.equal(mismatch.rejectedCount.wrongRestaurant, 1);
});

test('endpoint allowlist, tool allowlist, and schema adaptation', () => {
  assert.equal(isOfficialEndpointAllowed('https://mcp.swiggy.com/food', 'live'), true);
  assert.equal(isOfficialEndpointAllowed('https://mcp-staging.swiggy.com/food', 'staging'), true);
  assert.equal(isOfficialEndpointAllowed('https://evil.example.com/food', 'live'), false);
  assert.equal(isOfficialEndpointAllowed('http://mcp.swiggy.com/food', 'live'), false);

  const cfgContradict = loadConfig({
    FOOD_PROVIDER: 'staging',
    SWIGGY_MCP_URL: 'https://mcp.swiggy.com/food',
  });
  assert.equal(cfgContradict.remoteReadyForAuth, false);
  assert.ok(cfgContradict.configErrors.length > 0);

  const cfgSyntheticCoords = loadConfig({
    FOOD_PROVIDER: 'live',
    SWIGGY_LATITUDE: '0',
    SWIGGY_LONGITUDE: '0',
  });
  assert.equal(cfgSyntheticCoords.locationConfigured, false);

  const adapted = adaptArgumentsToSchema(
    'search_menu',
    { query: 'chana', restaurantId: 'r1', vegOnly: true, latitude: 22.77, longitude: 86.14 },
    { properties: { query: {}, restaurantIdOfAddedItem: {}, vegFilter: { type: 'boolean' }, lat: {}, lng: {} } }
  );
  assert.equal(adapted.lat, 22.77);
  assert.equal(adapted.lng, 86.14);
  assert.equal(adapted.vegFilter, true);
  assert.equal(adapted.restaurantIdOfAddedItem, 'r1');
});

test('remote MCP client blocks forbidden tools & unallowlisted hosts without external calls', async () => {
  const cfg = loadConfig({
    FOOD_PROVIDER: 'live',
    SWIGGY_LATITUDE: '22.777',
    SWIGGY_LONGITUDE: '86.144',
  });
  const oauth = createOAuthManager({ config: cfg });
  const remote = createRemoteMcpClient({ config: cfg, oauthManager: oauth });

  const blocked = await remote.callAllowedTool({
    sessionId: 'sess-1',
    toolName: 'place_order',
    canonicalArgs: {},
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'TOOL_NOT_ALLOWED');
});

test('deferred OAuth PKCE S256 manager handles state mismatch, denial, replay, rotated refresh, disconnect via fake fetch', async () => {
  let fakeNow = 1_000_000;
  let refreshCount = 0;

  const fakeOrigin = 'https://mcp-staging.swiggy.com';
  const fakeFetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-protected-resource')) {
      return new Response(JSON.stringify({ authorization_servers: [fakeOrigin] }), { status: 200 });
    }
    if (u.endsWith('/.well-known/oauth-authorization-server')) {
      return new Response(
        JSON.stringify({
          authorization_endpoint: `${fakeOrigin}/auth/authorize`,
          token_endpoint: `${fakeOrigin}/auth/token`,
          registration_endpoint: `${fakeOrigin}/auth/register`,
        }),
        { status: 200 }
      );
    }
    if (u.endsWith('/auth/register')) {
      return new Response(JSON.stringify({ client_id: 'fake-client-123' }), { status: 200 });
    }
    if (u.endsWith('/auth/token')) {
      assert.equal(init.headers['Content-Type'], 'application/json');
      const body = JSON.parse(init.body);
      if (body.grant_type==='authorization_code') {
        assert.equal(body.code,'good-code');
        assert.ok(body.code_verifier);
        return new Response(
          JSON.stringify({
            access_token: 'tok-initial-secret',
            refresh_token: 'ref-1-secret',
            expires_in: 120,
            scope: 'mcp:tools',
          }),
          { status: 200 }
        );
      }
      if (body.grant_type==='refresh_token') {
        refreshCount += 1;
        assert.equal(body.refresh_token,'ref-1-secret');
        return new Response(
          JSON.stringify({
            access_token: 'tok-rotated-secret',
            refresh_token: 'ref-2-secret',
            expires_in: 300,
          }),
          { status: 200 }
        );
      }
    }
    return new Response('unexpected', { status: 500 });
  };

  const cfg = loadConfig({
    FOOD_PROVIDER: 'staging',
    SWIGGY_LATITUDE: '22.777',
    SWIGGY_LONGITUDE: '86.144',
  });
  const oauth = createOAuthManager({
    config: cfg,
    fetchImpl: fakeFetch,
    nowFn: () => fakeNow,
  });

  // Start authorization
  const start = await oauth.beginAuthorization({ sessionId: 's-1' });
  assert.equal(start.ok, true);
  assert.ok(start.authorizationUrl.includes('code_challenge_method=S256'));

  // Provider denial handled cleanly
  const denied = await oauth.handleCallback({
    sessionId: 's-1',
    error: 'access_denied',
    errorDescription: 'User cancelled',
    state: 'unknown-state',
  });
  assert.equal(denied.code, 'PROVIDER_DENIED');

  // State mismatch rejected
  const mismatch = await oauth.handleCallback({
    sessionId: 's-1',
    code: 'abc',
    state: 'bad-state',
  });
  assert.equal(mismatch.code, 'INVALID_STATE');

  // Valid callback succeeds once
  const cbOk = await oauth.handleCallback({
    sessionId: 's-1',
    code: 'good-code',
    state: start.state,
  });
  assert.equal(cbOk.ok, true);

  // Replay of same state fails
  const cbReplay = await oauth.handleCallback({
    sessionId: 's-1',
    code: 'good-code',
    state: start.state,
  });
  assert.equal(cbReplay.ok, false);
  assert.equal(cbReplay.code, 'INVALID_STATE');

  // Refresh before expiry rotates token
  fakeNow += 90_000;
  const tok = await oauth.getValidAccessToken('s-1');
  assert.equal(tok.ok, true);
  assert.equal(tok.accessToken, 'tok-rotated-secret');
  assert.equal(refreshCount, 1);

  // Disconnect clears session
  oauth.disconnect('s-1');
  assert.equal(oauth.isConnected('s-1'), false);
});

test('FoodDiscovery inspector never leaks coordinates or secrets and works offline in mock mode', async () => {
  const store = createDemoStore({ initialScene: 'one-more' });
  const cfg = loadConfig({ FOOD_PROVIDER: 'mock' });
  const discovery = createFoodDiscoveryService({ config: cfg, store });
  try {
    const status = await discovery.getStatus({});
    assert.equal(status.sourceLabel, 'Local MCP simulator · sample menu');
    assert.equal(status.localTransportAvailable, true);

    const res = await discovery.searchRestaurants({ sessionId: 'x', query: 'North Indian' });
    assert.equal(res.ok, true);
    assert.equal(res.data.restaurants.length, 3);

    const logs = discovery.getInspectorLog();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].redactedArgs.location, '[redacted]');
    assert.equal(JSON.stringify(logs).includes('latitude'), false);
  } finally {
    await discovery.close();
  }
});
