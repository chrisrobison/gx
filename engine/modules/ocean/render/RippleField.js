// Adrift's interactive ripples: a 256 m patch of dispersive water waves evolved in Fourier
// space, following the viewer, fed by impulses (hull, propeller, swimmer, splashes).

import { V300, VS_FULL } from '../../../rendering/webgl2/gl.js';

export const RIPPLE_N = 512, RIPPLE_L = 256;
const TEXEL = RIPPLE_L / RIPPLE_N;
const CPLX = `
const float PI = 3.141592653589793;
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 imul(vec2 a) { return vec2(-a.y, a.x); }
`;
const FS_EVOLVE = V300 + CPLX + `
uniform sampler2D u_state;
uniform float u_L, u_N, u_dt, u_damp, u_visc;
uniform vec2 u_shift;
uniform int u_count;
uniform vec4 u_imp[16];
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 n = vec2(p) - 0.5 * u_N;
  vec2 k = n * (2.0 * PI / u_L);
  float kl = length(k);
  if (kl < 1e-6) { o = vec4(0.0); return; }
  vec4 s = texelFetch(u_state, p, 0);
  float sp = 2.0 * PI * fract(dot(n, u_shift / u_L));
  vec2 es = vec2(cos(sp), sin(sp));
  s = vec4(cmul(s.xy, es), cmul(s.zw, es));
  float w = sqrt(9.81 * kl + 7.4e-5 * kl * kl * kl), c = cos(w * u_dt), sn = sin(w * u_dt);
  vec2 h = s.xy * c + s.zw * (sn / w), v = s.zw * c - s.xy * (w * sn);
  float d = exp(-(u_damp + u_visc * kl * kl) * u_dt);
  h *= d; v *= d;
  float hp = 1.0 - exp(-kl * kl * 40.0);
  for (int i = 0; i < 16; i++) {
    if (i >= u_count) break;
    vec4 q = u_imp[i];
    float r2 = q.w * q.w;
    float a = q.z * PI * r2 / (u_L * u_L) * exp(-0.25 * kl * kl * r2) * hp;
    float ph = -2.0 * PI * fract(dot(n, q.xy / u_L));
    h += a * vec2(cos(ph), sin(ph));
  }
  o = vec4(h, v);
}`;
const FS_BUILD = V300 + CPLX + `
uniform sampler2D u_state;
uniform float u_L, u_N;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 k = (vec2(p) - 0.5 * u_N) * (2.0 * PI / u_L);
  vec2 H = texelFetch(u_state, p, 0).xy;
  o = vec4(H * (1.0 - k.x), imul(H) * k.y);
}`;
const FS_FINAL = V300 + `
uniform sampler2D u_in;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float s = ((p.x + p.y) & 1) == 0 ? 1.0 : -1.0;
  vec4 r = texelFetch(u_in, p, 0) * s;
  o = vec4(r.x, r.y, r.z, 1.0);
}`;

export class RippleField {
  constructor(kit, fft) {
    const { gl, program, tex2D, framebuffer } = kit, N = RIPPLE_N;
    this.kit = kit; this.fft = fft;
    this.evolve = program(VS_FULL, FS_EVOLVE); this.build = program(VS_FULL, FS_BUILD); this.final = program(VS_FULL, FS_FINAL);
    this.states = [tex2D(N, N, gl.RGBA32F), tex2D(N, N, gl.RGBA32F)];
    this.stateF = this.states.map(t => framebuffer([t]));
    this.sets = [[tex2D(N, N, gl.RGBA32F)], [tex2D(N, N, gl.RGBA32F)]];
    this.setF = this.sets.map(s => framebuffer(s));
    this.levels = Math.log2(N) + 1;
    this.tex = tex2D(N, N, gl.RGBA16F, { levels: this.levels, filter: gl.LINEAR });
    this.texF = framebuffer([this.tex]);
    this.cur = 0; this.origin = [0, 0]; this.active = false; this.last = -1e9; this.queue = []; this.shift = [0, 0];
    this.imp = new Float32Array(64);
    this.clear();
  }
  clear() {
    const gl = this.kit.gl;
    for (const f of [...this.stateF, this.texF]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); }
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.generateMipmap(gl.TEXTURE_2D);
  }
  add(x, z, amp, r) {
    if (Math.abs(x - this.origin[0]) > RIPPLE_L * 0.42 || Math.abs(z - this.origin[1]) > RIPPLE_L * 0.42) return;
    this.queue.push([x, z, amp, r]);
    if (this.queue.length > 64) this.queue.splice(0, this.queue.length - 64);
  }
  follow(x, z) {
    const dx = x - this.origin[0], dz = z - this.origin[1];
    if (Math.hypot(dx, dz) < 20) return;
    const sx = Math.round(dx / TEXEL) * TEXEL, sz = Math.round(dz / TEXEL) * TEXEL;
    this.origin = [this.origin[0] + sx, this.origin[1] + sz];
    if (Math.hypot(dx, dz) > RIPPLE_L * 0.45) { this.queue.length = 0; this.clear(); return; }
    this.shift[0] += sx; this.shift[1] += sz;
  }
  update(dt, now) {
    const { gl, bind, fullscreen } = this.kit, N = RIPPLE_N;
    const n = Math.min(16, this.queue.length);
    if (n) this.last = now;
    const was = this.active;
    this.active = now - this.last < 40;
    if (!this.active) { if (was) this.clear(); this.queue.length = 0; this.shift = [0, 0]; return; }
    for (let i = 0; i < n; i++) { const q = this.queue.shift(); this.imp.set([q[0] - this.origin[0] + RIPPLE_L / 2, q[1] - this.origin[1] + RIPPLE_L / 2, q[2], q[3]], i * 4); }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, N, N);
    let u = this.evolve.u;
    gl.useProgram(this.evolve.p);
    gl.uniform1i(u.u_state, 0); gl.uniform1f(u.u_L, RIPPLE_L); gl.uniform1f(u.u_N, N); gl.uniform1f(u.u_dt, dt);
    gl.uniform1f(u.u_damp, 0.07); gl.uniform1f(u.u_visc, 0.012); gl.uniform1i(u.u_count, n); gl.uniform4fv(u.u_imp, this.imp);
    gl.uniform2f(u.u_shift, this.shift[0], this.shift[1]); this.shift = [0, 0];
    bind(0, gl.TEXTURE_2D, this.states[this.cur]); gl.bindFramebuffer(gl.FRAMEBUFFER, this.stateF[1 - this.cur]); fullscreen();
    this.cur = 1 - this.cur;
    u = this.build.u;
    gl.useProgram(this.build.p); gl.uniform1i(u.u_state, 0); gl.uniform1f(u.u_L, RIPPLE_L); gl.uniform1f(u.u_N, N);
    bind(0, gl.TEXTURE_2D, this.states[this.cur]); gl.bindFramebuffer(gl.FRAMEBUFFER, this.setF[0]); fullscreen();
    this.fft.run(N, this.sets, this.setF, false);
    gl.useProgram(this.final.p); gl.uniform1i(this.final.u.u_in, 0);
    bind(0, gl.TEXTURE_2D, this.sets[0][0]); gl.bindFramebuffer(gl.FRAMEBUFFER, this.texF); fullscreen();
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.generateMipmap(gl.TEXTURE_2D);
  }
}
