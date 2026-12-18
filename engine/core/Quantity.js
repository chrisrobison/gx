// Numeric strategy
// ----------------
// Every resource quantity, currency balance and counter is a plain JavaScript number
// (IEEE-754 binary64). We never create one object per unit of a resource.
//
//  * Up to Number.MAX_SAFE_INTEGER (2^53 ≈ 9.007e15) integers are exact. Both shipped games
//    stay below it (One Trillion Grains moves ~1.1e12 grains and ~1e13 dollars).
//  * Above it, values keep ~15.9 significant digits. Quantities are treated as continuous:
//    nothing compares large values with ===, conservation checks use a relative tolerance
//    (REL_EPS) and long sums use compensated (Neumaier) summation.
//  * Fractional quantities are legal (0.5 kg of rare metals). Whole-unit resources are
//    floored only for display.
//  * Values are clamped to ±MAX_QUANTITY so a runaway multiplier cannot produce Infinity/NaN
//    in a save file.

export const REL_EPS = 1e-12;
export const ABS_EPS = 1e-9;
export const MAX_QUANTITY = 1e300;

export const isSafe = n => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER;
export const clampQ = n => (Number.isNaN(n) ? 0 : n > MAX_QUANTITY ? MAX_QUANTITY : n < -MAX_QUANTITY ? -MAX_QUANTITY : n);
export function approxEqual(a, b, rel = REL_EPS, abs = ABS_EPS) {
  return Math.abs(a - b) <= Math.max(abs, rel * Math.max(Math.abs(a), Math.abs(b)));
}

// Neumaier compensated accumulator.
export class Accumulator {
  constructor(v = 0) { this.sum = v; this.c = 0; }
  add(x) {
    const t = this.sum + x;
    if (Math.abs(this.sum) >= Math.abs(x)) this.c += (this.sum - t) + x; else this.c += (x - t) + this.sum;
    this.sum = t; return this;
  }
  get value() { return this.sum + this.c; }
}
export function sumExact(values) { const a = new Accumulator(); for (const v of values) a.add(v); return a.value; }

const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
export function fmt(n, digits = 3) {
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '—';
  const neg = n < 0; n = Math.abs(n);
  let s;
  if (n < 1e4) s = n >= 100 || Number.isInteger(n) ? Math.floor(n + 1e-6).toLocaleString('en-US') : (Math.floor(n * 100 + 1e-6) / 100).toString();
  else {
    let k = Math.min(SUF.length - 1, Math.floor(Math.log10(n) / 3));
    let v = n / Math.pow(1000, k);
    if (v >= 999.5 && k < SUF.length - 1) { k++; v /= 1000; }
    if (k === SUF.length - 1 && v >= 1000) s = n.toExponential(2);
    else s = (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(digits - 2) : v.toFixed(digits - 1)) + SUF[k];
  }
  return (neg ? '-' : '') + s;
}
// Display with unit conversion: precious metals in g / kg / t, bulk material in kg / t.
const LADDERS = { g: [[1e6, 't'], [1e3, 'kg'], [1, 'g']], kg: [[1e3, 't'], [1, 'kg']] };
export function fmtUnit(q, unit) {
  const L = LADDERS[unit];
  if (!L) return unit ? `${fmt(q)} ${unit}` : fmt(q);
  for (const [k, u] of L) if (Math.abs(q) >= k * 0.9995 || k === 1) return `${fmt(q / k)} ${u}`;
  return fmt(q);
}
export const fmtFull = n => Math.floor(n + 1e-6).toLocaleString('en-US');
export function fmtTime(s) {
  s = Math.max(0, s);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = Math.floor(s % 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${sec}s` : `${sec}s`;
}
