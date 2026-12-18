// Struct-of-arrays particle pool (no per-particle objects). Kinds:
// 0 falling grains, 1 smoke, 2 embers (buoyant), 3 sparkle burst, 4 suction toward a point,
// 5 floating debris (no gravity, slow drag) for space, 6 snowflakes (steady fall, drift with the
// wind, a little flutter; fade in and out).
const KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'max', 's', 'g', 'r', 'gr', 'b', 'a'];

export class Particles {
  constructor(cap = 2500, { gravity = 9, ground = null } = {}) {
    this.cap = cap; this.n = 0; this.gravity = gravity; this.ground = ground;
    for (const k of KEYS) this[k] = new Float32Array(cap);
    this.k = new Uint8Array(cap); this.data = new Float32Array(cap * 8);
    this.target = [0, 0, 0]; this.wind = [0.8, 0, 0];
  }
  emit(kind, x, y, z, vx, vy, vz, life, size, col, alpha = 1, grow = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.max[i] = life; this.s[i] = size; this.g[i] = grow;
    this.r[i] = col[0]; this.gr[i] = col[1]; this.b[i] = col[2]; this.a[i] = alpha; this.k[i] = kind;
  }
  burst(kind, p, count, { speed = 2, up = 3, life = 1, size = 0.08, col = [1, 1, 1], spread = 0, alpha = 1, rnd = Math.random } = {}) {
    for (let i = 0; i < count; i++) this.emit(kind, p[0] + (rnd() - 0.5) * spread, p[1], p[2] + (rnd() - 0.5) * spread, (rnd() - 0.5) * speed, up * (0.5 + rnd()), (rnd() - 0.5) * speed, life * (0.6 + rnd() * 0.6), size * (0.6 + rnd() * 0.8), col, alpha);
  }
  update(dt) {
    const g = this.gravity;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); i--; continue; }
      const k = this.k[i];
      if (k === 0 || k === 3) this.vy[i] -= (k === 0 ? g : g * 0.55) * dt;
      else if (k === 1) { this.vx[i] += (this.wind[0] - this.vx[i]) * dt * 0.3; this.vy[i] *= 1 - dt * 0.15; }
      else if (k === 2) this.vy[i] += 1.5 * dt;
      else if (k === 4) {
        const dx = this.target[0] - this.x[i], dy = this.target[1] - this.y[i], dz = this.target[2] - this.z[i], d = Math.hypot(dx, dy, dz) + 0.01, sp = 18;
        this.vx[i] = dx / d * sp; this.vy[i] = dy / d * sp; this.vz[i] = dz / d * sp; if (d < 0.4) this.life[i] = 0;
      } else if (k === 5) { const f = 1 - dt * 0.4; this.vx[i] *= f; this.vy[i] *= f; this.vz[i] *= f; }
      else if (k === 6) { const r = Math.min(1, dt * 1.5), fl = Math.sin(this.life[i] * 3.1 + i) * 0.35; this.vx[i] += (this.wind[0] + fl - this.vx[i]) * r; this.vz[i] += (this.wind[2] - fl * 0.6 - this.vz[i]) * r; }
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt; this.s[i] += this.g[i] * dt;
      if (k === 0 && this.ground && this.y[i] < this.ground(this.x[i], this.z[i]) - 0.05) this.life[i] = 0;
    }
  }
  kill(i) { const j = --this.n; for (const key of KEYS) this[key][i] = this[key][j]; this.k[i] = this.k[j]; }
  fill() {
    const d = this.data;
    for (let i = 0; i < this.n; i++) {
      const f = this.life[i] / this.max[i], o = i * 8, fade = this.k[i] === 1 ? f * Math.min(1, (1 - f) * 8) : this.k[i] === 6 ? Math.min(1, f * 4, (1 - f) * 6) : Math.min(1, f * 2.5);
      d[o] = this.x[i]; d[o + 1] = this.y[i]; d[o + 2] = this.z[i]; d[o + 3] = this.s[i];
      d[o + 4] = this.r[i]; d[o + 5] = this.gr[i]; d[o + 6] = this.b[i]; d[o + 7] = this.a[i] * fade;
    }
    return this.n;
  }
}
