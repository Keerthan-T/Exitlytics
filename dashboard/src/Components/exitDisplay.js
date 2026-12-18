// Shared display rules. Keep unrounded values for every calculation.
const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2
});
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const dateText = (date, year = true) => date && Number.isFinite(Date.parse(date))
  ? (year ? longDate : shortDate).format(new Date(date)) : '—';
export const money = n => Number.isFinite(n) ? currency.format(Math.abs(n) < 0.005 ? 0 : n) : '—';
export const signed = n => (n >= 0.005 ? '+' : '') + money(n);
export const percent = (n, digits = 1, sign = false) => {
  if (!Number.isFinite(n)) return '—';
  const rounded = Number(n.toFixed(digits));
  if (rounded === 0 && n !== 0) return (n < 0 ? '−' : sign ? '+' : '') + '<' + (10 ** -digits).toFixed(digits) + '%';
  return (sign && rounded > 0 ? '+' : '') + rounded.toFixed(digits) + '%';
};
export const duration = n => Number.isFinite(n)
  ? Number(n.toFixed(1)) + (Number(n.toFixed(1)) === 1 ? ' day' : ' days') : '—';
export const tone = n => n >= 0.005 ? 'ex-up' : n <= -0.005 ? 'ex-down' : '';
