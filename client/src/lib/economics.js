// Client-side economics mirroring server/src/domain/money.js (pure integer paise arithmetic).

export function computeEconomics({
  quantity,
  customerPricePaise,
  kitchenPayoutPaise,
  otherVariableCostPaise,
  sharedTripAndHandoffPaise,
  minimum,
  capacity,
}) {
  const q = Math.max(0, Math.round(Number(quantity) || 0));
  const price = Math.round(Number(customerPricePaise) || 0);
  const payout = Math.round(Number(kitchenPayoutPaise) || 0);
  const otherVar = Math.round(Number(otherVariableCostPaise) || 0);
  const shared = Math.round(Number(sharedTripAndHandoffPaise) || 0);
  const min = Math.max(1, Math.round(Number(minimum) || 15));
  const cap = Math.max(min, Math.round(Number(capacity) || 20));

  const perPortionPaise = price - payout - otherVar;
  const customerPaymentsPaise = q * price;
  const kitchenPayoutTotalPaise = q * payout;
  const otherVariableTotalPaise = q * otherVar;
  const batchContributionPaise = q * perPortionPaise - shared;

  let breakEvenPortions = null;
  let cannotBreakEven = false;
  if (perPortionPaise > 0) {
    breakEvenPortions = Math.ceil(shared / perPortionPaise);
  } else if (shared > 0 || perPortionPaise < 0) {
    cannotBreakEven = true;
  } else {
    breakEvenPortions = 0;
  }

  const breakEvenAboveCapacity = breakEvenPortions !== null && breakEvenPortions > cap;
  const maxPayoutAtMinimumPaise = Math.floor(price - otherVar - shared / min);

  return {
    quantity: q,
    minimum: min,
    capacity: cap,
    customerPricePaise: price,
    kitchenPayoutPaise: payout,
    otherVariableCostPaise: otherVar,
    sharedTripAndHandoffPaise: shared,
    perPortionPaise,
    customerPaymentsPaise,
    kitchenPayoutTotalPaise,
    otherVariableTotalPaise,
    batchContributionPaise,
    breakEvenPortions,
    cannotBreakEven,
    breakEvenAboveCapacity,
    maxPayoutAtMinimumPaise,
    meetsOperatingMinimum: q >= min,
  };
}
