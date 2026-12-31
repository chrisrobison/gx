// Procedural sky: Adrift's single-scattering atmosphere rendered into a small cubemap (one
// face a frame), plus the sun, moon, stars and clouds added wherever the sky is looked up.

import { V300, VS_FULL } from '../../../rendering/webgl2/gl.js';
import { STARS, celestial } from '../sim/Celestial.js';

export const SKY_SIZE = 96;

const FS_CUBE = V300 + `
in vec2 v_uv; out vec4 o;
uniform int u_face; uniform vec3 u_sunDir;
const float PI = 3.141592653589793;
const float RP = 6371e3, RA = 6471e3, HR = 8000.0, HM = 1200.0, GM = 0.76, ISUN = 20.0;
const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const vec3 BO = vec3(0.65e-6, 1.881e-6, 0.085e-6);
const float BM = 21e-6;
vec2 rsi(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd), c = dot(ro, ro) - r * r, d = b * b - c;
  if (d < 0.0) return vec2(1e9, -1e9);
  d = sqrt(d); return vec2(-b - d, -b + d);
}
vec3 atmo(vec3 rd, vec3 sd) {
  vec3 ro = vec3(0.0, RP + 2.0, 0.0);
  float tmax = rsi(ro, rd, RA).y, mu = dot(rd, sd);
  float pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu), g2 = GM * GM;
  float pm = 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * GM * mu, 1.5));
  vec3 sr = vec3(0.0), sm = vec3(0.0); float odr = 0.0, odm = 0.0;
  const int NS = 20, NL = 6;
  for (int i = 0; i < NS; i++) {
    float f0 = float(i) / float(NS), f1 = float(i + 1) / float(NS);
    float t0 = tmax * f0 * f0, t1 = tmax * f1 * f1, ds = t1 - t0;
    vec3 pos = ro + rd * (0.5 * (t0 + t1));
    float h = length(pos) - RP, hr = exp(-h / HR) * ds, hm = exp(-h / HM) * ds;
    odr += hr; odm += hm;
    // in the planet's shadow only if the ray to the sun really hits it: a miss reports x > y
    vec2 ground = rsi(pos, sd, RP);
    if (ground.x <= ground.y && ground.x > 0.0) continue;
    float dl = rsi(pos, sd, RA).y / float(NL), lr = 0.0, lm = 0.0;
    for (int j = 0; j < NL; j++) { float hl = length(pos + sd * (dl * (float(j) + 0.5))) - RP; lr += exp(-hl / HR) * dl; lm += exp(-hl / HM) * dl; }
    vec3 att = exp(-((BR + BO) * (odr + lr) + BM * 1.1 * (odm + lm)));
    sr += hr * att; sm += hm * att;
  }
  return ISUN * (sr * BR * pr + sm * BM * pm);
}
vec3 faceDir(int f, vec2 uv) {
  vec2 c = uv * 2.0 - 1.0;
  if (f == 0) return vec3(1.0, -c.y, -c.x);
  if (f == 1) return vec3(-1.0, -c.y, c.x);
  if (f == 2) return vec3(c.x, 1.0, c.y);
  if (f == 3) return vec3(c.x, -1.0, -c.y);
  if (f == 4) return vec3(c.x, -c.y, 1.0);
  return vec3(-c.x, -c.y, -1.0);
}
void main() {
  vec3 d = normalize(faceDir(u_face, v_uv));
  d = normalize(vec3(d.x, max(d.y, 0.0) + 0.002, d.z));
  o = vec4(atmo(d, u_sunDir) + vec3(0.0004, 0.0008, 0.0019) * (1.0 + 1.6 * (1.0 - d.y)), 1.0);
}`;

// GLSL shared by every shader that looks at the sky
export const SKY_GLSL = `
uniform samplerCube u_sky;
uniform vec3 u_sunDir, u_sunE, u_moonDir, u_moonE;
uniform float u_cloud;
uniform vec2 u_cloudOff;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 7; i++) { if (i >= oct) break; s += a * vnoise(p); p = m * p + vec2(3.7, 1.3); a *= 0.5; }
  return s;
}
vec3 skyAmb() { return textureLod(u_sky, vec3(0.0, 1.0, 0.0), 6.0).rgb; }
vec3 horizonSky(vec3 d) { return textureLod(u_sky, normalize(vec3(d.x, 0.03, d.z)), 1.0).rgb; }
vec4 clouds(vec3 rd, int oct) {
  if (u_cloud < 0.01 || rd.y < 0.012) return vec4(0.0);
  float t = 1.0 / rd.y;
  vec2 p = rd.xz * t * 4.0 + u_cloudOff;
  float n = fbm(p, oct), cov = mix(0.74, 0.24, u_cloud), d = smoothstep(cov, cov + 0.2, n);
  if (d <= 0.0) return vec4(0.0);
  float n2 = fbm(p + u_sunDir.xz * 0.45, oct > 4 ? 4 : oct);
  float lit = clamp(0.55 + (n - n2) * 3.5, 0.0, 1.0), thick = smoothstep(cov, cov + 0.42, n) * (0.6 + 0.4 * u_cloud);
  float fwd = pow(max(dot(rd, u_sunDir), 0.0), 8.0);
  vec3 col = u_sunE * (0.016 + 0.03 * lit + 0.06 * fwd * (1.0 - thick)) * (1.0 - 0.65 * thick)
           + u_moonE * (0.02 + 0.04 * lit) * (1.0 - 0.5 * thick) + skyAmb() * (1.15 - 0.6 * thick);
  col = mix(horizonSky(rd), col, exp(-t * 0.05));
  return vec4(col, d * smoothstep(0.012, 0.09, rd.y));
}
// sky radiance along an upward ray, with sun and moon discs
vec3 skyColor(vec3 rd, int oct) {
  vec3 col = texture(u_sky, rd).rgb;
  float cs = dot(rd, u_sunDir);
  col += u_sunE * (smoothstep(0.99996, 0.99998, cs) * 1500.0 + pow(max(cs, 0.0), 1800.0) * 0.8 + pow(max(cs, 0.0), 90.0) * 0.015);
  float cm = dot(rd, u_moonDir);
  col += u_moonE * (smoothstep(0.99994, 0.99996, cm) * 400.0 + pow(max(cm, 0.0), 300.0) * 0.06);
  vec4 cl = clouds(rd, oct);
  return mix(col, cl.rgb, cl.a);
}`;

export class Atmosphere {
  constructor(kit) {
    const { gl, framebuffer, program } = kit;
    this.kit = kit; this.prog = program(VS_FULL, FS_CUBE);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.tex);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 7, gl.RGBA16F, SKY_SIZE, SKY_SIZE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.fbos = [0, 1, 2, 3, 4, 5].map(face => framebuffer([{ tex: this.tex, face }]));
    this.face = 0; this.dirty = 6; this.last = null;
    this.stars = new Float32Array(STARS.length * 4);
  }
  // hour angle H: rotate the bright stars
  placeStars(H) { STARS.forEach(([ra, dec, b], i) => { const d = celestial(H - ra * Math.PI / 12, dec * Math.PI / 180); this.stars.set([d[0], d[1], d[2], b], i * 4); }); }
  update(sun) {
    const { gl, fullscreen } = this.kit;
    const first = !this.last, moved = first || Math.abs(sun[0] - this.last[0]) + Math.abs(sun[1] - this.last[1]) + Math.abs(sun[2] - this.last[2]) > 0.002;
    if (moved) { this.dirty = 6; this.last = [...sun]; }
    if (!this.dirty) return;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, SKY_SIZE, SKY_SIZE);
    gl.useProgram(this.prog.p); gl.uniform3fv(this.prog.u.u_sunDir, sun);
    const n = first ? 6 : 1;
    for (let i = 0; i < n; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[this.face]); gl.uniform1i(this.prog.u.u_face, this.face); fullscreen();
      this.face = (this.face + 1) % 6;
    }
    this.dirty = Math.max(0, this.dirty - n);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }
}
