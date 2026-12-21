import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
const record = process.argv.includes('--record');
const dir = '.qa/live/';
fs.mkdirSync(dir, { recursive: true });
const port = record ? 4196 : 4195,
  url = 'http://localhost:' + port;
const server = spawn(process.execPath, ['server/src/campus.js'], {
  env: {
    ...process.env,
    MESS_DEMO_DAY: 'tuesday',
    MESS_SCHEDULE: 'demo',
    MESS_RESTAURANT_ID: '',
    CAMPUS_PORT: String(port),
    FOOD_MODE: record ? 'sample' : 'auto',
  },
  stdio: 'inherit',
});
const b = await chromium.launch();
try {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url + '/api/state')).ok) break;
    } catch {
      /* Wait for the isolated listener. */
    }
    await sleep(200);
  }
  const viewport = { width: 1440, height: 900 };
  const ctx = await b.newContext({
    viewport,
    recordVideo: record ? { dir, size: viewport } : undefined,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await ctx.route('**/*', (route) =>
    route.request().url().startsWith(url) ? route.continue() : route.abort(),
  );
  const click = async (text) => {
    const loc = p.getByText(text, { exact: true }).first();
    await loc.scrollIntoViewIfNeeded();
    if (record) await loc.hover();
    await loc.click();
  };
  const visible = async (text) => p.getByText(text, { exact: true }).first().waitFor();
  const snap = async (name) => {
    if (!record) {
      await p.evaluate(() => globalThis.document.fonts.ready);
      await sleep(200);
      await p.screenshot({ path: dir + name + '.png' });
      assert.ok(
        await p.evaluate(() => globalThis.document.body.scrollWidth <= globalThis.innerWidth),
        name,
      );
    }
  };
  const state = async () => await (await ctx.request.get(url + '/api/state')).json();
  const start = Date.now();
  const at = async (sec) => {
    if (record) await sleep(Math.max(0, start + 1000 * sec - Date.now()));
  };
  await p.goto(url);
  await visible('Campus Curry Co.');
  if (!record) {
    for (const [width, height] of [
      [1440, 900],
      [1366, 768],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height });
      await snap('home' + width);
    }
    await p.setViewportSize(viewport);
    await click('Biryani');
    await visible('Dum & Dastarkhwan');
    await p.locator('.logo').click();
    await click('Offers');
    await p.keyboard.press('Escape');
    await click('Help');
    await p.keyboard.press('Escape');
    await click('Student');
    await p.keyboard.press('Escape');
    await click('Campus');
    await p.keyboard.press('Escape');
    await click('Cart');
    await visible('Your cart is empty');
    await click('Explore Mess+ →');
    await click('Weekly menu');
    await click('Sun');
    await click('Select snacks');
    await visible('No snacks');
    await click('Weekly menu');
    await click('Tue');
    await click('Select dinner');
    await visible('Seasonal dry sabzi');
    assert.deepEqual((await state()).meal.items, [
      'Jeera rice',
      'Chana dal tadka',
      'Roti',
      'Seasonal dry sabzi',
      'Gulab jamun',
    ]);
    await visible('ADD');
    const first = await (await ctx.request.get(url + '/api/special')).json();
    await p.reload();
    await visible('ADD');
    assert.equal(
      (await (await ctx.request.get(url + '/api/special')).json()).special.offerId,
      first.special.offerId,
    );
    await click('ADD');
    await click('VIEW CART →');
    await click('Remove');
    await visible('Your cart is empty');
    await click('Explore Mess+ →');
    await click('Weekly menu');
    await click('Fri');
    await click('Veg · Paneer keema');
    await visible('Paneer keema');

    await visible('ADD');
    assert.equal(await p.locator('.special h2').innerText(), 'Rajma Masala');
    await click('ADD');
    await visible('VIEW CART →');

    await click('Weekly menu');
    await click('Tue');
    await click('Select dinner');
    await visible('Seasonal dry sabzi');
    assert.equal((await state()).cart, null);
    await click('Stick with mess →');
  }
  await at(7);
  await p.locator('.campaign').click();
  await visible('Seasonal dry sabzi');
  await snap('mess');
  await visible('From Campus Curry Co.');
  await visible('ADD');
  await snap('menu');
  if (!record) {
    await p.setViewportSize({ width: 390, height: 844 });
    await snap('menu390');
    await p.setViewportSize(viewport);
  }
  await at(34);
  await click('ADD');
  await visible('VIEW CART →');
  assert.equal((await state()).joined, 14);
  await at(37);
  await click('VIEW CART →');
  await snap('cart');
  if (!record) {
    await p.setViewportSize({ width: 390, height: 844 });
    await snap('cart390');
    await p.setViewportSize(viewport);
    await p.keyboard.press('f');
    await p.getByLabel('Rehearsal controls').click();
    await click('Fail next payment');
    await p.locator('dialog').waitFor({ state: 'hidden' });
    await click('Simulate payment · ₹59');
    await visible('Payment simulation failed. Please retry.');
  }
  await at(48);
  await click('Simulate payment · ₹59');
  await visible('You’re the 15th! Minimum met.');
  await snap('paid');
  if (!record) {
    await p.keyboard.press('p');
    await sleep(400);
    assert.ok((await state()).paused);
    await p.keyboard.press('n');
    await visible('Dinner confirmed');
    await p.keyboard.press('p');
  }
  await p.getByRole('heading', { name: 'Ready at counter' }).waitFor({ timeout: 17000 });
  const ready = await state();
  assert.equal(ready.trips, 1);
  assert.equal(ready.tickets, 1);
  assert.equal(ready.joined, 15);
  await snap('pickup');
  await at(64);
  await click('Simulate counter scan');
  await visible('Collected · Enjoy your dinner');
  if (!record) {
    const replay = await ctx.request.post(url + '/api/action', {
      data: { generation: ready.generation, action: 'scan', token: ready.token },
    });
    assert.equal(replay.status(), 409);
    await p.reload();
    await visible('Collected · Enjoy your dinner');
  }
  await at(69);
  await p.keyboard.press('2');
  await visible('Campus Curry Co.');
  await at(70);
  await p.locator('.campaign').click();
  await visible('From Campus Curry Co.');
  await at(71);

  await visible('ADD');
  await at(72);
  await click('ADD');
  await at(73);
  await click('VIEW CART →');
  await at(74);
  await click('Simulate payment · ₹59');
  await visible('₹59 refund initiated');
  await visible('₹59 refunded · simulated');
  await snap('refund');
  assert.equal((await state()).trips, 0);
  assert.equal((await state()).tickets, 0);
  await at(81);
  await click('View original meal →');
  await visible('Gulab jamun');
  await at(86);
  assert.deepEqual(errors, []);
  await ctx.close();
  if (record) await p.video().saveAs(dir + 'MessPlus-sample-rehearsal.webm');
  console.log('Sample success, collection, missed minimum and refund verified.');
} finally {
  await b.close();
  server.kill();
}
