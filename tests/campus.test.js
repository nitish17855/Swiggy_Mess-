import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { mealFor } from '../consumer/meals.js';
test('Dinner rules change for Friday, Sunday snacks and Tuesday dinner', () => {
  assert.equal(mealFor(7).targets[0], 'paneer butter masala');
  assert.equal(mealFor(19).targets.includes('paneer butter masala'), false);
  assert.deepEqual(mealFor(26).targets, []);
});
for (const mode of ['live', 'auto'])
  test('Consumer ' + mode + ' controlled SDK session, scoped selection and timeout', async (t) => {
    const port = mode === 'auto' ? 4197 : 4198;
    const origin = 'http://localhost:' + port;
    const child = spawn(
      process.execPath,
      ['--import', './tests/controlled-fetch.mjs', 'server/src/campus.js'],
      {
        env: {
          ...process.env,
          MESS_DEMO_DAY: 'tuesday',
          MESS_SCHEDULE: 'demo',
          MESS_RESTAURANT_ID: '',
          CAMPUS_PORT: String(port),
          FOOD_MODE: mode,
          SWIGGY_MCP_URL: '',
          SWIGGY_CLIENT_ID: '',
          SWIGGY_OAUTH_REDIRECT_URI: origin + '/api/connect/swiggy/callback',
        },
      },
    );
    t.after(() => child.kill());
    let cookie = '';
    const request = (path, body) =>
      fetch(origin + '/api/' + path, {
        redirect: 'manual',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        method: body ? 'POST' : 'GET',
      });
    const api = async (path, body) => (await request(path, body)).json();
    for (let i = 0; i < 80; i++) {
      try {
        await api('state');
        break;
      } catch {
        await sleep(120);
      }
    }
    const query = 'North Indian';
    const initial = await api('browse', { query });
    if (mode === 'live') assert.ok(initial.error && !initial.list);
    else assert.equal(initial.sample, true);
    const start = await request('connect/swiggy/start');
    cookie = start.headers.get('set-cookie').split(';')[0];
    const code = new URL(start.headers.get('location')).searchParams.get('state');
    assert.equal(
      (await request('connect/swiggy/callback?code=test&state=' + code)).headers.get('location'),
      '/mess',
    );
    const { key, list } = await api('browse', { query });
    const selected = { key, id: list[0].id, query: 'paneer butter masala' };
    const { special: offer } = await api('special');
    assert.equal((await api('special')).special.offerId, offer.offerId);
    assert.equal(offer.restaurant, 'Controlled kitchen');
    assert.equal(offer.name, 'House Kadai Paneer');
    assert.equal(offer.itemId, 'dish-1');
    const { generation } = await api('state');
    const action = (action) => api('action', { action, generation, handle: offer.handle });
    assert.equal((await action('add')).joined, 14);
    const failed = await api('browse', selected);
    if (mode === 'live') assert.ok(failed.error && !failed.list);
    else assert.equal(failed.list[0].name, 'Campus Curry Co.');
    const paid = await action('pay');
    assert.equal(paid.order.name, offer.name);
    assert.equal(paid.order.sample, false);
    assert.equal(paid.joined, 15);
    assert.ok((await action('pay')).error);
    assert.equal((await api('state')).joined, 15);
  });
