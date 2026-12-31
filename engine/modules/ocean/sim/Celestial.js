// Sun, moon and star directions and single-scattering sun colour, from Adrift's math/celestial.js.
// World axes: +x east, -z north, +y up. Pure math.

export const LATITUDE = 18 * Math.PI / 180;

// bright stars: right ascension (hours), declination (degrees), brightness
export const STARS = [
  [2.53, 89.26, 0.85],
  [11.06, 61.75, 0.8], [11.03, 56.38, 0.7], [11.9, 53.69, 0.6], [12.26, 57.03, 0.45], [12.9, 55.96, 0.8], [13.4, 54.93, 0.7], [13.79, 49.31, 0.75],
  [0.675, 56.54, 0.7], [0.153, 59.15, 0.65], [0.945, 60.72, 0.65], [1.43, 60.24, 0.6], [1.91, 63.67, 0.5],
  [5.92, 7.41, 0.9], [5.24, -8.2, 0.95], [5.42, 6.35, 0.7], [5.68, -1.94, 0.65], [5.6, -1.2, 0.7], [5.53, -0.3, 0.6], [5.8, -9.67, 0.6],
  [6.75, -16.72, 1.0], [14.26, 19.18, 0.95], [18.62, 38.78, 0.95], [7.66, 5.22, 0.7],
];

// equatorial (hour angle H, declination d) -> world direction
export function celestial(H, d, lat = LATITUDE) {
  const E = -Math.cos(d) * Math.sin(H);
  const N = Math.sin(d) * Math.cos(lat) - Math.cos(d) * Math.cos(H) * Math.sin(lat);
  const U = Math.sin(d) * Math.sin(lat) + Math.cos(d) * Math.cos(H) * Math.cos(lat);
  return [E, U, -N];
}

const RP = 6371e3, RA = 6471e3, BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [0.65e-6, 1.881e-6, 0.085e-6], BM = 21e-6, ISUN = 20;

export function sunIrradiance(d) {
  const y0 = RP + 2, b = y0 * d[1], cP = y0 * y0 - RP * RP;
  if (b < 0 && b * b - cP > 0) return [0, 0, 0];
  const tmax = -b + Math.sqrt(b * b - (y0 * y0 - RA * RA));
  let odr = 0, odm = 0;
  for (let i = 0; i < 48; i++) {
    const t0 = tmax * (i / 48) ** 2, t1 = tmax * ((i + 1) / 48) ** 2, t = (t0 + t1) / 2;
    const h = Math.hypot(d[0] * t, y0 + d[1] * t, d[2] * t) - RP;
    odr += Math.exp(-h / 8000) * (t1 - t0);
    odm += Math.exp(-h / 1200) * (t1 - t0);
  }
  return BR.map((br, i) => ISUN * Math.exp(-((br + BO[i]) * odr + BM * 1.1 * odm)));
}

// brightness of the zenith, used to set exposure
export function zenithLum(sd) {
  const y0 = RP + 2, tmax = RA - y0, NS = 14;
  const mu = sd[1], pr = 3 / (16 * Math.PI) * (1 + mu * mu), g = 0.76, g2 = g * g;
  const pm = 3 / (8 * Math.PI) * ((1 - g2) * (1 + mu * mu)) / ((2 + g2) * Math.pow(1 + g2 - 2 * g * mu, 1.5));
  let odr = 0, odm = 0;
  const sr = [0, 0, 0], sm = [0, 0, 0];
  for (let i = 0; i < NS; i++) {
    const t0 = tmax * (i / NS) ** 2, t1 = tmax * ((i + 1) / NS) ** 2, ds = t1 - t0, y = y0 + (t0 + t1) / 2, h = y - RP;
    const hr = Math.exp(-h / 8000) * ds, hm = Math.exp(-h / 1200) * ds;
    odr += hr; odm += hm;
    const b = y * sd[1], c = y * y - RP * RP;
    if (b < 0 && b * b - c > 0) continue;
    const tl = -b + Math.sqrt(b * b - (y * y - RA * RA)), dl = tl / 5;
    let lr = 0, lm = 0;
    for (let j = 0; j < 5; j++) {
      const t = dl * (j + 0.5), hl = Math.hypot(sd[0] * t, y + sd[1] * t, sd[2] * t) - RP;
      lr += Math.exp(-hl / 8000) * dl;
      lm += Math.exp(-hl / 1200) * dl;
    }
    for (let k = 0; k < 3; k++) {
      const at = Math.exp(-((BR[k] + BO[k]) * (odr + lr) + BM * 1.1 * (odm + lm)));
      sr[k] += hr * at;
      sm[k] += hm * at;
    }
  }
  const c = [0, 1, 2].map(k => ISUN * (sr[k] * BR[k] * pr + sm[k] * BM * pm));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.0011;
}

// Everything the renderers need for an hour of the day (0..24).
export function skyState(hour) {
  const H = (hour - 12) * 15 * Math.PI / 180;
  const sun = celestial(H, 0), moon = celestial(H + Math.PI * 0.93, -6 * Math.PI / 180);
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const me = sunIrradiance(moon), mu = sstep(-0.02, 0.1, moon[1]);
  return {
    sun, moon, sunE: sunIrradiance(sun), moonE: [me[0] * 0.015 * mu, me[1] * 0.018 * mu, me[2] * 0.024 * mu],
    night: sstep(0.08, -0.12, sun[1]),
    cel: [celestial(H, 0), celestial(H - Math.PI / 2, 0), celestial(0, Math.PI / 2)], H,
  };
}
