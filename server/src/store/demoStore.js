import { EventEmitter } from 'node:events';
import { complementarySides } from '../domain/pairing.js';
import {
  BATCH_STATES,
  SCENE_IDS,
  SCENES,
} from '../config/defaults.js';
import {
  buildSceneState,
  closeWindow,
  countCollected,
  countEligibleForCollection,
  countPaidReservations,
  countRefunded,
  countRefundPending,
  createReservation,
  finishRefunds,
  openOfferFromDraft,
  performKitchenAction,
  performPickupAction,
  redeemPickup,
  seed14OtherResidents,
} from '../domain/transitions.js';

/**
 * Single authoritative in-memory demo store for one Node process.
 * Synchronous check-and-commit (no awaiting network I/O between checks and commits).
 * Each automated test creates an independent instance via createDemoStore().
 */
export function createDemoStore({ initialScene = 'one-more' } = {}) {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(100);

  let generation = 1;
  const usedCodes = new Set();
  const priorCredentialIndex = new Set();
  // Stores previously seen discovery items eligible for server-side draft resolution.
  const seenSelections = new Map();

  let state = buildSceneState({
    sceneId: SCENE_IDS.has(initialScene) ? initialScene : 'one-more',
    generation,
    usedCodes,
    priorCredentialIndex,
    previousState: null,
  });

  function emitUpdate(reason = 'state_changed') {
    emitter.emit('update', {
      generation: state.generation,
      revision: state.revision,
      reason,
    });
  }

  function getRawState() {
    return state;
  }

  function getPublicSnapshot() {
    const paidCount = countPaidReservations(state.reservations);
    const refundPendingCount = countRefundPending(state.reservations);
    const refundedCount = countRefunded(state.reservations);
    const collectedCount = countCollected(state.reservations);
    const eligibleCount = countEligibleForCollection(state.reservations);

    const featured = state.reservations.find((r) => r.isFeatured) || null;
    const batchPublic = state.batch
      ? {
          batchId: state.batch.batchId,
          generation: state.batch.generation,
          state: state.batch.state,
          minimum: state.batch.minimum,
          capacity: state.batch.capacity,
          paidCount,
          committedPaise: state.reservations.reduce((sum, r) => sum + r.amountPaise, 0),
          lockedQuantity: state.batch.lockedQuantity,
          handoffCount: state.batch.handoffCount,
          collectedCount,
          remainingCount:
            state.batch.handoffCount > 0 ? Math.max(0, eligibleCount - collectedCount) : 0,
          refundPendingCount,
          refundedCount,
          openedAt: state.batch.openedAt,
          cutoffAt: state.batch.cutoffAt,
          confirmedAt: state.batch.confirmedAt,
          cancelledAt: state.batch.cancelledAt,
          preparingAt: state.batch.preparingAt,
          packedAt: state.batch.packedAt,
          inTransitAt: state.batch.inTransitAt,
          atCounterAt: state.batch.atCounterAt,
          completedAt: state.batch.completedAt,
          spotsLeft:
            state.batch.state === BATCH_STATES.OPEN
              ? Math.max(0, state.batch.capacity - paidCount)
              : 0,
          neededForMinimum: Math.max(0, state.batch.minimum - paidCount),
        }
      : null;

    // Deliberately exclude private pickup credentials, opaque tokens, and idempotency maps!
    return {
      generation: state.generation,
      revision: state.revision,
      scene: state.scene,
      scenes: SCENES,
      clockIso: state.clockIso,
      clockPaused: state.clockPaused,
      featuredStudent: state.featuredStudent,
      hasFeaturedReservation: Boolean(featured),
      featuredReservationState: featured
        ? {
            reservationId: featured.id,
            paymentState: featured.paymentState,
            fulfilmentState: featured.fulfilmentState,
          }
        : null,
      messItems: state.messItems,
      suggestions: complementarySides(state.messItems),
      messOnlyPreference: state.messOnlyPreference,
      failNextPayment: state.failNextPayment,
      discoveryFault: state.discoveryFault,
      canSeed14: Boolean(
        state.batch &&
          state.batch.state === BATCH_STATES.OPEN &&
          !state.seededOthersUsed &&
          paidCount === 0
      ),
      hasLastRedeemedForReplay: Boolean(
        state.lastRedeemedCredential && state.lastRedeemedCredential.generation === state.generation
      ),
      offer: state.offer,
      draft: state.draft,
      batch: batchPublic,
      ticketCount: state.tickets.length,
      ticket: state.tickets[0] || null,
      tripCount: state.trips.length,
      trip: state.trips[0] || null,
      events: state.events.slice(-40),
    };
  }

  function getFeaturedStudentView() {
    const featured = state.reservations.find((r) => r.isFeatured) || null;
    if (!featured) {
      return {
        generation: state.generation,
        revision: state.revision,
        student: state.featuredStudent,
        reservation: null,
      };
    }

    const showPickupCredential =
      state.batch &&
      state.batch.state === BATCH_STATES.AT_COUNTER &&
      featured.fulfilmentState !== 'COLLECTED' &&
      featured.credential &&
      !featured.credential.redeemed;

    return {
      generation: state.generation,
      revision: state.revision,
      student: state.featuredStudent,
      reservation: {
        reservationId: featured.id,
        batchId: featured.batchId,
        amountPaise: featured.amountPaise,
        crossedMinimum: Boolean(featured.crossedMinimum),
        paymentState: featured.paymentState,
        fulfilmentState: featured.fulfilmentState,
        createdAt: featured.createdAt,
        refundInitiatedAt: featured.refundInitiatedAt,
        refundedAt: featured.refundedAt,
        collectedAt: featured.collectedAt,
        pickupCredential: showPickupCredential
          ? {
              code: featured.credential.code,
              token: featured.credential.token,
              issuedAt: featured.credential.issuedAt,
            }
          : null,
      },
    };
  }

  function recordSeenSelection(selection) {
    seenSelections.set(selection.sourceSelectionId, {
      ...selection,
      recordedAtRevision: state.revision,
    });
    // Bounded in-memory cache
    if (seenSelections.size > 100) {
      const oldest = seenSelections.keys().next().value;
      seenSelections.delete(oldest);
    }
  }

  function getSeenSelection(selectionId) {
    return seenSelections.get(selectionId) || null;
  }

  function loadScene(sceneId) {
    if (!SCENE_IDS.has(sceneId)) {
      return { ok: false, status: 400, code: 'UNKNOWN_SCENE', message: `Unknown scene "${sceneId}".` };
    }
    const preserveBatch =
      sceneId === 'discovery-unavailable' &&
      state.batch &&
      countPaidReservations(state.reservations) > 0;

    if (!preserveBatch) {
      generation += 1;
      seenSelections.clear();
    }

    state = buildSceneState({
      sceneId,
      generation: preserveBatch ? state.generation : generation,
      usedCodes,
      priorCredentialIndex,
      previousState: state,
    });
    emitUpdate('scene_changed');
    return { ok: true, status: 200, data: getPublicSnapshot() };
  }

  function clearDiscoveryFault() {
    if (!state.discoveryFault) return { ok: true, status: 200, data: { cleared: false } };
    const rev = state.revision + 1;
    state = {
      ...state,
      revision: rev,
      discoveryFault: false,
      events: [
        ...state.events,
        {
          revision: rev,
          type: 'DISCOVERY_FAULT_CLEARED',
          role: 'operator',
          message: 'Cleared the simulated discovery outage.',
          timeIso: state.clockIso,
          details: null,
        },
      ],
    };
    emitUpdate('discovery_recovered');
    return { ok: true, status: 200, data: { cleared: true } };
  }

  function setMessOnlyPreference(val) {
    const nextVal = Boolean(val);
    const rev = state.revision + 1;
    state = { ...state, messOnlyPreference: nextVal, revision: rev };
    emitUpdate('preference_changed');
    return { ok: true, status: 200, data: { messOnlyPreference: nextVal }, revision: rev };
  }

  function setMenu({generation: reqGen, messItems}) {
    if (reqGen!==state.generation || state.batch) {
      return {ok:false,status:409,code:'MENU_LOCKED',message:'Start an empty draft to change dinner. Existing batches stay locked.'};
    }
    seenSelections.clear();
    state={...state,scene:'plan-dinner',revision:state.revision+1,messItems:[...new Set(messItems)],draft:null};
    emitUpdate('menu_updated');
    return {ok:true,data:getPublicSnapshot()};
  }

  function setDraft({ generation: reqGen, draft }) {
    if (reqGen !== state.generation) {
      return { ok: false, status: 409, code: 'STALE_GENERATION', message: 'Stale demo generation.' };
    }
    const rev = state.revision + 1;
    state = {
      ...state,
      revision: rev,
      draft,
      events: [
        ...state.events,
        {
          revision: rev,
          type: 'DRAFT_CREATED',
          role: 'operator',
          message: `Operator prepared draft for ${draft.dishName} from ${draft.restaurantName}.`,
          timeIso: state.clockIso,
          details: null,
        },
      ],
    };
    emitUpdate('draft_updated');
    return { ok: true, status: 200, data: { draft }, revision: rev };
  }

  function clearDraftsOnSourceSwitch() {
    if (!state.draft) { seenSelections.clear(); return; }
    const rev = state.revision + 1;
    seenSelections.clear();
    state = { ...state, draft: null, revision: rev };
    emitUpdate('source_switched');
  }

  function reserveFeatured({ generation: reqGen, batchId, idempotencyKey, payloadHash }) {
    const result = createReservation({
      state,
      generation: reqGen,
      batchId,
      studentId: state.featuredStudent.id,
      studentLabel: state.featuredStudent.label,
      isFeatured: true,
      idempotencyKey,
      payloadHash,
    });
    if (result.state) {
      state = result.state;
      emitUpdate('reservation_created');
    } else if (result.mutateState) {
      state = result.mutateState;
      emitUpdate('payment_failed');
    }
    const { state: _s, mutateState: _m, ...publicResult } = result;
    return publicResult;
  }

  // Test-harness-only helper for concurrent identity competition (never exposed as an HTTP endpoint).
  function reserveForTestIdentity({ generation: reqGen, batchId, studentId, studentLabel, idempotencyKey, payloadHash }) {
    const result = createReservation({
      state,
      generation: reqGen,
      batchId,
      studentId,
      studentLabel,
      isFeatured: false,
      idempotencyKey,
      payloadHash,
    });
    if (result.state) {
      state = result.state;
      emitUpdate('reservation_created');
    } else if (result.mutateState) {
      state = result.mutateState;
      emitUpdate('payment_failed');
    }
    const { state: _s, mutateState: _m, ...publicResult } = result;
    return publicResult;
  }

  function runDemoAction({ generation: reqGen, action }) {
    if (reqGen !== state.generation) {
      return { ok: false, status: 409, code: 'STALE_GENERATION', message: 'Stale demo generation.' };
    }
    if (action === 'failNextPayment') {
      const rev = state.revision + 1;
      state = {
        ...state,
        failNextPayment: !state.failNextPayment,
        revision: rev,
        events: [
          ...state.events,
          {
            revision: rev,
            type: 'FAIL_FLAG_TOGGLED',
            role: 'demo',
            message: state.failNextPayment
              ? 'Next simulated payment attempt set to fail once.'
              : 'Fail-next-payment flag cleared.',
            timeIso: state.clockIso,
            details: null,
          },
        ],
      };
      emitUpdate('flag_changed');
      return { ok: true, status: 200, revision: rev, data: { failNextPayment: state.failNextPayment } };
    }

    if (action === 'closeWindow') {
      const result = closeWindow({ state, generation: reqGen });
      if (result.state) {
        state = result.state;
        emitUpdate('window_closed');
      }
      const { state: _s, ...pub } = result;
      return pub;
    }

    if (action === 'finishRefunds') {
      const result = finishRefunds({ state, generation: reqGen });
      if (result.state) {
        state = result.state;
        emitUpdate('refunds_finished');
      }
      const { state: _s, ...pub } = result;
      return pub;
    }

    if (action === 'seed14') {
      const result = seed14OtherResidents({ state, generation: reqGen });
      if (result.state) {
        state = result.state;
        emitUpdate('seeded_14');
      }
      const { state: _s, ...pub } = result;
      return pub;
    }

    if (action === 'clearDiscoveryFault') {
      return clearDiscoveryFault();
    }

    if (action === 'simulateScanFeatured') {
      if (!state.batch) {
        return { ok: false, status: 409, code: 'NO_BATCH', message: 'No active batch.' };
      }
      const featured = state.reservations.find((r) => r.isFeatured);
      if (!featured?.credential) {
        return {
          ok: false,
          status: 409,
          code: 'NOT_READY_FOR_PICKUP',
          message: 'No pickup token has been issued for Aarav yet.',
        };
      }
      return redeem({
        generation: reqGen,
        batchId: state.batch.batchId,
        token: featured.credential.token,
      });
    }

    if (action === 'replayLastScan') {
      if (!state.batch || !state.lastRedeemedCredential) {
        return {
          ok: false,
          status: 409,
          code: 'NOTHING_TO_REPLAY',
          message: 'Complete one valid pickup redemption first before replaying.',
        };
      }
      return redeem({
        generation: reqGen,
        batchId: state.batch.batchId,
        token: state.lastRedeemedCredential.token,
      });
    }

    return { ok: false, status: 400, code: 'UNKNOWN_DEMO_ACTION', message: `Unknown presenter action "${action}".` };
  }

  function kitchenAction({ generation: reqGen, batchId, action }) {
    const result = performKitchenAction({ state, generation: reqGen, batchId, action });
    if (result.state) {
      state = result.state;
      emitUpdate('kitchen_action');
    }
    const { state: _s, ...pub } = result;
    return pub;
  }

  function pickupAction({ generation: reqGen, batchId, action }) {
    const result = performPickupAction({ state, generation: reqGen, batchId, action, usedCodes });
    if (result.state) {
      state = result.state;
      emitUpdate('pickup_action');
    }
    const { state: _s, ...pub } = result;
    return pub;
  }

  function redeem({ generation: reqGen, batchId, code, token }) {
    const result = redeemPickup({
      state,
      generation: reqGen,
      batchId,
      code,
      token,
      priorCredentialIndex,
    });
    if (result.state) {
      state = result.state;
      emitUpdate('pickup_redeemed');
    }
    const { state: _s, ...pub } = result;
    return pub;
  }

  function openDraft({ generation: reqGen, draftId }) {
    if (state.draft && draftId && state.draft.draftId !== draftId) {
      return { ok: false, status: 404, code: 'DRAFT_NOT_FOUND', message: 'Draft not found.' };
    }
    const result = openOfferFromDraft({ state, generation: reqGen });
    if (result.state) {
      state = result.state;
      emitUpdate('batch_opened');
    }
    const { state: _s, ...pub } = result;
    return pub;
  }

  return {
    subscribe: (listener) => {
      emitter.on('update', listener);
      return () => emitter.off('update', listener);
    },
    getRawState,
    getPublicSnapshot,
    getFeaturedStudentView,
    recordSeenSelection,
    getSeenSelection,
    loadScene,
    clearDiscoveryFault,
    setMessOnlyPreference,
    setMenu,
    setDraft,
    clearDraftsOnSourceSwitch,
    reserveFeatured,
    reserveForTestIdentity,
    runDemoAction,
    kitchenAction,
    pickupAction,
    redeem,
    openDraft,
  };
}