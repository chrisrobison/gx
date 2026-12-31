// Adrift's FFT ocean: four cascades of a JONSWAP/Donelan spectrum evolved and transformed on
// the GPU each frame into displacement, derivative, slope-variance and Jacobian-foam textures,
// drawn on a camera-centred radial mesh. The spectrum itself comes from math/WaveSpectrum.js,
// the same code the simulation uses.

import { V300, VS_FULL } from '../../../rendering/webgl2/gl.js';
import { CASCADES, LOOP, specParams, generateCascade, finishStats } from '../sim/WaveSpectrum.js';

const CPLX = `
const float PI = 3.141592653589793;
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 imul(vec2 a) { return vec2(-a.y, a.x); }
`;
const FS_SPEC = V300 + CPLX + `
uniform sampler2D u_h0, u_h1;
uniform float u_L, u_N, u_tf, u_w0, u_mix;
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 k = (vec2(p) - 0.5 * u_N) * (2.0 * PI / u_L);
  float kl = length(k);
  if (kl < 1e-6) { oA = vec4(0.0); oB = vec4(0.0); return; }
  vec4 h0 = mix(texelFetch(u_h0, p, 0), texelFetch(u_h1, p, 0), u_mix);
  float m = floor(sqrt(9.81 * kl) / u_w0 + 0.5);
  float ph = 2.0 * PI * fract(m * u_tf);
  vec2 e = vec2(cos(ph), sin(ph));
  vec2 h = cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e);
  vec2 ih = imul(h), kn = k / kl;
  vec2 dx = ih * kn.x, dz = ih * kn.y, hx = ih * k.x, hz = ih * k.y;
  vec2 dxx = -h * (k.x * kn.x), dzz = -h * (k.y * kn.y), dxz = -h * (k.x * kn.y);
  oA = vec4(dx + imul(h), dz + imul(dxz));
  oB = vec4(hx + imul(hz), dxx + imul(dzz));
}`;
const FS_MERGE = V300 + `
uniform sampler2D u_A, u_B;
uniform sampler2DArray u_turb;
uniform int u_layer;
uniform float u_lambda, u_dt, u_decay;
layout(location = 0) out vec4 oDisp;
layout(location = 1) out vec4 oDer;
layout(location = 2) out vec4 oTurb;
layout(location = 3) out vec4 oVar;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float s = ((p.x + p.y) & 1) == 0 ? 1.0 : -1.0;
  vec4 a = texelFetch(u_A, p, 0) * s, b = texelFetch(u_B, p, 0) * s;
  float jxx = 1.0 + u_lambda * b.z, jzz = 1.0 + u_lambda * b.w, jxz = u_lambda * a.w;
  float J = jxx * jzz - jxz * jxz;
  float prev = texelFetch(u_turb, ivec3(p, u_layer), 0).x;
  float t = min(J, prev + u_dt * u_decay / max(J, 0.5));
  oDisp = vec4(u_lambda * a.x, a.y, u_lambda * a.z, 1.0);
  oDer = vec4(b.x, b.y, u_lambda * b.z, u_lambda * b.w);
  oTurb = vec4(t, 0.0, 0.0, 1.0);
  oVar = vec4(b.x * b.x, b.y * b.y, b.x * b.y, 1.0);
}`;

// shoreline damping and the displacement of a point on the sea, shared with the probes
export const DISP_GLSL = `
uniform vec4 u_isl[8];          // x, z, shore radius, seed (radius 0 = unused)
float islRf(vec4 q, vec2 rel) {
  float th = atan(rel.y, rel.x);
  return q.z * (1.0 + 0.05 * sin(th * 3.0 + q.w) + 0.03 * sin(th * 5.0 + q.w * 2.1) + 0.02 * sin(th * 9.0 + q.w));
}
float shoreDist(vec2 xz) {
  float m = 1e9;
  for (int i = 0; i < 8; i++) {
    vec4 q = u_isl[i]; if (q.z <= 0.0) continue;
    vec2 r = xz - q.xy; float dl = length(r);
    m = min(m, dl > q.z * 1.15 + 60.0 ? dl - q.z * 1.1 : dl - islRf(q, r));
  }
  return m;
}
float shallow(vec2 xz) { return 1.0 - smoothstep(-6.0, 45.0, shoreDist(xz)); }
uniform sampler2DArray u_disp;
uniform sampler2D u_ripple;
uniform vec4 u_L;
uniform float u_texN;
uniform vec2 u_rO;
uniform float u_rL, u_rN;
float rWin(vec2 uv) { vec2 a = smoothstep(vec2(0.0), vec2(0.12), uv) * (1.0 - smoothstep(vec2(0.88), vec2(1.0), uv)); return a.x * a.y; }
vec3 oceanDisp(vec2 xz, float sp) {
  vec3 d = vec3(0.0);
  for (int c = 0; c < 4; c++) d += textureLod(u_disp, vec3(xz / u_L[c], float(c)), max(log2(sp * u_texN / u_L[c]), 0.0)).xyz;
  d *= mix(1.0, 0.12, shallow(xz));
  vec2 ruv = (xz - u_rO) / u_rL + 0.5;
  float w = rWin(ruv);
  if (w > 0.0) d.y += textureLod(u_ripple, ruv, max(log2(sp * u_rN / u_rL), 0.0)).x * w;
  return d;
}`;

export class SpectralOcean {
  constructor(kit, fft, { size = 256, segments = 232 } = {}) {
    const { gl, program, tex2D, texArray, framebuffer } = kit;
    this.kit = kit; this.fft = fft; this.N = size;
    const N = size, levels = Math.log2(N) + 1;
    this.specProg = program(VS_FULL, FS_SPEC); this.mergeProg = program(VS_FULL, FS_MERGE);
    this.h0 = [0, 1].map(() => CASCADES.map(() => tex2D(N, N, gl.RGBA32F)));
    this.sets = [0, 1].map(() => [tex2D(N, N, gl.RGBA32F), tex2D(N, N, gl.RGBA32F)]);
    this.fbos = this.sets.map(s => framebuffer(s));
    this.disp = texArray(N, N, 4, levels); this.deriv = texArray(N, N, 4, levels); this.variance = texArray(N, N, 4, levels);
    this.turb = [texArray(N, N, 4, levels), texArray(N, N, 4, levels)];
    this.merge = CASCADES.map((_, c) => [0, 1].map(i => framebuffer([{ tex: this.disp, layer: c }, { tex: this.deriv, layer: c }, { tex: this.turb[i], layer: c }, { tex: this.variance, layer: c }])));
    for (const pair of this.merge) for (const f of pair) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearBufferfv(gl.COLOR, 2, [1, 1, 1, 1]); }
    this.turbCur = 0;
    this.buffers = null;
    this.from = 0; this.mix = 0; this.blending = false; this.jobs = []; this.pending = null; this.ready = false; this.rate = 1 / 80;
    this.stats = [{ hs: 1, tp: 6, baseVar: 0.004 }, { hs: 1, tp: 6, baseVar: 0.004 }];
    this.mesh = this.buildMesh(segments);
  }
  upload(sp, c, slot) {
    const gl = this.kit.gl, g = generateCascade(sp, c, this.N, this.buffers);
    this.buffers = g.buffers;
    gl.bindTexture(gl.TEXTURE_2D, this.h0[slot][c]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.N, this.N, gl.RGBA, gl.FLOAT, g.data);
    return g;
  }
  // immediate sea state (load, restore)
  set(weather) {
    const sp = specParams(weather), acc = { varW: 0, varS: 0, vs: 0 };
    for (let c = 0; c < 4; c++) { const g = this.upload(sp, c, this.from); acc.varW += g.varW; acc.varS += g.varS; acc.vs += g.vs; }
    this.stats[this.from] = finishStats(acc, sp);
    this.mix = 0; this.blending = false; this.jobs = []; this.pending = null; this.ready = true;
  }
  // cross-fade to a new sea state, one cascade per frame so there is no hitch
  queue(weather) { if (!this.ready) this.set(weather); else this.pending = weather; }
  step(dt) {
    if (this.jobs.length) {
      const c = this.jobs.shift(), g = this.upload(this.sp, c, 1 - this.from);
      this.acc.varW += g.varW; this.acc.varS += g.varS; this.acc.vs += g.vs;
      if (!this.jobs.length) { this.stats[1 - this.from] = finishStats(this.acc, this.sp); this.blending = true; this.mix = 0; }
    } else if (this.blending) {
      this.mix += dt * this.rate;
      if (this.mix >= 1) { this.from = 1 - this.from; this.mix = 0; this.blending = false; }
    } else if (this.pending) {
      this.sp = specParams(this.pending); this.pending = null; this.acc = { varW: 0, varS: 0, vs: 0 }; this.jobs = [0, 1, 2, 3];
    }
  }
  seaStats() {
    const a = this.stats[this.from], b = this.stats[1 - this.from], t = this.blending ? this.mix : 0;
    return { hs: a.hs + (b.hs - a.hs) * t, tp: a.tp + (b.tp - a.tp) * t, baseVar: a.baseVar + (b.baseVar - a.baseVar) * t };
  }
  update(t, dt, chop) {
    const { gl, bind, fullscreen } = this.kit, N = this.N;
    this.step(dt);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, N, N);
    const tf = (t % LOOP) / LOOP, mix = this.blending ? this.mix : 0, other = 1 - this.from;
    for (let c = 0; c < 4; c++) {
      let u = this.specProg.u;
      gl.useProgram(this.specProg.p);
      gl.uniform1i(u.u_h0, 0); gl.uniform1i(u.u_h1, 1); gl.uniform1f(u.u_L, CASCADES[c]); gl.uniform1f(u.u_N, N);
      gl.uniform1f(u.u_tf, tf); gl.uniform1f(u.u_w0, 2 * Math.PI / LOOP); gl.uniform1f(u.u_mix, mix);
      bind(0, gl.TEXTURE_2D, this.h0[this.from][c]); bind(1, gl.TEXTURE_2D, this.h0[other][c]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[0]); fullscreen();
      this.fft.run(N, this.sets, this.fbos, true);
      u = this.mergeProg.u;
      gl.useProgram(this.mergeProg.p);
      gl.uniform1i(u.u_A, 0); gl.uniform1i(u.u_B, 1); gl.uniform1i(u.u_turb, 2); gl.uniform1i(u.u_layer, c);
      gl.uniform1f(u.u_lambda, chop); gl.uniform1f(u.u_dt, dt); gl.uniform1f(u.u_decay, 0.45);
      bind(0, gl.TEXTURE_2D, this.sets[0][0]); bind(1, gl.TEXTURE_2D, this.sets[0][1]); bind(2, gl.TEXTURE_2D_ARRAY, this.turb[this.turbCur]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.merge[c][1 - this.turbCur]); fullscreen();
    }
    this.turbCur = 1 - this.turbCur;
    gl.activeTexture(gl.TEXTURE0);
    for (const T of [this.disp, this.deriv, this.variance, this.turb[this.turbCur]]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, T); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  }
  get foamTex() { return this.turb[this.turbCur]; }
  // radial rings around the camera: fine underfoot, coarse toward the horizon
  buildMesh(seg) {
    const gl = this.kit.gl, q0 = 1 + 2 * Math.PI / seg, radii = [];
    for (let r = 0.4; r < 40000;) { radii.push(r); const t = Math.max(0, Math.min(1, (r - 60) / 540)); r *= q0 + (1.07 - q0) * t * t; }
    radii.push(40000);
    const rings = radii.length, pos = new Float32Array((1 + rings * seg) * 2);
    let k = 2;
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = (j + 0.5 * (i & 1)) / seg * 2 * Math.PI; pos[k++] = radii[i] * Math.cos(a); pos[k++] = radii[i] * Math.sin(a); }
    const idx = new Uint32Array(seg * 3 + (rings - 1) * seg * 6);
    let m = 0;
    for (let j = 0; j < seg; j++) { idx[m++] = 0; idx[m++] = 1 + (j + 1) % seg; idx[m++] = 1 + j; }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) {
      const a = 1 + i * seg + j, b = 1 + i * seg + (j + 1) % seg, c = a + seg, d = b + seg;
      idx[m++] = a; idx[m++] = b; idx[m++] = c; idx[m++] = b; idx[m++] = d; idx[m++] = c;
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: m, ang: 2 * Math.PI / seg };
  }
}
