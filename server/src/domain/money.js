// Pure integer-paise money formatting and batch economics helpers.
// All amounts internally are integer paise to avoid floating-point rounding drift.

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const inrPaiseFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

/**
 * Formats integer paise in en-IN INR style:
 * whole rupees omit decimals (₹59, ₹1,200); non-zero paise retain two decimals (₹59.50).
 * Negative amounts use a proper typographic minus sign (−₹45).
 */
export function formatINR(paise) {
  if (!Number.isFinite(paise)) return '—';
  const rounded = Math.round(paise);
  const abs = Math.abs(rounded);
  const isWhole = abs % 100 === 0;
  const rupees = abs / 100;
  const formatted = isWhole ? inrWholeFormatter.format(rupees) : inrPaiseFormatter.format(rupees);
  return rounded < 0 ? `−${formatted}` : formatted;
}

/**
 * Normalizes a remote numeric price only when the unit contract is explicitly known.
 * Never infers unit by magnitude. Never returns a value when unit is "unknown".
 */
export function normalizeRetailPrice({ rawPrice, priceUnit }) {
  if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice) || rawPrice < 0) {
    return { verified: false, paise: null, unit: priceUnit || 'unknown', label: 'Retail price unverified' };
  }
  if (priceUnit === 'rupees') {
    const paise = Math.round(rawPrice * 100);
    return { verified: true, paise, unit: 'rupees', label: formatINR(paise) };
  }
  if (priceUnit === 'paise') {
    const paise = Math.round(rawPrice);
    return { verified: true, paise, unit: 'paise', label: formatINR(paise) };
  }
  return {
    verified: false,
    paise: null,
    unit: 'unknown',
    label: 'Retail price unverified',
  };
}

/**
 * Computes illustrative single-batch economics in integer paise.
 * Never mutates live offers or booked prices.
 */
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
  const sharedPerMinPortionExact = shared / min;
  const maxPayoutAtMinimumPaise = Math.floor(price - otherVar - sharedPerMinPortionExact);
  const meetsOperatingMinimum = q >= min;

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
    meetsOperatingMinimum,
    policyNote: meetsOperatingMinimum
      ? `Meets operating minimum (${min}).`
      : `Below operating minimum (${min}): batch cancels and refunds even if what-if contribution is positive.`,
  };
}
