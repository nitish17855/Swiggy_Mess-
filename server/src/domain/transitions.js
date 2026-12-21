import crypto from 'node:crypto';
import {
  BATCH_RULES,
  BATCH_STATES,
  FEATURED_STUDENT,
  FULFILMENT_STATES,
  MESS_MENUS,
  MONEY,
  PAYMENT_STATES,
  PILOT_RECIPE,
  SCHEDULE,
  SHORT_SOURCE_LABELS,
  VENUE,
} from '../config/defaults.js';

function randomSixDigitCode(usedCodes) {
  // Cryptographically random 6-digit string preserving leading zeros (000000–999999).
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const n = crypto.randomInt(0, 1_000_000);
    const code = String(n).padStart(6, '0');
    if (!usedCodes.has(code)) {
      usedCodes.add(code);
      return code;
    }
  }
  throw new Error('Could not allocate unique 6-digit pickup code');
}

function randomOpaqueToken() {
  return crypto.randomBytes(18).toString('base64url');
}

function createEvent({ revision, type, role, message, timeIso, details = null }) {
  return {
    revision,
    type,
    role,
    message,
    timeIso,
    details,
  };
}

export function buildOfferSnapshot({
  offerId,
  messItems = MESS_MENUS.default,
  kitchenId = PILOT_RECIPE.defaultKitchenId,
  kitchenName = PILOT_RECIPE.defaultKitchenName,
  kitchenNote = PILOT_RECIPE.defaultKitchenNote,
  dishName = PILOT_RECIPE.name,
  sourceItemId = PILOT_RECIPE.defaultSourceItemId,
  sourceMode = 'mock',
  sourceAttribution = SHORT_SOURCE_LABELS.mock,
  retailPriceDisplay = '₹75',
  retailPriceVerified = true,
  isExamplePreseeded = true,
  sideKey = 'chana',
  pairingReason = null,
}) {
  return {
    offerId,
    campus: VENUE.campus,
    residence: VENUE.residence,
    residenceShort: VENUE.residenceShort,
    mealLabel: VENUE.mealLabel,
    diningWindow: VENUE.diningWindow,
    serviceDate: VENUE.serviceDate,
    messItems: [...messItems],
    dishName,
    recipeKey: sideKey==='chana' ? PILOT_RECIPE.recipeKey : sideKey,
    sideKey,
    pairingReason,
    portion: PILOT_RECIPE.portion,
    dietLabel: PILOT_RECIPE.dietLabel,
    spiceLabel: isExamplePreseeded || (sourceMode==='mock' && sideKey==='chana') ? PILOT_RECIPE.spiceLabel : 'Spice unverified',
    ingredients: isExamplePreseeded || (sourceMode==='mock' && sideKey==='chana') ? PILOT_RECIPE.ingredients : 'Recipe and ingredients need kitchen confirmation.',
    allergenNotice: PILOT_RECIPE.allergenNotice,
    kitchenId,
    kitchenName,
    kitchenNote: sourceMode === 'mock' ? kitchenNote : PILOT_RECIPE.remoteConceptKitchenLabel,
    sourceItemId,
    sourceMode,
    sourceAttribution,
    isExamplePreseeded,
    campusPricePaise: MONEY.campusPricePaise,
    kitchenPayoutPaise: MONEY.kitchenPayoutPaise,
    otherVariableCostPaise: MONEY.otherVariableCostPaise,
    sharedTripAndHandoffPaise: MONEY.sharedTripAndHandoffPaise,
    retailPriceDisplay,
    retailPriceVerified,
    retailNote: sourceMode==='mock' ? PILOT_RECIPE.mockRetailNote : 'Campus portion and price are simulated independently of the menu.',
    cutoffIso: SCHEDULE.cutoffIso,
    cutoffDisplay: SCHEDULE.cutoffDisplay,
    kitchenStartDisplay: SCHEDULE.kitchenStartDisplay,
    kitchenPackedDisplay: SCHEDULE.kitchenPackedDisplay,
    handoffDisplay: SCHEDULE.handoffDisplay,
    pickupPoint: VENUE.pickupPoint,
    pickupNote: VENUE.pickupNote,
    pickupWindowDisplay: SCHEDULE.pickupWindowDisplay,
    minimum: BATCH_RULES.minimum,
    capacity: BATCH_RULES.capacity,
  };
}

function makeOtherResidents(count, batchId, generation, startIndex = 1, baseTimeIso = SCHEDULE.initialIso) {
  const rows = [];
  for (let i = 0; i < count; i += 1) {
    const seq = startIndex + i;
    rows.push({
      id: `demo-r-${generation}-${String(seq).padStart(2, '0')}`,
      batchId,
      generation,
      demoStudentId: `demo-resident-${String(seq).padStart(2, '0')}`,
      studentLabel: `Resident ${seq}`,
      isFeatured: false,
      amountPaise: MONEY.campusPricePaise,
      paymentState: PAYMENT_STATES.SIMULATED_PAID,
      fulfilmentState: FULFILMENT_STATES.RESERVED,
      createdAt: baseTimeIso,
      refundInitiatedAt: null,
      refundedAt: null,
      collectedAt: null,
      credential: null,
    });
  }
  return rows;
}

export function countPaidReservations(reservations = []) {
  return reservations.filter((r) => r.paymentState === PAYMENT_STATES.SIMULATED_PAID).length;
}

export function countRefundPending(reservations = []) {
  return reservations.filter((r) => r.paymentState === PAYMENT_STATES.REFUND_PENDING).length;
}

export function countRefunded(reservations = []) {
  return reservations.filter((r) => r.paymentState === PAYMENT_STATES.REFUNDED).length;
}

export function countCollected(reservations = []) {
  return reservations.filter((r) => r.fulfilmentState === FULFILMENT_STATES.COLLECTED).length;
}

export function countEligibleForCollection(reservations = []) {
  return reservations.filter((r) => r.paymentState === PAYMENT_STATES.SIMULATED_PAID).length;
}

function issueCredentialsForReservations(reservations, generation, usedCodes, issuedAt) {
  return reservations.map((r) => {
    if (r.paymentState !== PAYMENT_STATES.SIMULATED_PAID) return r;
    if (r.credential) return r;
    return {
      ...r,
      credential: {
        code: randomSixDigitCode(usedCodes),
        token: randomOpaqueToken(),
        issuedForGeneration: generation,
        issuedAt,
        redeemed: false,
        redeemedAt: null,
      },
    };
  });
}

export function buildSceneState({
  sceneId,
  generation,
  usedCodes,
  priorCredentialIndex,
  previousState = null,
}) {
  // Archive any prior-generation issued credentials so old codes explicitly fail with PRIOR_SCENE_CODE.
  if (previousState && Array.isArray(previousState.reservations)) {
    for (const r of previousState.reservations) {
      if (r.credential?.code) {
        priorCredentialIndex.add(`code:${r.credential.code}`);
      }
      if (r.credential?.token) {
        priorCredentialIndex.add(`token:${r.credential.token}`);
      }
    }
  }

  // Special rule for discovery-unavailable: preserve an existing paid batch if present!
  if (
    sceneId === 'discovery-unavailable' &&
    previousState &&
    previousState.batch &&
    countPaidReservations(previousState.reservations) > 0
  ) {
    const rev = previousState.revision + 1;
    return {
      ...previousState,
      scene: 'discovery-unavailable',
      revision: rev,
      discoveryFault: true,
      events: [
        ...previousState.events,
        createEvent({
          revision: rev,
          type: 'DISCOVERY_FAULT_ENABLED',
          role: 'demo',
          message: 'Discovery unavailable scene enabled. Existing paid batch preserved unchanged.',
          timeIso: previousState.clockIso,
        }),
      ],
    };
  }

  const batchId = `demo-batch-${generation}`;
  const offerId = `demo-offer-${generation}`;
  const baseRevision = previousState ? previousState.revision + 1 : 1;

  const baseShell = {
    generation,
    revision: baseRevision,
    scene: sceneId,
    clockIso: SCHEDULE.initialIso,
    clockPaused: true,
    featuredStudent: { ...FEATURED_STUDENT },
    messItems: [...MESS_MENUS.default],
    messOnlyPreference: false,
    failNextPayment: false,
    discoveryFault: false,
    offer: null,
    draft: null,
    batch: null,
    reservations: [],
    tickets: [],
    trips: [],
    events: [],
    idempotency: new Map(),
    lastRedeemedCredential: null,
    seededOthersUsed: false,
  };

  if (sceneId === 'no-suitable-side') {
    const messItems = [...MESS_MENUS.noSuitableSide];
    return {
      ...baseShell,
      messItems,
      events: [
        createEvent({
          revision: baseRevision,
          type: 'SCENE_LOADED',
          role: 'system',
          message: 'The plate already includes chana, rajma and paneer. No batch opened.',
          timeIso: SCHEDULE.initialIso,
        }),
      ],
    };
  }

  if (sceneId === 'plan-dinner') {
    return {
      ...baseShell,
      events: [
        createEvent({
          revision: baseRevision,
          type: 'SCENE_LOADED',
          role: 'system',
          message: 'Plan dinner scene loaded. Blank draft with zero payments.',
          timeIso: SCHEDULE.initialIso,
        }),
      ],
    };
  }

  const offer = buildOfferSnapshot({ offerId });

  if (sceneId === 'ready-to-collect') {
    const others = makeOtherResidents(BATCH_RULES.defaultOthers, batchId, generation, 1, SCHEDULE.initialIso);
    const aarav = {
      id: `demo-r-${generation}-15`,
      batchId,
      generation,
      demoStudentId: FEATURED_STUDENT.id,
      studentLabel: FEATURED_STUDENT.label,
      isFeatured: true,
      amountPaise: MONEY.campusPricePaise,
      paymentState: PAYMENT_STATES.SIMULATED_PAID,
      fulfilmentState: FULFILMENT_STATES.RESERVED,
      createdAt: SCHEDULE.initialIso,
      refundInitiatedAt: null,
      refundedAt: null,
      collectedAt: null,
      credential: null,
    };
    const allRes = issueCredentialsForReservations(
      [...others, aarav],
      generation,
      usedCodes,
      SCHEDULE.handoffIso
    );
    const qty = allRes.length;
    const ticket = {
      ticketId: `demo-ticket-${generation}`,
      batchId,
      generation,
      dishName: offer.dishName,
      portion: offer.portion,
      quantity: qty,
      sealedPacksRequired: qty,
      readyByDisplay: offer.kitchenPackedDisplay,
      destination: `${offer.residenceShort} · ${offer.pickupPoint}`,
      payoutPerPortionPaise: offer.kitchenPayoutPaise,
      payoutTotalPaise: qty * offer.kitchenPayoutPaise,
      issuedAt: SCHEDULE.cutoffIso,
      startedAt: SCHEDULE.kitchenStartIso,
      packedAt: SCHEDULE.kitchenPackedIso,
    };
    const trip = {
      tripId: `demo-trip-${generation}`,
      batchId,
      generation,
      fromKitchen: offer.kitchenName,
      toCounter: `${offer.residenceShort} · ${offer.pickupPoint}`,
      packs: qty,
      collectedFromKitchenAt: SCHEDULE.kitchenPackedIso,
      handedOffAt: SCHEDULE.handoffIso,
    };

    return {
      ...baseShell,
      clockIso: SCHEDULE.handoffIso,
      offer,
      batch: {
        batchId,
        generation,
        state: BATCH_STATES.AT_COUNTER,
        minimum: BATCH_RULES.minimum,
        capacity: BATCH_RULES.capacity,
        lockedQuantity: qty,
        handoffCount: qty,
        openedAt: SCHEDULE.initialIso,
        cutoffAt: SCHEDULE.cutoffIso,
        confirmedAt: SCHEDULE.cutoffIso,
        cancelledAt: null,
        preparingAt: SCHEDULE.kitchenStartIso,
        packedAt: SCHEDULE.kitchenPackedIso,
        inTransitAt: SCHEDULE.kitchenPackedIso,
        atCounterAt: SCHEDULE.handoffIso,
        completedAt: null,
      },
      reservations: allRes,
      tickets: [ticket],
      trips: [trip],
      seededOthersUsed: true,
      events: [
        createEvent({
          revision: baseRevision,
          type: 'SCENE_LOADED',
          role: 'system',
          message: 'Ready to collect: 15 paid incl. Aarav, 1 batch ticket handed off at Counter A, 0 redeemed.',
          timeIso: SCHEDULE.handoffIso,
        }),
      ],
    };
  }

  let othersCount = BATCH_RULES.defaultOthers;
  let fault = false;
  if (sceneId === 'missed-min') othersCount = BATCH_RULES.missedMinOthers;
  if (sceneId === 'final-portion') othersCount = BATCH_RULES.finalPortionOthers;
  if (sceneId === 'sold-out') othersCount = BATCH_RULES.soldOutOthers;
  if (sceneId === 'discovery-unavailable') {
    othersCount = BATCH_RULES.defaultOthers;
    fault = true;
  }

  const reservations = makeOtherResidents(othersCount, batchId, generation, 1, SCHEDULE.initialIso);

  return {
    ...baseShell,
    discoveryFault: fault,
    offer,
    batch: {
      batchId,
      generation,
      state: BATCH_STATES.OPEN,
      minimum: BATCH_RULES.minimum,
      capacity: BATCH_RULES.capacity,
      lockedQuantity: null,
      handoffCount: 0,
      openedAt: SCHEDULE.initialIso,
      cutoffAt: SCHEDULE.cutoffIso,
      confirmedAt: null,
      cancelledAt: null,
      preparingAt: null,
      packedAt: null,
      inTransitAt: null,
      atCounterAt: null,
      completedAt: null,
    },
    reservations,
    seededOthersUsed: true,
    events: [
      createEvent({
        revision: baseRevision,
        type: 'SCENE_LOADED',
        role: 'system',
        message: fault
          ? 'Discovery unavailable: operator lookup fails deterministically; 14-paid batch preserved.'
          : `Scene loaded with ${othersCount} simulated resident payments. Batch OPEN until ${SCHEDULE.cutoffDisplay}.`,
        timeIso: SCHEDULE.initialIso,
      }),
    ],
  };
}

export function createReservation({
  state,
  generation,
  batchId,
  studentId,
  studentLabel,
  isFeatured = false,
  idempotencyKey,
  payloadHash,
}) {
  if (generation !== state.generation) {
    return {
      ok: false,
      status: 409,
      code: 'STALE_GENERATION',
      message: 'This demo view is out of date after a scene reset. Please refresh your view.',
    };
  }
  if (!state.batch || state.batch.batchId !== batchId) {
    return {
      ok: false,
      status: 404,
      code: 'BATCH_NOT_FOUND',
      message: 'No active batch matches this request.',
    };
  }

  // Check idempotency key before mutating state
  if (idempotencyKey && state.idempotency.has(idempotencyKey)) {
    const saved = state.idempotency.get(idempotencyKey);
    if (saved.payloadHash !== payloadHash) {
      return {
        ok: false,
        status: 409,
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'This idempotency key was already used with a different request.',
      };
    }
    return saved.result;
  }

  if (new Date(state.clockIso).getTime() >= new Date(state.batch.cutoffAt).getTime()) {
    return {
      ok: false,
      status: 409,
      code: 'WINDOW_CLOSED',
      message: `The ${SCHEDULE.cutoffDisplay} order cutoff has passed.`,
    };
  }

  if (state.batch.state !== BATCH_STATES.OPEN) {
    return {
      ok: false,
      status: 409,
      code: 'BATCH_NOT_OPEN',
      message: 'This batch is no longer accepting new reservations.',
    };
  }

  const existingActive = state.reservations.find(
    (r) => r.demoStudentId === studentId && r.paymentState === PAYMENT_STATES.SIMULATED_PAID
  );
  if (existingActive) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_RESERVED',
      message: 'You already have an active reservation in this batch.',
    };
  }

  const currentPaid = countPaidReservations(state.reservations);
  if (currentPaid >= state.batch.capacity) {
    return {
      ok: false,
      status: 409,
      code: 'BATCH_FULL',
      message: `All ${state.batch.capacity} portions are reserved.`,
    };
  }

  // Deterministic one-shot simulated payment failure when presenter arms failNextPayment
  if (state.failNextPayment) {
    const rev = state.revision + 1;
    const failureResult = {
      ok: false,
      status: 402,
      code: 'SIMULATED_PAYMENT_FAILED',
      message: 'Simulated payment failed (presenter flag). No money moved and the batch count did not change. Retry to complete.',
    };
    const nextIdempotency = new Map(state.idempotency);
    if (idempotencyKey) {
      nextIdempotency.set(idempotencyKey, { payloadHash, result: failureResult });
    }
    return {
      ...failureResult,
      mutateState: {
        ...state,
        failNextPayment: false,
        revision: rev,
        idempotency: nextIdempotency,
        events: [
          ...state.events,
          createEvent({
            revision: rev,
            type: 'PAYMENT_FAILED',
            role: 'student',
            message: 'Simulated payment attempt failed. Count unchanged.',
            timeIso: state.clockIso,
          }),
        ],
      },
    };
  }

  const rev = state.revision + 1;
  const seq = state.reservations.length + 1;
  const reservationId = `demo-r-${generation}-${String(seq).padStart(2, '0')}`;
  const reservation = {
    id: reservationId,
    batchId,
    generation,
    demoStudentId: studentId,
    studentLabel,
    isFeatured,
    amountPaise: state.offer.campusPricePaise,
    crossedMinimum: currentPaid + 1 === state.batch.minimum,
    paymentState: PAYMENT_STATES.SIMULATED_PAID,
    fulfilmentState: FULFILMENT_STATES.RESERVED,
    createdAt: state.clockIso,
    refundInitiatedAt: null,
    refundedAt: null,
    collectedAt: null,
    credential: null,
  };

  const nextReservations = [...state.reservations, reservation];
  const paidCount = countPaidReservations(nextReservations);

  const responseData = {
    reservationId,
    amountPaise: reservation.amountPaise,
    paymentState: reservation.paymentState,
    paidCount,
    minimum: state.batch.minimum,
    capacity: state.batch.capacity,
    batchState: state.batch.state,
  };

  const successResult = {
    ok: true,
    status: 201,
    data: responseData,
    revision: rev,
  };

  const nextIdempotency = new Map(state.idempotency);
  if (idempotencyKey) {
    nextIdempotency.set(idempotencyKey, { payloadHash, result: successResult });
  }

  return {
    ...successResult,
    state: {
      ...state,
      revision: rev,
      messOnlyPreference: isFeatured ? false : state.messOnlyPreference,
      reservations: nextReservations,
      idempotency: nextIdempotency,
      events: [
        ...state.events,
        createEvent({
          revision: rev,
          type: 'RESERVATION_PAID',
          role: 'student',
          message: `1 simulated payment confirmed (${paidCount}/${state.batch.minimum} minimum, cap ${state.batch.capacity}).`,
          timeIso: state.clockIso,
        }),
      ],
    },
  };
}

export function closeWindow({ state, generation }) {
  if (generation !== state.generation) {
    return {
      ok: false,
      status: 409,
      code: 'STALE_GENERATION',
      message: 'This demo view is out of date after a scene reset.',
    };
  }
  if (!state.batch) {
    return {
      ok: false,
      status: 409,
      code: 'NO_BATCH',
      message: 'No batch is open to close.',
    };
  }
  if (state.batch.state !== BATCH_STATES.OPEN) {
    return {
      ok: false,
      status: 409,
      code: 'WINDOW_ALREADY_CLOSED',
      message: `Batch cutoff was already processed (${state.batch.state}).`,
    };
  }

  const paidCount = countPaidReservations(state.reservations);
  const rev = state.revision + 1;
  const cutoffIso = SCHEDULE.cutoffIso;

  if (paidCount >= state.batch.minimum) {
    const ticket = {
      ticketId: `demo-ticket-${generation}`,
      batchId: state.batch.batchId,
      generation,
      dishName: state.offer.dishName,
      portion: state.offer.portion,
      quantity: paidCount,
      sealedPacksRequired: paidCount,
      readyByDisplay: state.offer.kitchenPackedDisplay,
      destination: `${state.offer.residenceShort} · ${state.offer.pickupPoint}`,
      payoutPerPortionPaise: state.offer.kitchenPayoutPaise,
      payoutTotalPaise: paidCount * state.offer.kitchenPayoutPaise,
      issuedAt: cutoffIso,
      startedAt: null,
      packedAt: null,
    };

    return {
      ok: true,
      status: 200,
      revision: rev,
      data: {
        batchState: BATCH_STATES.CONFIRMED,
        lockedQuantity: paidCount,
        ticketIssued: true,
        ticketId: ticket.ticketId,
      },
      state: {
        ...state,
        clockIso: cutoffIso,
        revision: rev,
        batch: {
          ...state.batch,
          state: BATCH_STATES.CONFIRMED,
          lockedQuantity: paidCount,
          confirmedAt: cutoffIso,
        },
        tickets: [ticket],
        events: [
          ...state.events,
          createEvent({
            revision: rev,
            type: 'BATCH_CONFIRMED',
            role: 'system',
            message: `Cutoff reached: ${paidCount} paid (min ${state.batch.minimum}). 1 kitchen ticket issued.`,
            timeIso: cutoffIso,
          }),
        ],
      },
    };
  }

  // Missed minimum: cancel batch, zero tickets, zero trips, initiate simulated refunds.
  const refundedReservations = state.reservations.map((r) =>
    r.paymentState === PAYMENT_STATES.SIMULATED_PAID
      ? {
          ...r,
          paymentState: PAYMENT_STATES.REFUND_PENDING,
          fulfilmentState: FULFILMENT_STATES.CANCELLED,
          refundInitiatedAt: cutoffIso,
        }
      : r
  );

  return {
    ok: true,
    status: 200,
    revision: rev,
    data: {
      batchState: BATCH_STATES.CANCELLED,
      lockedQuantity: paidCount,
      ticketIssued: false,
      refundPendingCount: paidCount,
    },
    state: {
      ...state,
      clockIso: cutoffIso,
      revision: rev,
      batch: {
        ...state.batch,
        state: BATCH_STATES.CANCELLED,
        lockedQuantity: paidCount,
        cancelledAt: cutoffIso,
      },
      reservations: refundedReservations,
      tickets: [],
      trips: [],
      events: [
        ...state.events,
        createEvent({
          revision: rev,
          type: 'BATCH_CANCELLED',
          role: 'system',
          message: `Cutoff reached: ${paidCount} of ${state.batch.minimum} joined. Cancelled with 0 tickets. Simulated refunds initiated.`,
          timeIso: cutoffIso,
        }),
      ],
    },
  };
}

export function finishRefunds({ state, generation }) {
  if (generation !== state.generation) {
    return {
      ok: false,
      status: 409,
      code: 'STALE_GENERATION',
      message: 'This demo view is out of date after a scene reset.',
    };
  }
  if (!state.batch || state.batch.state !== BATCH_STATES.CANCELLED) {
    return {
      ok: false,
      status: 409,
      code: 'NO_REFUNDS_DUE',
      message: 'Simulated refunds can only be completed for a cancelled batch.',
    };
  }

  const pending = countRefundPending(state.reservations);
  if (pending === 0) {
    return {
      ok: true,
      status: 200,
      revision: state.revision,
      data: {
        newlyRefunded: 0,
        alreadyRefunded: true,
        refundedCount: countRefunded(state.reservations),
        refundedTotalPaise:
          countRefunded(state.reservations) * (state.offer?.campusPricePaise ?? MONEY.campusPricePaise),
      },
      state,
    };
  }

  const rev = state.revision + 1;
  const nextReservations = state.reservations.map((r) =>
    r.paymentState === PAYMENT_STATES.REFUND_PENDING
      ? { ...r, paymentState: PAYMENT_STATES.REFUNDED, refundedAt: SCHEDULE.cutoffIso }
      : r
  );
  const refundedCount = countRefunded(nextReservations);
  const refundedTotalPaise = refundedCount * (state.offer?.campusPricePaise ?? MONEY.campusPricePaise);

  return {
    ok: true,
    status: 200,
    revision: rev,
    data: {
      newlyRefunded: pending,
      alreadyRefunded: false,
      refundedCount,
      refundedTotalPaise,
    },
    state: {
      ...state,
      revision: rev,
      reservations: nextReservations,
      events: [
        ...state.events,
        createEvent({
          revision: rev,
          type: 'REFUNDS_COMPLETED',
          role: 'demo',
          message: `Simulated refunds completed for ${pending} resident payments.`,
          timeIso: state.clockIso,
        }),
      ],
    },
  };
}

export function performKitchenAction({ state, generation, batchId, action }) {
  if (generation !== state.generation) {
    return { ok: false, status: 409, code: 'STALE_GENERATION', message: 'Stale demo generation.' };
  }
  if (!state.batch || state.batch.batchId !== batchId) {
    return { ok: false, status: 404, code: 'BATCH_NOT_FOUND', message: 'Batch not found.' };
  }
  if (state.tickets.length !== 1) {
    return {
      ok: false,
      status: 409,
      code: 'NO_TICKET',
      message: 'Wait for cutoff confirmation before preparing food.',
    };
  }

  const rev = state.revision + 1;
  const ticket = state.tickets[0];

  if (action === 'start') {
    if (state.batch.state !== BATCH_STATES.CONFIRMED) {
      return {
        ok: false,
        status: 409,
        code: 'INVALID_TRANSITION',
        message: `Cannot start preparation from ${state.batch.state}.`,
      };
    }
    return {
      ok: true,
      status: 200,
      revision: rev,
      data: { batchState: BATCH_STATES.PREPARING, quantity: state.batch.lockedQuantity },
      state: {
        ...state,
        clockIso: SCHEDULE.kitchenStartIso,
        revision: rev,
        batch: { ...state.batch, state: BATCH_STATES.PREPARING, preparingAt: SCHEDULE.kitchenStartIso },
        tickets: [{ ...ticket, startedAt: SCHEDULE.kitchenStartIso }],
        events: [
          ...state.events,
          createEvent({
            revision: rev,
            type: 'KITCHEN_STARTED',
            role: 'kitchen',
            message: `Kitchen started preparation for ${state.batch.lockedQuantity} sealed portions.`,
            timeIso: SCHEDULE.kitchenStartIso,
          }),
        ],
      },
    };
  }

  if (action === 'pack') {
    if (state.batch.state !== BATCH_STATES.PREPARING) {
      return {
        ok: false,
        status: 409,
        code: 'INVALID_TRANSITION',
        message: `Cannot mark packed from ${state.batch.state}. Start preparation first.`,
      };
    }
    return {
      ok: true,
      status: 200,
      revision: rev,
      data: { batchState: BATCH_STATES.PACKED, quantity: state.batch.lockedQuantity },
      state: {
        ...state,
        clockIso: SCHEDULE.kitchenPackedIso,
        revision: rev,
        batch: { ...state.batch, state: BATCH_STATES.PACKED, packedAt: SCHEDULE.kitchenPackedIso },
        tickets: [{ ...ticket, packedAt: SCHEDULE.kitchenPackedIso }],
        events: [
          ...state.events,
          createEvent({
            revision: rev,
            type: 'BATCH_PACKED',
            role: 'kitchen',
            message: `Kitchen marked all ${state.batch.lockedQuantity} portions sealed and packed.`,
            timeIso: SCHEDULE.kitchenPackedIso,
          }),
        ],
      },
    };
  }

  return { ok: false, status: 400, code: 'INVALID_ACTION', message: 'Unknown kitchen action.' };
}

export function performPickupAction({ state, generation, batchId, action, usedCodes }) {
  if (generation !== state.generation) {
    return { ok: false, status: 409, code: 'STALE_GENERATION', message: 'Stale demo generation.' };
  }
  if (!state.batch || state.batch.batchId !== batchId) {
    return { ok: false, status: 404, code: 'BATCH_NOT_FOUND', message: 'Batch not found.' };
  }

  const rev = state.revision + 1;

  if (action === 'collectBatch') {
    if (state.batch.state !== BATCH_STATES.PACKED) {
      return {
        ok: false,
        status: 409,
        code: 'INVALID_TRANSITION',
        message: `Cannot collect batch from ${state.batch.state}. Pack the batch first.`,
      };
    }
    const trip = {
      tripId: `demo-trip-${generation}`,
      batchId,
      generation,
      fromKitchen: state.offer.kitchenName,
      toCounter: `${state.offer.residenceShort} · ${state.offer.pickupPoint}`,
      packs: state.batch.lockedQuantity,
      collectedFromKitchenAt: SCHEDULE.kitchenPackedIso,
      handedOffAt: null,
    };
    return {
      ok: true,
      status: 200,
      revision: rev,
      data: { batchState: BATCH_STATES.IN_TRANSIT, tripId: trip.tripId },
      state: {
        ...state,
        clockIso: SCHEDULE.kitchenPackedIso,
        revision: rev,
        batch: { ...state.batch, state: BATCH_STATES.IN_TRANSIT, inTransitAt: SCHEDULE.kitchenPackedIso },
        trips: [trip],
        events: [
          ...state.events,
          createEvent({
            revision: rev,
            type: 'BATCH_COLLECTED_BY_RIDER',
            role: 'pickup',
            message: `1 shared trip picked up ${state.batch.lockedQuantity} sealed packs from ${state.offer.kitchenName}.`,
            timeIso: SCHEDULE.kitchenPackedIso,
          }),
        ],
      },
    };
  }

  if (action === 'confirmHandoff') {
    if (state.batch.state !== BATCH_STATES.IN_TRANSIT) {
      return {
        ok: false,
        status: 409,
        code: 'INVALID_TRANSITION',
        message: `Cannot confirm handoff from ${state.batch.state}. Collect batch from kitchen first.`,
      };
    }
    const withCredentials = issueCredentialsForReservations(
      state.reservations,
      generation,
      usedCodes,
      SCHEDULE.handoffIso
    );
    const updatedTrips = state.trips.map((t) => ({ ...t, handedOffAt: SCHEDULE.handoffIso }));
    return {
      ok: true,
      status: 200,
      revision: rev,
      data: {
        batchState: BATCH_STATES.AT_COUNTER,
        handoffCount: state.batch.lockedQuantity,
        collectedCount: 0,
      },
      state: {
        ...state,
        clockIso: SCHEDULE.handoffIso,
        revision: rev,
        batch: {
          ...state.batch,
          state: BATCH_STATES.AT_COUNTER,
          handoffCount: state.batch.lockedQuantity,
          atCounterAt: SCHEDULE.handoffIso,
        },
        reservations: withCredentials,
        trips: updatedTrips,
        events: [
          ...state.events,
          createEvent({
            revision: rev,
            type: 'HANDOFF_CONFIRMED',
            role: 'pickup',
            message: `Counter A confirmed handoff of ${state.batch.lockedQuantity} packs. Individual pickup codes issued.`,
            timeIso: SCHEDULE.handoffIso,
          }),
        ],
      },
    };
  }

  return { ok: false, status: 400, code: 'INVALID_ACTION', message: 'Unknown pickup action.' };
}

export function redeemPickup({ state, generation, batchId, code, token, priorCredentialIndex }) {
  if (generation !== state.generation) {
    return {
      ok: false,
      status: 409,
      code: 'STALE_GENERATION',
      message: 'This code or view belongs to an earlier demo scene.',
    };
  }
  if (!state.batch || state.batch.batchId !== batchId) {
    return { ok: false, status: 404, code: 'BATCH_NOT_FOUND', message: 'Batch not found.' };
  }
  if (
    state.batch.state !== BATCH_STATES.AT_COUNTER &&
    state.batch.state !== BATCH_STATES.COMPLETED
  ) {
    return {
      ok: false,
      status: 409,
      code: 'NOT_READY_FOR_PICKUP',
      message: 'Pickup verification unlocks only after Counter A confirms batch handoff.',
    };
  }

  const usingCode = typeof code === 'string' && code.length > 0;
  const usingToken = typeof token === 'string' && token.length > 0;
  if (usingCode === usingToken) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CREDENTIAL_INPUT',
      message: 'Provide exactly one pickup code or opaque scan token.',
    };
  }

  if (usingCode && !/^\d{6}$/.test(code)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CODE_FORMAT',
      message: 'Enter a 6-digit pickup code (leading zeros allowed).',
    };
  }

  const targetIdx = state.reservations.findIndex((r) => {
    if (!r.credential || r.credential.issuedForGeneration !== state.generation) return false;
    return usingCode ? r.credential.code === code : r.credential.token === token;
  });

  if (targetIdx === -1) {
    const priorKey = usingCode ? `code:${code}` : `token:${token}`;
    if (priorCredentialIndex && priorCredentialIndex.has(priorKey)) {
      return {
        ok: false,
        status: 409,
        code: 'PRIOR_SCENE_CODE',
        message: 'This pickup credential belongs to a previous demo scene and is no longer valid.',
      };
    }
    return {
      ok: false,
      status: 404,
      code: 'INVALID_CODE',
      message: 'Pickup code not recognized for this batch.',
    };
  }

  const target = state.reservations[targetIdx];
  if (target.fulfilmentState === FULFILMENT_STATES.COLLECTED || target.credential.redeemed) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_COLLECTED',
      message: 'Already collected. No second portion can be handed out.',
    };
  }

  const rev = state.revision + 1;
  const redeemedAt = state.clockIso;
  const nextReservations = state.reservations.map((r, idx) =>
    idx === targetIdx
      ? {
          ...r,
          fulfilmentState: FULFILMENT_STATES.COLLECTED,
          collectedAt: redeemedAt,
          credential: {
            ...r.credential,
            redeemed: true,
            redeemedAt,
          },
        }
      : r
  );

  const collectedCount = countCollected(nextReservations);
  const totalEligible = countEligibleForCollection(nextReservations);
  const remainingCount = totalEligible - collectedCount;
  const batchCompleted = remainingCount === 0;

  const nextBatch = batchCompleted
    ? { ...state.batch, state: BATCH_STATES.COMPLETED, completedAt: redeemedAt }
    : state.batch;

  return {
    ok: true,
    status: 200,
    revision: rev,
    data: {
      reservationId: target.id,
      studentLabel: target.studentLabel,
      fulfilmentState: FULFILMENT_STATES.COLLECTED,
      collectedCount,
      remainingCount,
      deliveredCount: state.batch.handoffCount,
      batchState: nextBatch.state,
    },
    state: {
      ...state,
      revision: rev,
      batch: nextBatch,
      reservations: nextReservations,
      // Kept strictly server-side so presenter "Replay last scan" tests the same token path.
      lastRedeemedCredential: { token: target.credential.token, generation: state.generation },
      events: [
        ...state.events,
        createEvent({
          revision: rev,
          type: batchCompleted ? 'BATCH_COMPLETED' : 'PORTION_COLLECTED',
          role: 'pickup',
          message: batchCompleted
            ? `Final portion redeemed (${collectedCount}/${totalEligible}). Batch completed.`
            : `${collectedCount} handed out · ${remainingCount} remaining.`,
          timeIso: redeemedAt,
        }),
      ],
    },
  };
}

export function openOfferFromDraft({ state, generation }) {
  if (generation !== state.generation) {
    return { ok: false, status: 409, code: 'STALE_GENERATION', message: 'Stale demo generation.' };
  }
  if (!state.draft) {
    return { ok: false, status: 400, code: 'NO_DRAFT', message: 'Select an eligible dish first to create a draft.' };
  }
  if (state.batch && countPaidReservations(state.reservations) > 0) {
    return {
      ok: false,
      status: 409,
      code: 'ACTIVE_BATCH_IMMUTABLE',
      message: 'Active batch already has commitments. Load the Plan dinner scene to open a new simulated batch.',
    };
  }
  if (state.batch) {
    return {
      ok: false,
      status: 409,
      code: 'BATCH_ALREADY_OPEN',
      message: 'A simulated batch is already open in this scene.',
    };
  }

  const rev = state.revision + 1;
  const batchId = `demo-batch-${generation}`;
  const offerId = `demo-offer-${generation}`;
  const offer = buildOfferSnapshot({
    offerId,
    messItems: state.messItems,
    kitchenId: state.draft.restaurantId,
    sideKey: state.draft.sideKey,
    pairingReason: state.draft.pairingReason,
    kitchenName: state.draft.restaurantName,
    dishName: state.draft.dishName,
    sourceItemId: state.draft.itemId,
    sourceMode: state.draft.sourceMode,
    sourceAttribution: state.draft.sourceAttribution,
    retailPriceDisplay: state.draft.retailPriceDisplay,
    retailPriceVerified: state.draft.retailPriceVerified,
    isExamplePreseeded: false,
  });

  return {
    ok: true,
    status: 201,
    revision: rev,
    data: { batchId, offerId, batchState: BATCH_STATES.OPEN, paidCount: 0 },
    state: {
      ...state,
      revision: rev,
      offer,
      draft: null,
      batch: {
        batchId,
        generation,
        state: BATCH_STATES.OPEN,
        minimum: BATCH_RULES.minimum,
        capacity: BATCH_RULES.capacity,
        lockedQuantity: null,
        handoffCount: 0,
        openedAt: SCHEDULE.initialIso,
        cutoffAt: SCHEDULE.cutoffIso,
        confirmedAt: null,
        cancelledAt: null,
        preparingAt: null,
        packedAt: null,
        inTransitAt: null,
        atCounterAt: null,
        completedAt: null,
      },
      reservations: [],
      seededOthersUsed: false,
      events: [
        ...state.events,
        createEvent({
          revision: rev,
          type: 'BATCH_OPENED_FROM_DRAFT',
          role: 'operator',
          message: `Opened simulated batch from operator draft (${offer.dishName}, 0 paid so far).`,
          timeIso: state.clockIso,
        }),
      ],
    },
  };
}

export function seed14OtherResidents({ state, generation }) {
  if (generation !== state.generation) {
    return { ok: false, status: 409, code: 'STALE_GENERATION', message: 'Stale demo generation.' };
  }
  if (!state.batch || state.batch.state !== BATCH_STATES.OPEN) {
    return {
      ok: false,
      status: 409,
      code: 'BATCH_NOT_OPEN',
      message: 'Open a simulated batch before simulating 14 other residents.',
    };
  }
  if (state.seededOthersUsed || countPaidReservations(state.reservations) > 0) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_SEEDED',
      message: 'Simulate 14 others can only be run once on an empty open batch.',
    };
  }

  let next = state;
  for (let i = 1; i <= BATCH_RULES.defaultOthers; i += 1) {
    const res = createReservation({
      state: next,
      generation,
      batchId: next.batch.batchId,
      studentId: `demo-resident-${String(i).padStart(2, '0')}`,
      studentLabel: `Resident ${i}`,
      isFeatured: false,
      idempotencyKey: `seed-${generation}-${i}`,
      payloadHash: `seed-${generation}-${i}`,
    });
    if (!res.ok) return res;
    next = res.state;
  }

  const rev = next.revision + 1;
  return {
    ok: true,
    status: 200,
    revision: rev,
    data: { paidCount: countPaidReservations(next.reservations) },
    state: {
      ...next,
      revision: rev,
      seededOthersUsed: true,
      events: [
        ...next.events,
        createEvent({
          revision: rev,
          type: 'PRESEEDED_OTHERS',
          role: 'demo',
          message: `Simulated ${BATCH_RULES.defaultOthers} other residents joining through domain rules.`,
          timeIso: next.clockIso,
        }),
      ],
    },
  };
}
