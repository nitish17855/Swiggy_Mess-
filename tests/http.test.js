import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/src/app.js';
import { createDemoStore } from '../server/src/store/demoStore.js';
import { loadConfig } from '../server/src/config/env.js';

async function startTestServer(opts = {}) {
  const store = opts.store || createDemoStore({ initialScene: opts.initialScene || 'one-more' });
  const config = opts.config || loadConfig({ FOOD_PROVIDER: 'mock', DEMO_CONTROLS: 'true' });
  const { app, shutdown } = createApp({ config, store });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    store,
    close: async () => {
      await shutdown();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('offline mode needs an explicit opt-in, then enables campus OAuth without changing payments',async t=>{
  const srv=await startTestServer();
  t.after(srv.close);
  const request=(path,body)=>fetch(srv.baseUrl+'/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const state=async()=>(await (await request('state')).json()).data;
  const status=async()=>(await (await request('food/status')).json()).data;
  const before=await state();
  assert.equal((await request('connect/swiggy/start')).status,400);
  assert.equal((await request('food/enable-swiggy',{})).status,400);
  assert.equal((await status()).sourceMode,'mock');
  assert.equal((await request('food/enable-swiggy',{confirm:true})).status,200);
  const active=await status();
  assert.equal(active.sourceMode,'live');
  assert.equal(active.remoteConfigured,true);
  assert.equal(active.locationLabel,'NIT Jamshedpur');
  assert.equal(active.connected,false);
  assert.equal(active.redirectUri,'http://localhost:4174/api/connect/swiggy/callback');
  assert.equal((await request('food/restaurants',{query:'North Indian'})).status,401);
  assert.equal((await status()).sourceMode,'live');
  await request('food/use-local',{});
  assert.equal((await status()).sourceMode,'mock');
  assert.equal((await state()).batch.paidCount,before.batch.paidCount);
});

test('HTTP integration: full Student -> Kitchen -> Pickup -> Redeem -> Replay lifecycle and strict input guards', async () => {
  const srv = await startTestServer();
  try {
    // Health
    const health = await fetch(`${srv.baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.sourceMode, 'mock');

    // Unknown API path returns JSON 404 (not HTML)
    const missing = await fetch(`${srv.baseUrl}/api/does-not-exist`);
    assert.equal(missing.status, 404);
    const missingJson = await missing.json();
    assert.equal(missingJson.error.code, 'API_NOT_FOUND');

    // Reject client price override
    const snap = (await fetch(`${srv.baseUrl}/api/state`).then((r) => r.json())).data;
    const overrideRes = await fetch(`${srv.baseUrl}/api/student/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'ov-1' },
      body: JSON.stringify({
        batchId: snap.batch.batchId,
        generation: snap.generation,
        amountPaise: 100,
      }),
    });
    assert.equal(overrideRes.status, 400);

    // Malformed JSON
    const badJson = await fetch(`${srv.baseUrl}/api/demo/scene`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    assert.equal(badJson.status, 400);

    // Cross-origin state mutation blocked
    const crossOrigin = await fetch(`${srv.baseUrl}/api/student/preference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' },
      body: JSON.stringify({ messOnly: true }),
    });
    assert.equal(crossOrigin.status, 403);

    // Reserve as featured student (14 -> 15)
    const payRes = await fetch(`${srv.baseUrl}/api/student/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'http-k1' },
      body: JSON.stringify({ batchId: snap.batch.batchId, generation: snap.generation }),
    });
    assert.equal(payRes.status, 201);
    const payJson = await payRes.json();
    assert.equal(payJson.data.paidCount, 15);
    assert.equal(payJson.data.batchState, 'OPEN');

    // Cutoff -> CONFIRMED + 1 ticket
    const cut = await fetch(`${srv.baseUrl}/api/demo/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generation: snap.generation, action: 'closeWindow' }),
    }).then((r) => r.json());
    assert.equal(cut.data.batchState, 'CONFIRMED');

    // Kitchen start & pack
    await fetch(`${srv.baseUrl}/api/kitchen/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId: snap.batch.batchId, generation: snap.generation, action: 'start' }),
    });
    const packed = await fetch(`${srv.baseUrl}/api/kitchen/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId: snap.batch.batchId, generation: snap.generation, action: 'pack' }),
    }).then((r) => r.json());
    assert.equal(packed.data.batchState, 'PACKED');

    // Pickup collect & handoff
    await fetch(`${srv.baseUrl}/api/pickup/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId: snap.batch.batchId, generation: snap.generation, action: 'collectBatch' }),
    });
    const handoff = await fetch(`${srv.baseUrl}/api/pickup/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId: snap.batch.batchId, generation: snap.generation, action: 'confirmHandoff' }),
    }).then((r) => r.json());
    assert.equal(handoff.data.batchState, 'AT_COUNTER');

    // Featured student gets pickup code; public /api/state hides it
    const me = (await fetch(`${srv.baseUrl}/api/student/me`).then((r) => r.json())).data;
    const code = me.reservation.pickupCredential.code;
    const stateText = await fetch(`${srv.baseUrl}/api/state`).then((r) => r.text());
    assert.equal(stateText.includes(code), false);

    // Redeem with code
    const red = await fetch(`${srv.baseUrl}/api/pickup/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId: snap.batch.batchId, generation: snap.generation, code }),
    }).then((r) => r.json());
    assert.equal(red.ok, true);
    assert.equal(red.data.collectedCount, 1);
    assert.equal(red.data.remainingCount, 14);

    // Replay returns ALREADY_COLLECTED
    const replay = await fetch(`${srv.baseUrl}/api/demo/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generation: snap.generation, action: 'replayLastScan' }),
    });
    assert.equal(replay.status, 409);
    assert.equal((await replay.json()).error.code, 'ALREADY_COLLECTED');
  } finally {
    await srv.close();
  }
});

test('HTTP integration: Plan dinner operator discovery -> draft -> open -> seed14 -> visible on Student; Discovery unavailable preserves batch', async () => {
  const srv = await startTestServer({ initialScene: 'plan-dinner' });
  try {
    let snap = (await fetch(`${srv.baseUrl}/api/state`).then((r) => r.json())).data;
    assert.equal(snap.batch, null);

    // Search restaurants
    const rests = await fetch(`${srv.baseUrl}/api/food/restaurants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'North Indian' }),
    }).then((r) => r.json());
    assert.equal(rests.data.restaurants.length, 3);

    // Scoped dish search on Campus Curry Co.
    const dishes = await fetch(`${srv.baseUrl}/api/food/dishes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restaurantId: 'demo-k1', query: 'chana masala', vegOnly: true }),
    }).then((r) => r.json());
    assert.equal(dishes.data.items.length, 1);
    const selId = dishes.data.items[0].sourceSelectionId;

    // Create draft server-side from seen handle
    const draftRes = await fetch(`${srv.baseUrl}/api/operator/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generation: snap.generation, sourceSelectionId: selId }),
    }).then((r) => r.json());
    assert.equal(draftRes.ok, true);

    // Open simulated batch (starts at 0)
    const openRes = await fetch(`${srv.baseUrl}/api/operator/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generation: snap.generation, draftId: draftRes.data.draft.draftId }),
    }).then((r) => r.json());
    assert.equal(openRes.ok, true);
    assert.equal(openRes.data.paidCount, 0);

    // Seed 14 other residents once
    const seedRes = await fetch(`${srv.baseUrl}/api/demo/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generation: snap.generation, action: 'seed14' }),
    }).then((r) => r.json());
    assert.equal(seedRes.ok, true);
    assert.equal(seedRes.data.paidCount, 14);

    // Switch to discovery-unavailable: paid batch must be preserved!
    const faultScene = await fetch(`${srv.baseUrl}/api/demo/scene`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scene: 'discovery-unavailable' }),
    }).then((r) => r.json());
    assert.equal(faultScene.data.batch.paidCount, 14);

    // Operator lookup fails deterministically
    const failSearch = await fetch(`${srv.baseUrl}/api/food/restaurants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'North Indian' }),
    });
    assert.equal(failSearch.status, 503);

    // Explicit return to local examples recovers cleanly and preserves batch
    const recover = await fetch(`${srv.baseUrl}/api/food/use-local`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).then((r) => r.json());
    assert.equal(recover.ok, true);
    snap = (await fetch(`${srv.baseUrl}/api/state`).then((r) => r.json())).data;
    assert.equal(snap.batch.paidCount, 14);
  } finally {
    await srv.close();
  }
});

test('HTTP integration: SSE /api/events sends immediate connected hint', async () => {
  const srv = await startTestServer();
  try {
    const chunk = await new Promise((resolve, reject) => {
      const req = http.get(`${srv.baseUrl}/api/events`, (res) => {
        assert.match(res.headers['content-type'], /text\/event-stream/);
        res.once('data', (buf) => {
          const text = buf.toString('utf8');
          req.destroy();
          resolve(text);
        });
      });
      req.on('error', reject);
    });
    assert.ok(chunk.includes('event: state'));
    assert.ok(chunk.includes('"reason":"connected"'));
  } finally {
    await srv.close();
  }
});