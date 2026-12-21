import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve('.qa/astra/regression');

function ensureQaDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test('full success lifecycle, dual-tab SSE sync, duplicate replay rejection, and screenshots', async ({ browser }) => {
  ensureQaDir();
  const studentCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const kitchenCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const errors = [];

  const student = await studentCtx.newPage();
  const kitchen = await kitchenCtx.newPage();
  student.on('pageerror', (e) => errors.push(e.message));
  student.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // Ensure clean default scene
  await student.request.post('http://127.0.0.1:4199/api/demo/scene', {
    data: { scene: 'one-more' },
  });

  await student.goto('/student');
  await kitchen.goto('/kitchen');

  await expect(student.getByRole('heading', { name: 'Keep the rice. Change the curry.' })).toBeVisible();
  await expect(student.getByText('14 joined · 1 more needed')).toBeVisible();
  await expect(kitchen.getByText('Wait for final count')).toBeVisible();

  // Save desktop initial screenshot for visual inspection
  await student.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-student-1366x768.png') });

  // Verify no horizontal overflow at desktop
  const deskOverflow = await student.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(deskOverflow).toBe(false);

  // Toggle bowl preview: Mess only -> With chana (wait for 240ms transition to settle)
  await student.getByRole('button', { name: /Mess only/i }).click();
  await expect(student.getByText('Mess only · ₹0 extra').first()).toBeVisible();
  await student.waitForTimeout(320);
  await student.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-student-mess-only.png') });
  await student.getByRole('button', { name: /With chana/i }).click();

  // Fail-next-payment test: arm -> fail -> retry succeeds
  await student.getByRole('button', { name: 'Demo tools' }).click();
  await student.getByRole('button', { name: /Fail next payment/i }).click();
  await student.getByRole('button', { name: 'Close dialog' }).click();

  await student.getByRole('link', { name: /Review add-on · ₹59/i }).click();
  await expect(student.getByText('Demo payment · No money will move')).toBeVisible();
  await student.getByRole('button', { name: /Simulate ₹59 payment/i }).click();
  await expect(student.getByRole('alert')).toContainText('Simulated payment failed');

  // Retry succeeds
  await student.getByRole('button', { name: /Retry simulated ₹59 payment/i }).click();
  await expect(student.getByText(/₹59 simulated payment confirmed/i)).toBeVisible();
  await expect(student.getByText('You made it 15')).toBeVisible();
  await expect(student.getByText('Minimum met · 5 spots left')).toBeVisible();
  await expect(student.getByText('Final count at 6:30 PM')).toBeVisible();
  await expect(student.locator('.marks .filled')).toHaveCount(15);
  await expect(student.locator('.pickup-code-display')).toHaveCount(0);

  // Dual-tab SSE: Kitchen tab updates to forecast 15 WITHOUT manual reload!
  await expect(kitchen.getByText('15', { exact: true }).first()).toBeVisible({ timeout: 5000 });

  // Cutoff via Demo drawer
  await student.getByRole('button', { name: 'Demo tools' }).click();
  await student.getByRole('button', { name: /Jump to 6:30 PM/i }).click();
  await expect(student.getByText('Dinner confirmed')).toBeVisible();

  // Kitchen tab automatically displays single ticket for 15 × ₹43 = ₹645
  await expect(kitchen.getByText('15 × ₹43')).toBeVisible({ timeout: 5000 });
  await expect(kitchen.getByText('₹645', { exact: true })).toBeVisible();
  await kitchen.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-kitchen-ticket.png') });

  await kitchen.getByRole('button', { name: 'Start preparation' }).click();
  await kitchen.getByRole('button', { name: 'Mark 15 packed' }).click();
  await expect(kitchen.getByText('15 sealed portions packed')).toBeVisible();

  // Pickup handoff & redemption
  await kitchen.goto('/pickup');
  await kitchen.getByRole('button', { name: /Collect batch/i }).click();
  await kitchen.getByRole('button', { name: /Confirm handoff/i }).click();
  await expect(kitchen.getByText('Handoff complete · Counter A open')).toBeVisible();

  // Student order page automatically reveals 6-digit pickup code + QR
  const codeEl = student.locator('.pickup-code-display');
  await expect(codeEl).toBeVisible({ timeout: 5000 });
  const pickupCode = (await codeEl.textContent()).trim();
  expect(pickupCode).toMatch(/^\d{6}$/);
  await student.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-student-pickup-qr.png') });

  // Verify manual code entry at Counter A
  await kitchen.getByLabel('6-digit pickup code').fill(pickupCode);
  await kitchen.getByRole('button', { name: 'Verify and hand over' }).click();
  await expect(kitchen.getByText('1 collected · 14 remaining', { exact: true })).toBeVisible();

  // Student receipt updates live to Collected
  await expect(student.getByText('Collected · Enjoy dinner')).toBeVisible({ timeout: 5000 });

  await student.reload();
  await expect(student.getByText('Collected · Enjoy dinner')).toBeVisible();
  await expect(student.locator('.pickup-code-display')).toHaveCount(0);

  // Replay last scan rejected with no second decrement
  await kitchen.getByRole('button', { name: 'Replay last scan' }).click();
  await expect(kitchen.getByRole('alert')).toContainText('Already collected');
  await expect(kitchen.getByText('1 collected · 14 remaining', { exact: true })).toBeVisible();

  const unexpectedErrors = errors.filter((e) => !e.includes('status of 402 (Payment Required)'));
  expect(unexpectedErrors).toEqual([]);
  await studentCtx.close();
  await kitchenCtx.close();
});

test('missed minimum refund, Operator Plan dinner discovery, Economics, edge scenes, and mobile viewports', async ({ page }) => {
  ensureQaDir();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Missed minimum flow
  await page.request.post('http://127.0.0.1:4199/api/demo/scene', { data: { scene: 'missed-min' } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/student');
  await expect(page.getByText('13 joined · 2 more needed')).toBeVisible();
  const m390Overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(m390Overflow).toBe(false);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-student-390x844.png') });

  // Check 360x800 too
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-student-360x800.png') });
  const m360Overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(m360Overflow).toBe(false);

  // Join to 14, close window, finish refund
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('link', { name: /Review add-on · ₹59/i }).click();
  await page.getByRole('button', { name: /Simulate ₹59 payment/i }).click();
  await expect(page.getByText('14 joined · 1 more needed')).toBeVisible();

  await page.getByRole('button', { name: 'Demo tools' }).click();
  await page.getByRole('button', { name: /Jump to 6:30 PM/i }).click();
  await expect(page.getByRole('status').getByText(/₹59 refund pending/i)).toBeVisible();
  await expect(page.getByText('14 joined. We needed 15.')).toBeVisible();
  await page.getByRole('button', { name: 'Demo tools' }).click();
  await page.getByRole('button', { name: /Finish simulated refunds/i }).click();
  await expect(page.getByRole('status').getByText(/₹59 refunded/i)).toBeVisible();
  await page.reload();
  await expect(page.getByText('₹59 refunded')).toBeVisible();
  const cancelled = (await (await page.request.get('/api/state')).json()).data;
  expect([cancelled.ticketCount, cancelled.tripCount]).toEqual([0,0]);

  // No suitable side scene
  await page.request.post('http://127.0.0.1:4199/api/demo/scene', { data: { scene: 'no-suitable-side' } });
  await page.goto('/student');
  await expect(page.getByText('No extra side needed tonight')).toBeVisible();

  // Sold out scene
  await page.request.post('http://127.0.0.1:4199/api/demo/scene', { data: { scene: 'sold-out' } });
  await page.goto('/student');
  await expect(page.getByText('Full · 20 of 20', { exact: true })).toBeVisible();

  // Plan dinner Operator discovery + Economics
  await page.request.post('http://127.0.0.1:4199/api/demo/scene', { data: { scene: 'plan-dinner' } });
  await page.goto('/operator');
  await page.getByRole('button', { name: /Find sample restaurants/i }).click();
  await expect(page.getByText('Campus Curry Co.')).toBeVisible();
  await expect(page.getByText('Sunset Kitchen')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-operator-pairing.png') });

  await page.getByRole('button', { name: /Campus Curry Co/ }).first().click();
  await page.getByText('View restaurant menu').click();
  await expect(page.getByText('Curries & Gravies')).toBeVisible();
  await page.getByRole('button', { name: 'Publish to students' }).click();
  await page.getByRole('button', { name: 'Simulate 14 other residents joining' }).click();

  // Check Economics tab math
  await page.getByRole('link', { name: /Economics/i }).click();
  await expect(page.getByText('₹885').first()).toBeVisible();
  await expect(page.getByText('₹645').first()).toBeVisible();
  await expect(page.getByText('₹30').first()).toBeVisible();
  await page.getByText('Edit assumptions').click();
  await page.getByLabel('Kitchen payout (₹)').fill('48');
  await expect(page.getByText(/Break-even needs 24 portions/)).toBeVisible();
  await expect(page.getByText('−₹45')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-operator-economics.png') });

  // Student now sees the Operator-opened batch with 14 paid
  await page.goto('/student');
  await expect(page.getByText('14 joined · 1 more needed')).toBeVisible();

  expect(errors).toEqual([]);
});