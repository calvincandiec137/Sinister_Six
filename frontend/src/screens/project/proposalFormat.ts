export function formatINR(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const [whole, fraction = '00'] = String(value).split('.');
  const sign = whole.startsWith('-') ? '-' : '';
  const digits = whole.replace('-', '');
  const last = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `₹${sign}${rest ? `${rest},` : ''}${last}.${fraction.padEnd(2, '0').slice(0, 2)}`;
}

export function formatHours(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  return `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 1 })} h`;
}
