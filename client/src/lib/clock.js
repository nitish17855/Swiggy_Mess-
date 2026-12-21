// Formats ISO demo timestamps strictly in Asia/Kolkata — never real device clock.

const timeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatISTTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${timeFmt.format(d).toUpperCase()} IST`;
}

export function formatISTTimeShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return timeFmt.format(d).toUpperCase();
}

export function formatISTDate(iso) {
  if (!iso) return '21 Dec 2026';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '21 Dec 2026';
  return dateFmt.format(d);
}
