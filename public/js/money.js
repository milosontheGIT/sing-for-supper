// Every number the app shows about money, in one place. Malaysian ringgit.
export const CARE_PER_DAY = { cat: 80 / 30, dog: 120 / 30 }; // SPCA Kota Kinabalu sponsorship, Dec 2025: RM80 a month per cat, RM120 per dog
export const FEES = {
  wallet: { pct: 0.03, fixed: 0, label: 'E-wallet' },
  bank: { pct: 0.03, fixed: 1, label: 'Online banking (FPX)' },
  card: { pct: 0.03, fixed: 1, label: 'Card' },
}; // Stripe Malaysia list prices, Dec 2026; e-wallet is GrabPay
export const GIFTS = [5, 15, 40];
export const MIN_GIFT = 2,
  MAX_GIFT = 5000;
const sen = (v) => Math.round(v * 100) / 100;
export function split(amount, method) {
  const f = FEES[method],
    fee = sen(amount * f.pct + f.fixed);
  return { amount: sen(amount), fee, arrives: sen(amount - fee) };
}
export const days = (amount, species) => amount / CARE_PER_DAY[species];
export const daysText = (amount, species) => {
  const d = Math.floor(days(amount, species));
  return d < 1 ? 'part of a day' : d === 1 ? '1 day' : `${d} days`;
};
export const rm = (v) =>
  'RM' +
  v.toLocaleString('en-MY', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
/** Accepts what people type: "15", "RM 15", "12.50". */
export function parseAmount(s) {
  const v = Number(String(s).replace(/rm|\s|,/gi, ''));
  return Number.isFinite(v) && v >= MIN_GIFT && v <= MAX_GIFT ? sen(v) : null;
}
