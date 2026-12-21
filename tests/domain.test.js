import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoStore } from '../server/src/store/demoStore.js';
import { computeEconomics, formatINR, normalizeRetailPrice } from '../server/src/domain/money.js';
import { evaluateDishPairing } from '../server/src/domain/pairing.js';
import { MESS_MENUS, MONEY, BATCH_RULES } from '../server/src/config/defaults.js';

test('default scene starts at 14 others, joining reaches 15 still OPEN with 0 tickets, cutoff issues exactly 1 ticket', () => {
  const store = createDemoStore({ initialScene: 'one-more' });
  let snap = store.getPublicSnapshot();
  assert.equal(snap.batch.paidCount, 14);
  assert.equal(snap.batch.committedPaise, 82600);
  assert.equal(snap.batch.state, 'OPEN');
  assert.equal(snap.ticketCount, 0);

  const pay = store.reserveFeatured({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    idempotencyKey: 'k-1',
    payloadHash: 'h-1',
  });
  assert.equal(pay.ok, true);
  assert.equal(pay.status, 201);
  assert.equal(pay.data.paidCount, 15);
  assert.equal(store.getFeaturedStudentView().reservation.crossedMinimum, true);
  assert.equal(pay.data.batchState, 'OPEN');

  snap = store.getPublicSnapshot();
  assert.equal(snap.ticketCount, 0);

  const close1 = store.runDemoAction({ generation: snap.generation, action: 'closeWindow' });
  assert.equal(close1.ok, true);
  assert.equal(close1.data.batchState, 'CONFIRMED');
  assert.equal(close1.data.lockedQuantity, 15);

  const close2 = store.runDemoAction({ generation: snap.generation, action: 'closeWindow' });
  assert.equal(close2.ok, false);
  assert.equal(store.getPublicSnapshot().ticketCount, 1);
  assert.equal(store.getPublicSnapshot().ticket.payoutTotalPaise, 15 * 4300);
});

test('missed minimum cancels at cutoff, zero tickets, zero trips, idempotent refunds', () => {
  const store = createDemoStore({ initialScene: 'missed-min' });
  let snap = store.getPublicSnapshot();
  assert.equal(snap.batch.paidCount, 13);

  store.reserveFeatured({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    idempotencyKey: 'mm-1',
    payloadHash: 'h-mm-1',
  });

  const closed = store.runDemoAction({ generation: snap.generation, action: 'closeWindow' });
  assert.equal(closed.ok, true);
  assert.equal(closed.data.batchState, 'CANCELLED');
  assert.equal(closed.data.ticketIssued, false);
  assert.equal(store.getFeaturedStudentView().reservation.crossedMinimum, false);

  snap = store.getPublicSnapshot();
  assert.equal(snap.ticketCount, 0);
  assert.equal(snap.tripCount, 0);
  assert.equal(store.getFeaturedStudentView().reservation.paymentState, 'REFUND_PENDING');

  const ref1 = store.runDemoAction({ generation: snap.generation, action: 'finishRefunds' });
  assert.equal(ref1.ok, true);
  assert.equal(ref1.data.newlyRefunded, 14);
  assert.equal(store.getFeaturedStudentView().reservation.paymentState, 'REFUNDED');

  const ref2 = store.runDemoAction({ generation: snap.generation, action: 'finishRefunds' });
  assert.equal(ref2.ok, true);
  assert.equal(ref2.data.newlyRefunded, 0);
  assert.equal(ref2.data.alreadyRefunded, true);
  assert.equal(ref2.data.refundedCount, 14);
});

test('final portion race allows only one of two distinct identities to take spot 20', () => {
  const store = createDemoStore({ initialScene: 'final-portion' });
  const snap = store.getPublicSnapshot();
  assert.equal(snap.batch.paidCount, 19);

  const a = store.reserveForTestIdentity({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    studentId: 'test-student-a',
    studentLabel: 'Student A',
    idempotencyKey: 'race-a',
    payloadHash: 'ha',
  });
  const b = store.reserveForTestIdentity({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    studentId: 'test-student-b',
    studentLabel: 'Student B',
    idempotencyKey: 'race-b',
    payloadHash: 'hb',
  });

  const successes = [a, b].filter((r) => r.ok);
  const fullRejects = [a, b].filter((r) => !r.ok && r.code === 'BATCH_FULL');
  assert.equal(successes.length, 1);
  assert.equal(fullRejects.length, 1);
  assert.equal(store.getPublicSnapshot().batch.paidCount, 20);
});

test('idempotency retry, conflict, duplicate student, failNextPayment retry, and wrong-order rejections', () => {
  const store = createDemoStore({ initialScene: 'one-more' });
  const snap = store.getPublicSnapshot();

  // Fail-next-payment causes exactly one failed attempt with 0 count change
  store.runDemoAction({ generation: snap.generation, action: 'failNextPayment' });
  const failed = store.reserveFeatured({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    idempotencyKey: 'fail-k',
    payloadHash: 'h-same',
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'SIMULATED_PAYMENT_FAILED');
  assert.equal(store.getPublicSnapshot().batch.paidCount, 14);

  // Deliberate retry with new key succeeds
  const ok1 = store.reserveFeatured({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    idempotencyKey: 'ok-k',
    payloadHash: 'h-ok',
  });
  assert.equal(ok1.ok, true);
  assert.equal(store.getPublicSnapshot().batch.paidCount, 15);

  // Exact same key & payload returns cached success without adding a portion
  const replay = store.reserveFeatured({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    idempotencyKey: 'ok-k',
    payloadHash: 'h-ok',
  });
  assert.equal(replay.ok, true);
  assert.equal(store.getPublicSnapshot().batch.paidCount, 15);

  // Same key, different payload rejected
  const conflict = store.reserveFeatured({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    idempotencyKey: 'ok-k',
    payloadHash: 'h-different',
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'IDEMPOTENCY_CONFLICT');

  // New key, same student rejected
  const dup = store.reserveFeatured({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    idempotencyKey: 'new-k-dup',
    payloadHash: 'h-dup',
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.code, 'ALREADY_RESERVED');

  // Out-of-order kitchen/pickup actions rejected before cutoff
  assert.equal(
    store.kitchenAction({ generation: snap.generation, batchId: snap.batch.batchId, action: 'start' }).ok,
    false
  );
  assert.equal(
    store.pickupAction({ generation: snap.generation, batchId: snap.batch.batchId, action: 'collectBatch' }).ok,
    false
  );

  // Cutoff blocks new joins
  store.runDemoAction({ generation: snap.generation, action: 'closeWindow' });
  const late = store.reserveForTestIdentity({
    generation: snap.generation,
    batchId: snap.batch.batchId,
    studentId: 'late-student',
    studentLabel: 'Late',
    idempotencyKey: 'late-k',
    payloadHash: 'late-h',
  });
  assert.equal(late.ok, false);
  assert.equal(late.code, 'WINDOW_CLOSED');
});

test('pickup redemption validates single-use, replay rejection, prior-scene invalidation, and batch completion', () => {
  const store = createDemoStore({ initialScene: 'ready-to-collect' });
  const snap1 = store.getPublicSnapshot();
  const me1 = store.getFeaturedStudentView();
  const oldCode = me1.reservation.pickupCredential.code;
  const oldToken = me1.reservation.pickupCredential.token;
  assert.match(oldCode, /^\d{6}$/);

  // Public state must never leak pickup credentials
  assert.equal(JSON.stringify(snap1).includes(oldToken), false);
  assert.equal(JSON.stringify(snap1).includes(oldCode), false);

  // Invalid code rejected
  const bad = store.redeem({
    generation: snap1.generation,
    batchId: snap1.batch.batchId,
    code: '999999',
  });
  assert.equal(bad.ok, false);

  // Valid code redeems once
  const redeemed = store.redeem({
    generation: snap1.generation,
    batchId: snap1.batch.batchId,
    code: oldCode,
  });
  assert.equal(redeemed.ok, true);
  assert.equal(redeemed.data.collectedCount, 1);
  assert.equal(redeemed.data.remainingCount, 14);
  assert.equal(store.getFeaturedStudentView().reservation.pickupCredential, null);
  assert.equal(store.getFeaturedStudentView().reservation.fulfilmentState, 'COLLECTED');

  // Replaying the same QR token or code fails with ALREADY_COLLECTED
  const replayTok = store.redeem({
    generation: snap1.generation,
    batchId: snap1.batch.batchId,
    token: oldToken,
  });
  assert.equal(replayTok.ok, false);
  assert.equal(replayTok.code, 'ALREADY_COLLECTED');
  assert.equal(store.getPublicSnapshot().batch.collectedCount, 1);

  // Resetting scene invalidates prior-generation code
  store.loadScene('ready-to-collect');
  const snap2 = store.getPublicSnapshot();
  assert.ok(snap2.generation > snap1.generation);
  const stale = store.redeem({
    generation: snap2.generation,
    batchId: snap2.batch.batchId,
    code: oldCode,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'PRIOR_SCENE_CODE');

  // Collecting every single reservation completes the batch
  const raw = store.getRawState();
  const codes = raw.reservations.map((r) => r.credential.code);
  for (const c of codes) {
    const r = store.redeem({ generation: snap2.generation, batchId: snap2.batch.batchId, code: c });
    assert.equal(r.ok, true);
  }
  assert.equal(store.getPublicSnapshot().batch.state, 'COMPLETED');
  assert.equal(store.getPublicSnapshot().batch.remainingCount, 0);
});

test('economics matches exact prompt math for base, payout 48, and non-positive unit contribution', () => {
  const base15 = computeEconomics({
    quantity: 15,
    customerPricePaise: MONEY.campusPricePaise,
    kitchenPayoutPaise: MONEY.kitchenPayoutPaise,
    otherVariableCostPaise: MONEY.otherVariableCostPaise,
    sharedTripAndHandoffPaise: MONEY.sharedTripAndHandoffPaise,
    minimum: BATCH_RULES.minimum,
    capacity: BATCH_RULES.capacity,
  });
  assert.equal(base15.customerPaymentsPaise, 88500);
  assert.equal(base15.kitchenPayoutTotalPaise, 64500);
  assert.equal(base15.otherVariableTotalPaise, 9000);
  assert.equal(base15.sharedTripAndHandoffPaise, 12000);
  assert.equal(base15.batchContributionPaise, 3000);
  assert.equal(base15.breakEvenPortions, 12);
  assert.equal(base15.maxPayoutAtMinimumPaise, 4500);

  const base12 = computeEconomics({ ...base15, quantity: 12 });
  assert.equal(base12.batchContributionPaise, 0);
  assert.equal(base12.meetsOperatingMinimum, false);

  const base20 = computeEconomics({ ...base15, quantity: 20 });
  assert.equal(base20.batchContributionPaise, 8000);

  const payout48_15 = computeEconomics({ ...base15, quantity: 15, kitchenPayoutPaise: 4800 });
  assert.equal(payout48_15.breakEvenPortions, 24);
  assert.equal(payout48_15.breakEvenAboveCapacity, true);
  assert.equal(payout48_15.batchContributionPaise, -4500);

  const payout48_20 = computeEconomics({ ...base15, quantity: 20, kitchenPayoutPaise: 4800 });
  assert.equal(payout48_20.batchContributionPaise, -2000);

  const zeroUnit = computeEconomics({ ...base15, quantity: 15, kitchenPayoutPaise: 5500 });
  assert.equal(zeroUnit.cannotBreakEven, true);
  assert.equal(zeroUnit.breakEvenPortions, null);
  assert.equal(computeEconomics({...base15,kitchenPayoutPaise:5400,sharedTripAndHandoffPaise:0}).cannotBreakEven,true);

  assert.equal(formatINR(5900), '₹59');
  assert.equal(formatINR(5950), '₹59.50');
  assert.equal(formatINR(-4500), '−₹45');
  assert.equal(normalizeRetailPrice({ rawPrice: 75, priceUnit: 'unknown' }).verified, false);
  assert.equal(normalizeRetailPrice({ rawPrice: 75, priceUnit: 'rupees' }).paise, 7500);
  assert.equal(normalizeRetailPrice({ rawPrice: 7500, priceUnit: 'paise' }).paise, 7500);
});

test('pairing rules enforce transparent checks and reject ineligible dishes/menus', () => {
  const rest = { id: 'demo-k1', name: 'Campus Curry Co.', availabilityStatus: 'OPEN' };
  const okDish = {
    id: 'demo-c1',
    restaurantId: 'demo-k1',
    restaurantName: 'Campus Curry Co.',
    name: 'Chana masala',
    isVeg: true,
    inStock: 'available',
  };
  assert.equal(evaluateDishPairing({ dish: okDish, selectedRestaurant: rest, messItems: MESS_MENUS.default }).eligible, true);
  assert.equal(
    evaluateDishPairing({ dish: okDish, selectedRestaurant: rest, messItems: MESS_MENUS.noSuitableSide }).code,
    'MENU_ALREADY_HAS_SIDE'
  );
  assert.equal(
    evaluateDishPairing({ dish: { ...okDish, isVeg: false }, selectedRestaurant: rest, messItems: MESS_MENUS.default }).code,
    'NON_VEG_SKIPPED'
  );
  assert.equal(
    evaluateDishPairing({ dish: { ...okDish, inStock: 'unavailable' }, selectedRestaurant: rest, messItems: MESS_MENUS.default }).code,
    'OUT_OF_STOCK'
  );
  assert.equal(
    evaluateDishPairing({ dish: { ...okDish, restaurantId: 'other-k' }, selectedRestaurant: rest, messItems: MESS_MENUS.default }).code,
    'WRONG_RESTAURANT'
  );
  assert.equal(
    evaluateDishPairing({ dish: { ...okDish, name: 'Dal tadka' }, selectedRestaurant: rest, messItems: MESS_MENUS.default }).code,
    'DUPLICATE_OF_MESS_ITEM'
  );
  assert.equal(
    evaluateDishPairing({ dish: { ...okDish, name: 'Aloo gobhi' }, selectedRestaurant: rest, messItems: MESS_MENUS.default }).code,
    'RECIPE_NOT_SUPPORTED'
  );
  assert.equal(
    evaluateDishPairing({ dish: { ...okDish, id: '' }, selectedRestaurant: rest, messItems: MESS_MENUS.default }).code,
    'MISSING_ITEM_ID'
  );
});
