// Client-side integer-paise INR formatting matching server domain rules.

const wholeFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const paiseFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

export function formatINR(paise) {
  if (!Number.isFinite(paise)) return '—';
  const rounded = Math.round(paise);
  const abs = Math.abs(rounded);
  const rupees = abs / 100;
  const text = abs % 100 === 0 ? wholeFmt.format(rupees) : paiseFmt.format(rupees);
  return rounded < 0 ? `−${text}` : text;
}
