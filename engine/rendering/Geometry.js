// Pure-JS math and the flat-shaded mesh builder from the original game. No WebGL here, so
// asset generators can run (and be tested) in Node.

export const M4 = {
  I: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b, o = new Float32Array(16)) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
    return o;
  },
  T(x, y, z) { const m = M4.I(); m[12] = x; m[13] = y; m[14] = z; return m; },
  S(x, y = x, z = x) { const m = M4.I(); m[0] = x; m[5] = y; m[10] = z; return m; },
  RX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
  RY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
  RZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  chain(...ms) { let m = ms[0]; for (let i = 1; i < ms.length; i++) m = M4.mul(m, ms[i]); return m; },
  // rotation from a quaternion [x,y,z,w]
  Q(q) {
    const [x, y, z, w] = q, xx = x * x, yy = y * y, zz = z * z;
    return new Float32Array([1 - 2 * (yy + zz), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (xx + zz), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (xx + yy), 0, 0, 0, 0, 1]);
  },
  // inverse of a rigid transform (rotation + translation)
  rigidInverse(m) {
    const o = M4.I();
    o[0] = m[0]; o[1] = m[4]; o[2] = m[8]; o[4] = m[1]; o[5] = m[5]; o[6] = m[9]; o[8] = m[2]; o[9] = m[6]; o[10] = m[10];
    o[12] = -(m[0] * m[12] + m[1] * m[13] + m[2] * m[14]); o[13] = -(m[4] * m[12] + m[5] * m[13] + m[6] * m[14]); o[14] = -(m[8] * m[12] + m[9] * m[13] + m[10] * m[14]);
    return o;
  },
};
export const trs = (x, y, z, ry = 0, rx = 0, rz = 0, s = 1, sy = s, sz = s) => M4.chain(M4.T(x, y, z), M4.RY(ry), M4.RX(rx), M4.RZ(rz), M4.S(s, sy, sz));
export const tp = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];

export const Quat = {
  ident: () => [0, 0, 0, 1],
  mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; },
  axis(ax, ang) { const s = Math.sin(ang / 2), l = Math.hypot(...ax) || 1; return [ax[0] / l * s, ax[1] / l * s, ax[2] / l * s, Math.cos(ang / 2)]; },
  norm(q) { const l = Math.hypot(...q) || 1; return q.map(v => v / l); },
  rotate(q, v) { const m = M4.Q(q); return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]]; },
  fromYawPitch(yaw, pitch) { return Quat.mul(Quat.axis([0, 1, 0], yaw), Quat.axis([1, 0, 0], pitch)); },
};

// rigid basis: local -Z points along dir, local +Y as close to hint as possible
export function basis(dir, hint, pos) {
  const l = Math.hypot(...dir), f = dir.map(v => v / l), d = hint[0] * f[0] + hint[1] * f[1] + hint[2] * f[2];
  let u = [hint[0] - d * f[0], hint[1] - d * f[1], hint[2] - d * f[2]]; const ul = Math.hypot(...u); u = u.map(v => v / ul);
  const z = f.map(v => -v), r = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]];
  return new Float32Array([r[0], r[1], r[2], 0, u[0], u[1], u[2], 0, z[0], z[1], z[2], 0, pos[0], pos[1], pos[2], 1]);
}

// Flat-shaded mesh builder: 9 floats per vertex (position, normal, color). Primitives take a
// transform so hierarchical models are just chained matrices.
export class MB {
  constructor(rand = Math.random) { this.v = []; this.rand = rand; }
  tri(a, b, c, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2]);
    return this;
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); return this.tri(a, c, d, col); }
  jit(c, j) { if (!j) return c; const f = 1 + (this.rand() - 0.5) * j; return [c[0] * f, c[1] * f, c[2] * f]; }
  box(m, w, h, d, c, j = 0) {
    const x = w / 2, y = h / 2, z = d / 2;
    const P = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]].map(p => tp(m, p));
    for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], this.jit(c, j));
    return this;
  }
  lathe(m, prof, seg, c, j = 0, a0 = 0) {
    for (let s = 0; s < seg; s++) {
      const A = a0 + s / seg * Math.PI * 2, B = a0 + (s + 1) / seg * Math.PI * 2, ca = Math.cos(A), sa = Math.sin(A), cb = Math.cos(B), sb = Math.sin(B);
      for (let k = 0; k < prof.length - 1; k++) {
        const [r0, y0] = prof[k], [r1, y1] = prof[k + 1];
        const p00 = tp(m, [ca * r0, y0, sa * r0]), p01 = tp(m, [cb * r0, y0, sb * r0]), p10 = tp(m, [ca * r1, y1, sa * r1]), p11 = tp(m, [cb * r1, y1, sb * r1]);
        const col = this.jit(c, j);
        if (r0 > 1e-6) this.tri(p00, p01, p11, col);
        if (r1 > 1e-6) this.tri(p00, p11, p10, col);
      }
    }
    return this;
  }
  cyl(m, r0, r1, h, seg, c, j = 0, caps = true) { return this.lathe(m, caps ? [[0, 0], [r0, 0], [r1, h], [0, h]] : [[r0, 0], [r1, h]], seg, c, j, seg === 4 ? Math.PI / 4 : 0); }
  sphere(m, r, seg, rings, c, j = 0) { const p = []; for (let k = 0; k <= rings; k++) { const t = k / rings * Math.PI; p.push([Math.sin(t) * r, -Math.cos(t) * r]); } return this.lathe(m, p, seg, c, j); }
  beam(a, b, w, h, c, j = 0) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
    if (L < 1e-9) return this;
    const m = basis(d, Math.abs(d[1] / L) > 0.95 ? [1, 0, 0] : [0, 1, 0], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    return this.box(m, w, h, L, c, j);
  }
  ring(m, r, thick, seg, c) {
    for (let k = 0; k < seg; k++) { const a = k / seg * 6.2832, b = (k + 1) / seg * 6.2832; this.beam(tp(m, [Math.cos(a) * r, 0, Math.sin(a) * r]), tp(m, [Math.cos(b) * r, 0, Math.sin(b) * r]), thick, thick, c); }
    return this;
  }
  get count() { return this.v.length / 9; }
  data() { return new Float32Array(this.v); }
}

// Declarative composite assets from JSON:
// { parts: [{ shape: 'box'|'cylinder'|'cone'|'sphere'|'beam'|'ring'|'asset', size:[...], material,
//             position:[x,y,z], rotation:[rx,ry,rz], scale:[sx,sy,sz], from, to, parts:[...] }] }
export function buildComposite(mb, def, materials = {}, parent = M4.I(), resolve = null) {
  for (const p of def.parts || []) {
    const r = p.rotation || [0, 0, 0], s = p.scale || [1, 1, 1], pos = p.position || [0, 0, 0];
    const m = M4.chain(parent, M4.T(...pos), M4.RY(r[1] || 0), M4.RX(r[0] || 0), M4.RZ(r[2] || 0), M4.S(...(Array.isArray(s) ? s : [s, s, s])));
    const mat = materials[p.material] || { color: p.color || [0.7, 0.7, 0.7], jitter: 0 };
    const c = mat.color, j = mat.jitter || 0, z = p.size || [1, 1, 1];
    switch (p.shape) {
      case 'box': mb.box(m, z[0], z[1] ?? z[0], z[2] ?? z[0], c, j); break;
      case 'cylinder': mb.cyl(m, z[0], z[1] ?? z[0], z[2] ?? 1, p.segments || 10, c, j); break;
      case 'cone': mb.cyl(m, z[0], 0, z[1] ?? 1, p.segments || 10, c, j); break;
      case 'sphere': mb.sphere(m, z[0], p.segments || 10, p.rings || 6, c, j); break;
      case 'beam': mb.beam(tp(m, p.from), tp(m, p.to), z[0], z[1] ?? z[0], c, j); break;
      case 'ring': mb.ring(m, z[0], z[1] ?? 0.05, p.segments || 16, c); break;
      case 'asset': if (resolve) resolve(p.asset, mb, m); break;
      case undefined: break;
      default: throw new Error(`Unknown composite shape "${p.shape}"`);
    }
    if (p.parts) buildComposite(mb, p, materials, m, resolve);
  }
  return mb;
}
