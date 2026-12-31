// Ocean wave spectrum, ported from Adrift's gl/ocean.js so that the renderer and the headless
// simulation share one definition of the sea. JONSWAP wind sea with Donelan directional
// spreading, a separate narrow-banded ground swell, and four spectral cascades.
//
// Pure math: no DOM or WebGL. SpectralOcean uploads generateCascade()'s initial spectrum to
// the GPU; WaveModel keeps the most energetic of the *same* modes and sums them on the CPU, so
// buoyancy and swimming follow the drawn surface without ever reading the GPU back.

import { mulberry32 } from '../../../core/Random.js';

export const GRAVITY = 9.81;
export const CASCADES = [1033, 187, 37, 7.9];          // patch sizes, metres
export const BANDS = CASCADES.map((L, i) => [i ? 12 * Math.PI / L : 0, i < CASCADES.length - 1 ? 12 * Math.PI / CASCADES[i + 1] : 1e9]);
export const LOOP = 1000;                              // the sea repeats after this many seconds
export const FFT_SIZE = 256;
const W0 = 2 * Math.PI / LOOP;

export function lgamma(x) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
export const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export const jonswap = (w, alpha, wp, gamma) => {
  const sig = w <= wp ? 0.07 : 0.09, r = Math.exp(-((w - wp) ** 2) / (2 * sig * sig * wp * wp));
  return alpha * GRAVITY * GRAVITY / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(gamma, r);
};
export const donelan = (th, r) => {
  let b = r < 0.95 ? 2.61 * Math.pow(r, 1.3) : r < 1.6 ? 2.28 * Math.pow(r, -1.3) : Math.pow(10, -0.4 + 0.8393 * Math.exp(-0.567 * Math.log(r * r)));
  b = Math.max(b, 1e-3);
  return b / (2 * Math.tanh(b * Math.PI)) / Math.cosh(b * th) ** 2;
};

// weather { wind (m/s), windTh (radians, x/z plane), swellH (m), swellT (s), swellTh }
export function specParams(p) {
  const U = Math.max(p.wind, 0.3), Fe = Math.min(250e3, 2.2e4 * U * U / GRAVITY);
  const wpS = 2 * Math.PI / p.swellT;
  let m0 = 0;
  for (let w = 0.02; w < 8; w += 0.004) m0 += jonswap(w, 1, wpS, 5) * 0.004;
  return {
    U, aW: 0.076 * Math.pow(U * U / (Fe * GRAVITY), 0.22), wpW: 22 * Math.pow(GRAVITY * GRAVITY / (U * Fe), 1 / 3),
    wpS, aS: p.swellH > 0 ? (p.swellH / 4) ** 2 / m0 : 0, thW: p.windTh, thS: p.swellTh, sS: 22,
    QS: Math.exp(lgamma(23) - lgamma(22.5)) / (2 * Math.sqrt(Math.PI)), swellT: p.swellT,
  };
}

// Initial spectrum of one cascade: data[i] = (h0(k), conj(h0(-k))) as RGBA, plus variances.
// `buffers` may be reused between calls.
export function generateCascade(sp, c, N = FFT_SIZE, buffers = null, seed = 9137) {
  const b = buffers || { re: new Float32Array(N * N), im: new Float32Array(N * N), data: new Float32Array(N * N * 4) };
  const { re, im, data } = b;
  const L = CASCADES[c], dk = 2 * Math.PI / L, [lo, hi] = BANDS[c];
  const rnd = mulberry32(seed + c * 101);
  let varW = 0, varS = 0, vs = 0;
  re.fill(0); im.fill(0);
  // random numbers are drawn over the full grid whatever N is, so each wave gets the same ones and
  // a coarse GPU sea (N = 128) matches the one the boat is riding (N = 256)
  const G = Math.max(N, FFT_SIZE), skip = (G - N) / 2;
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    const u1 = Math.max(rnd(), 1e-12), u2 = rnd(), x = gx - skip, y = gy - skip;
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const kx = (x - N / 2) * dk, kz = (y - N / 2) * dk, k = Math.hypot(kx, kz);
    if (k < lo || k >= hi || k === 0) continue;
    const w = Math.sqrt(GRAVITY * k), jac = GRAVITY / (2 * w) / k * dk * dk, th = Math.atan2(kz, kx);
    const pw = jonswap(w, sp.aW, sp.wpW, 3.3) * donelan(angleDiff(th, sp.thW), w / sp.wpW) * jac;
    const ps = sp.aS > 0 ? jonswap(w, sp.aS, sp.wpS, 5) * sp.QS * Math.pow(Math.abs(Math.cos(angleDiff(th, sp.thS) / 2)), 2 * sp.sS) * jac : 0;
    const pv = pw + ps;
    varW += pw; varS += ps; vs += pv * k * k;
    const mag = Math.sqrt(-2 * Math.log(u1)) * Math.sqrt(pv) / 2, i = y * N + x;
    re[i] = mag * Math.cos(2 * Math.PI * u2); im[i] = mag * Math.sin(2 * Math.PI * u2);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, j = ((N - y) % N) * N + (N - x) % N;
    data[i * 4] = re[i]; data[i * 4 + 1] = im[i]; data[i * 4 + 2] = re[j]; data[i * 4 + 3] = -im[j];
  }
  return { varW, varS, vs, re, im, data, buffers: b };
}

export function finishStats(acc, sp) {
  return {
    hs: 4 * Math.sqrt(acc.varW + acc.varS),
    tp: acc.varS > acc.varW ? sp.swellT : 2 * Math.PI / sp.wpW,
    baseVar: Math.max(0.0008, 0.5 * (0.003 + 0.00512 * sp.U) - 0.25 * acc.vs),
  };
}

// The `count` most energetic modes of a sea state, each a travelling wave
// eta = a * cos(kx*x + kz*z - w*t + phase), matching the FFT surface mode for mode.
export function dominantModes(weather, count = 96, N = FFT_SIZE) {
  const steps = modeSteps(weather, count, N);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}
// The same work as a generator that pauses after each cascade, so a change of weather can be
// spread over several ticks.
export function* modeSteps(weather, count = 96, N = FFT_SIZE) {
  const sp = specParams(weather), acc = { varW: 0, varS: 0, vs: 0 }, modes = [];
  let buffers = null;
  for (let c = 0; c < CASCADES.length; c++) {
    const g = generateCascade(sp, c, N, buffers); buffers = g.buffers;
    acc.varW += g.varW; acc.varS += g.varS; acc.vs += g.vs;
    const L = CASCADES[c], dk = 2 * Math.PI / L, shift = L / (2 * N);   // texel-centre offset of the GPU texture
    const floor = modes.length >= count ? modes[count - 1].a : 0;
    const found = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, a = 2 * Math.hypot(g.re[i], g.im[i]);
      if (!(a > floor)) continue;
      const kx = (x - N / 2) * dk, kz = (y - N / 2) * dk, k = Math.hypot(kx, kz);
      const w = Math.floor(Math.sqrt(GRAVITY * k) / W0 + 0.5) * W0;
      found.push({ a, kx, kz, k, w, phase: Math.atan2(g.im[i], g.re[i]) - (kx + kz) * shift, c });
    }
    modes.push(...found);
    modes.sort((p, q) => q.a - p.a); modes.length = Math.min(modes.length, count);
    if (c < CASCADES.length - 1) yield;
  }
  return { modes, stats: finishStats(acc, sp) };
}

// Deterministic CPU sea. Holds up to two sea states and cross-fades between them, exactly as
// the GPU cross-fades its spectra when the weather changes.
export class WaveModel {
  constructor({ count = 96, N = FFT_SIZE } = {}) { this.count = count; this.N = N; this.a = { modes: [], stats: { hs: 0, tp: 6, baseVar: 0.002 } }; this.b = null; this.mix = 0; }
  set(weather) { this.a = dominantModes(weather, this.count, this.N); this.b = null; this.mix = 0; }
  blendTo(weather) { this.b = dominantModes(weather, this.count, this.N); this.mix = 0; }
  // blendTo, a cascade per call of the returned function; returns true once blending can start
  prepare(weather) {
    const steps = modeSteps(weather, this.count, this.N);
    return () => { const r = steps.next(); if (r.done) { this.b = r.value; this.mix = 0; } return r.done; };
  }
  setMix(m) { this.mix = m; if (m >= 1 && this.b) { this.a = this.b; this.b = null; this.mix = 0; } }
  stats() { const a = this.a.stats, b = this.b?.stats ?? a, t = this.mix; return { hs: a.hs + (b.hs - a.hs) * t, tp: a.tp + (b.tp - a.tp) * t }; }
  *layers() { if (this.b) { yield [this.a.modes, 1 - this.mix]; yield [this.b.modes, this.mix]; } else yield [this.a.modes, 1]; }

  // surface elevation, metres, at (x, z) and time t; `damp` is the shallow-water factor
  height(x, z, t, damp = 1) {
    let h = 0; const tt = t % LOOP;
    for (const [modes, s] of this.layers()) for (const m of modes) h += s * m.a * Math.cos(m.kx * x + m.kz * z - m.w * tt + m.phase);
    return h * damp;
  }
  // Water particle velocity below the surface (linear deep-water theory): each mode's orbit
  // decays as exp(-k d), so short waves vanish within a few metres and swell reaches far down.
  orbitalVelocity(x, depth, z, t, damp = 1, out = [0, 0, 0]) {
    out[0] = out[1] = out[2] = 0;
    const d = Math.max(0, depth), tt = t % LOOP;
    for (const [modes, s] of this.layers()) for (const m of modes) {
      const e = Math.exp(-m.k * d); if (e < 1e-3) continue;
      const th = m.kx * x + m.kz * z - m.w * tt + m.phase, amp = s * m.a * m.w * e * damp;
      const hor = amp * Math.cos(th);
      out[0] += hor * m.kx / m.k; out[2] += hor * m.kz / m.k; out[1] += amp * Math.sin(th);
    }
    return out;
  }
}
// amplitude of wave-induced motion at depth d for wavelength lambda: A(d) = A0 exp(-2 pi d / lambda)
export const depthAttenuation = (depth, wavelength) => Math.exp(-2 * Math.PI * Math.max(0, depth) / wavelength);
