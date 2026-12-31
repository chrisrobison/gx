// Scene, surface and post shaders of the full-quality ocean renderer.

import { V300 } from '../../../rendering/webgl2/gl.js';
import { SKY_GLSL } from './Atmosphere.js';
import { OPTICS_GLSL, TONEMAP_GLSL } from './WaterOptics.js';
import { DISP_GLSL } from './SpectralOcean.js';

// lighting inputs shared by everything drawn under or over the water
const LIGHT = `
uniform vec3 u_dayE;            // daylight falling on the sea
uniform float u_fog, u_out;
uniform vec3 u_fwd;
// is the lens, as seen by this pixel, under water?
float lensDepth(vec3 dir) { vec3 p = u_eye + dir * 0.13; return seaAt(p.xz) - p.y; }`;

// Terrain and objects. Same attributes and per-draw uniforms as the engine's lit program.
export const LIT_VS = V300 + `
in vec3 aP, aN, aC;
uniform mat4 uPV, uM;
uniform float uMode, uTime;
out vec3 vW, vN, vC;
void main() {
  vec4 w = uM * vec4(aP, 1.0);
  if (uMode > 5.5 && uMode < 6.5) {     // things that sway with the swell (kelp, seagrass)
    float h = max(aP.y, 0.0);
    w.x += sin(uTime * 0.9 + w.x * 0.21 + w.z * 0.13 + h * 0.45) * h * 0.09;
    w.z += cos(uTime * 0.7 + w.z * 0.17 + h * 0.35) * h * 0.06;
  }
  vW = w.xyz; vN = mat3(uM) * aN; vC = aC;
  gl_Position = uPV * w;
}`;
export const LIT_FS = V300 + SKY_GLSL + OPTICS_GLSL + TONEMAP_GLSL + LIGHT + `
uniform float uMode, uAlpha, uTime;
uniform vec3 uEmis;
uniform sampler2DArray u_deriv;
uniform vec4 u_L;
uniform vec3 u_torch, u_torchDir;
uniform float u_torchReach;      // 1 for a hand lamp; floodlights throw further
in vec3 vW, vN, vC;
out vec4 o;
// bright net of light on the sea floor: sunlight focused by the slopes of the surface above
float caustic(vec2 xz, float depth) {
  float e = 0.35, lap = 0.0;
  for (int c = 2; c < 4; c++) {
    float L = u_L[c], lod = c == 2 ? 1.0 : 0.0;
    vec2 p = xz / L; float d = e / L;
    lap += textureLod(u_deriv, vec3(p + vec2(d, 0.0), float(c)), lod).x - textureLod(u_deriv, vec3(p - vec2(d, 0.0), float(c)), lod).x
         + textureLod(u_deriv, vec3(p + vec2(0.0, d), float(c)), lod).y - textureLod(u_deriv, vec3(p - vec2(0.0, d), float(c)), lod).y;
  }
  lap /= 2.0 * e;
  float focus = 1.0 / max(abs(1.0 + lap * min(depth, 6.0) * 0.55), 0.22);
  return clamp(focus, 0.45, 2.1);
}
void main() {
  vec3 toEye = u_eye - vW; float dist = length(toEye); vec3 V = toEye / max(dist, 1e-4);
  vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  vec3 alb = vC;
  if (uMode > 0.5 && uMode < 1.5) {     // ground: break up the vertex colours
    float near = clamp(1.0 - dist / 90.0, 0.0, 1.0);
    alb *= 0.72 + 0.56 * vnoise(vW.xz * 0.055 + 3.0);    // broad patches of rubble and pale sand
    alb *= 0.8 + 0.4 * vnoise(vW.xz * 0.23) * (1.0 - near) + near * (0.28 * vnoise(vW.xz * 0.9) + 0.22 * vnoise(vW.xz * 3.7 + 7.0));
  }
  alb = pow(max(alb, 0.0), vec3(2.0));  // vertex colours are authored in display space
  float farK = clamp(dist / 80.0, 0.0, 1.0);
  float depth = mix(seaAt(vW.xz), 0.0, farK) - vW.y;
  vec3 sun = u_sunE, moon = u_moonE;
  vec3 amb = textureLod(u_sky, normalize(vec3(N.x, abs(N.y) + 0.08, N.z)), 4.0).rgb * (N.y < 0.0 ? 0.4 : 1.0);
  vec3 L = u_sunDir;
  if (depth > 0.0) {
    vec3 att = exp(-W_KD * depth);
    L = -refract(-u_sunDir, vec3(0.0, 1.0, 0.0), 0.75);
    float k = exp(-depth / 11.0) * smoothstep(0.0, 0.6, depth);
    float ca = mix(1.0, caustic(vW.xz + L.xz / max(L.y, 0.3) * depth, depth), k * clamp(1.0 - dist / 70.0, 0.0, 1.0) * clamp(N.y * 1.4, 0.0, 1.0));
    sun *= att * ca; moon *= att;
    amb = (amb * 0.6 + u_dayE * 0.1 * (0.65 + 0.35 * N.y)) * att + vec3(0.00012, 0.0003, 0.0006);
  }
  vec3 light = (sun * max(dot(N, L), 0.0) + moon * max(dot(N, u_moonDir), 0.0)) / 3.14159 + amb;
  // a lamp held at the eye
  if (u_torch.x + u_torch.y + u_torch.z > 0.0) {
    float spot = smoothstep(0.72, 0.94, dot(-V, u_torchDir));
    float far = dist / max(u_torchReach, 1.0);
    light += u_torch * spot * max(dot(N, V), 0.15) / (1.0 + far * far * 0.025) * exp(-W_EXT * far);
  }
  vec3 col = alb * light + uEmis * (2.0 / max(u_exposure, 0.4));
  if (uMode > 2.5 && uMode < 3.5) col = alb * 1.2 + uEmis * 2.0;
  if (uMode > 3.5 && uMode < 4.5) col = mix(col, horizonSky(reflect(-V, N)), pow(1.0 - max(dot(N, V), 0.0), 3.0));
  vec3 dir = -V;
  float lens = lensDepth(dir);
  if (lens > 0.0) {
    float below = seaAt(vW.xz) - vW.y;
    float d = below > 0.0 ? dist : dist * lens / max(lens - below, 1e-3);
    col = underwater(col, dir, d, u_dayE);
  } else if (depth <= 0.0) col = mix(col, horizonSky(dir), 1.0 - exp(-dist * u_fog));
  o = vec4(u_out > 0.5 ? finish(col) : col, uAlpha);
}`;

// Fill pixels nothing was drawn on with sky or open water, and tonemap the scene.
export const COMPOSITE_FS = V300 + SKY_GLSL + OPTICS_GLSL + TONEMAP_GLSL + LIGHT + `
uniform sampler2D u_scene, u_sceneDepth;
uniform mat4 u_invVP;
uniform vec3 u_cel0, u_cel1, u_cel2;
uniform vec4 u_bstar[24];
uniform float u_night;
in vec2 v_uv;
out vec4 o;
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 starField(vec3 rd) {
  vec3 p = vec3(dot(u_cel0, rd), dot(u_cel1, rd), dot(u_cel2, rd)) * 150.0, i = floor(p), f = fract(p) - 0.5;
  float h = hash13(i);
  if (h < 0.982) return vec3(0.0);
  vec3 off = (vec3(hash13(i + 7.1), hash13(i + 3.3), hash13(i + 5.9)) - 0.5) * 0.6;
  float d = length(f - off), b = (h - 0.982) / 0.018;
  return mix(vec3(1.0, 0.82, 0.65), vec3(0.75, 0.85, 1.0), hash13(i + 1.7)) * (b * b * 0.5 + 0.02) * exp(-d * d * 90.0);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float z = texelFetch(u_sceneDepth, p, 0).x;
  gl_FragDepth = z;
  // the scene was cleared to nothing, so its colour is premultiplied by coverage
  vec4 scene = texelFetch(u_scene, p, 0);
  if (scene.a > 0.999) { o = vec4(finish(scene.rgb), 1.0); return; }
  vec4 w = u_invVP * vec4(v_uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 rd = normalize(w.xyz / w.w - u_eye);
  vec3 col;
  if (lensDepth(rd) > 0.0) col = inscatter(rd, max(u_camDepth, 0.0), u_dayE);
  else if (rd.y >= 0.0) {
    col = skyColor(rd, 6);
    if (u_night > 0.0) {
      vec3 st = starField(rd) * 0.25;
      for (int i = 0; i < 24; i++) { vec4 s = u_bstar[i]; float e = 1.0 - dot(rd, s.xyz); st += vec3(0.95, 0.95, 1.0) * s.w * (exp(-e * 2.5e5) * 0.6 + exp(-e * 2.0e4) * 0.02); }
      col += st * u_night * smoothstep(0.0, 0.12, rd.y) * (1.0 - clouds(rd, 4).a);
    }
  } else col = mix(W_BODY * u_dayE, horizonSky(rd), 0.75);
  o = vec4(finish(scene.rgb + (1.0 - scene.a) * col), 1.0);
}`;

export const OCEAN_VS = V300 + DISP_GLSL + `
layout(location = 0) in vec2 a_pos;
uniform vec2 u_center;
uniform mat4 uPV;
uniform float u_ang;
out vec3 v_world;
out vec2 v_xz;
out float v_h;
void main() {
  vec2 xz = u_center + a_pos;
  vec3 d = oceanDisp(xz, max(length(a_pos) * u_ang, 0.02));
  vec3 wp = vec3(xz.x, 0.0, xz.y) + d;
  v_world = wp; v_xz = xz; v_h = d.y;
  gl_Position = uPV * vec4(wp, 1.0);
}`;

// Adrift's surface shading, with the sea floor seen through it from above, and Snell's window
// and total internal reflection seen from below.
export const OCEAN_FS = V300 + SKY_GLSL + OPTICS_GLSL + TONEMAP_GLSL + LIGHT + `
uniform vec4 u_isl[8];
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
uniform sampler2DArray u_deriv, u_var, u_turb;
uniform sampler2D u_ripple, u_scene, u_sceneDepth;
uniform vec4 u_L;
uniform vec2 u_rO, u_res;
uniform float u_rL;
uniform float u_foam, u_baseVar, u_hs, u_time;
uniform mat4 u_invVP;
in vec3 v_world;
in vec2 v_xz;
in float v_h;
out vec4 o;
const float PI = 3.141592653589793;
float rWin(vec2 uv) { vec2 a = smoothstep(vec2(0.0), vec2(0.12), uv) * (1.0 - smoothstep(vec2(0.88), vec2(1.0), uv)); return a.x * a.y; }
float Lambda(float c, float s2) { float v = c / sqrt(max(1.0 - c * c, 1e-6) * 2.0 * s2); return exp(-v * v) / (2.0 * v * 1.7724539); }
float sunSpec(vec3 L, vec3 V, vec3 N, float s2) {
  vec3 H = normalize(L + V);
  float zH = max(dot(H, N), 1e-3), zL = max(dot(L, N), 0.01), zV = max(dot(V, N), 0.01), zH2 = zH * zH;
  float p = exp(-0.5 * ((1.0 - zH2) / zH2) / s2) / (2.0 * PI * s2);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  return F * p / (1.0 + Lambda(zL, s2) + Lambda(zV, s2)) / (4.0 * zV * zH2 * zH2);
}
vec3 sceneWorld(vec2 uv, out float z) {
  z = texture(u_sceneDepth, uv).x;
  vec4 w = u_invVP * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  return w.xyz / w.w;
}
void main() {
  vec3 toCam = u_eye - v_world;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 sl = vec2(0.0), jj = vec2(0.0), vr = vec2(0.0);
  float tb = 0.0, sd = shoreDist(v_xz), sh = 1.0 - smoothstep(-6.0, 45.0, sd);
  for (int c = 0; c < 4; c++) {
    vec3 uvw = vec3(v_xz / u_L[c], float(c));
    vec4 d = texture(u_deriv, uvw), q = texture(u_var, uvw);
    sl += d.xy; jj += d.zw;
    vr += max(q.xy - d.xy * d.xy, vec2(0.0));
    tb += texture(u_turb, uvw).x - 1.0;
  }
  float damp = mix(1.0, 0.3, sh);
  sl *= damp; jj *= damp; tb *= damp;
  vec2 ruv = (v_xz - u_rO) / u_rL + 0.5;
  float rw = rWin(ruv);
  if (rw > 0.0) sl += texture(u_ripple, ruv).yz * rw;
  vec2 slope = sl / max(1.0 + jj, vec2(0.3));
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float s2 = 0.5 * (vr.x + vr.y) * damp + u_baseVar;
  vec3 amb = skyAmb();
  vec2 uv = gl_FragCoord.xy / u_res;
  float fc = clamp((-tb - (0.85 - 0.33 * u_foam)) * 2.5, 0.0, 1.0) * step(0.01, u_foam);
  float surf = (1.0 - smoothstep(0.0, 9.0, sd)) * smoothstep(0.3, 0.95, 0.5 + 0.5 * sin(sd * 0.8 - u_time * 1.3 + vnoise(v_xz * 0.12) * 6.0));
  fc = max(fc, surf * 0.8 + (1.0 - smoothstep(-1.0, 1.5, sd)) * 0.6);
  float pat = 0.0;
  if (fc > 0.0) {
    float fn = vnoise(v_xz * 1.3) * 0.5 + vnoise(v_xz * 3.7 + 11.0) * 0.3 + vnoise(v_xz * 9.1 + 3.0) * 0.2;
    pat = mix(fc, smoothstep(0.6 - 0.5 * fc, 0.8 - 0.35 * fc, fn) * fc, clamp(1.0 - dist / 500.0, 0.0, 1.0));
  }
  vec3 col;
  if (lensDepth(-V) > 0.0) {
    // from below: the whole sky is squeezed into Snell's window; outside it the surface mirrors the deep
    vec3 I = -V;
    vec3 Nb = normalize(vec3(-slope.x * 1.2, 1.0, -slope.y * 1.2));
    vec3 T = refract(I, -Nb, 1.333);
    float F = 1.0;
    if (dot(T, T) > 0.0) F = 0.02 + 0.98 * pow(1.0 - clamp(dot(T, Nb), 0.0, 1.0), 5.0);
    vec3 R = reflect(I, -Nb); R.y = -abs(R.y);
    vec3 mirror = underwater(inscatter(R, max(u_camDepth, 0.0) * 0.5, u_dayE) * 0.7, I, dist, u_dayE);
    vec3 through = mirror;
    if (F < 1.0) {
      float z; vec2 uvr = uv + Nb.xz * 0.035;
      vec3 q = sceneWorld(uvr, z);
      if (z < 1.0 && q.y > seaAt(q.xz) - 0.2 && length(q - u_eye) > dist) through = texture(u_scene, uvr).rgb;
      else {
        T.y = max(T.y, 0.001);
        through = underwater(skyColor(normalize(T), 4) * 0.9, I, dist, u_dayE);
      }
    }
    col = mix(through, mirror, F);
    col = mix(col, underwater((u_sunE * 0.12 + amb) * 0.8, I, dist, u_dayE), pat * 0.6);
  } else {
    float NV = dot(N, V);
    if (NV < 0.05) { N = normalize(N + V * (0.05 - NV)); NV = dot(N, V); }
    float F = 0.02 + 0.98 * pow(1.0 - clamp(NV, 0.0, 1.0), 5.0);
    vec3 R = reflect(-V, N); R.y = abs(R.y);
    vec3 refl = textureLod(u_sky, R, clamp(log2(sqrt(s2) / 0.016), 0.0, 5.0)).rgb;
    vec4 cl = clouds(R, 3);
    refl = mix(refl, cl.rgb, cl.a * 0.9);
    vec3 L = u_sunDir;
    vec3 spec = u_sunE * sunSpec(L, V, N, s2) + u_moonE * sunSpec(u_moonDir, V, N, s2);
    vec3 Ed = u_sunE * max(L.y, 0.0) + u_moonE * max(u_moonDir.y, 0.0) + amb * PI;
    // what lies under this pixel, bent by the surface
    float z0; vec3 q0 = sceneWorld(uv, z0);
    float thick = z0 < 1.0 ? length(q0 - v_world) : 400.0;
    float z; vec2 uvr = uv + N.xz * 0.05 * clamp(thick * 0.25, 0.0, 1.0) / (1.0 + dist * 0.04);
    vec3 q = sceneWorld(uvr, z);
    if (z < 1.0 && length(q - u_eye) < dist) { uvr = uv; q = q0; z = z0; }
    float len = z < 1.0 ? length(q - v_world) : 400.0;
    vec3 tr = exp(-W_EXT * len * 0.85);
    vec3 bed = z < 1.0 ? texture(u_scene, uvr).rgb : vec3(0.0);
    vec3 deep = mix(W_BODY, vec3(0.006, 0.032, 0.03), sh * sh) * Ed;
    vec3 body = bed * tr + deep * (1.0 - tr);
    float hh = max(v_h / max(u_hs, 0.3) + 0.2, 0.0);
    float k1 = hh * pow(max(dot(L, -V), 0.0), 4.0) * pow(0.5 - 0.5 * dot(L, N), 3.0);
    col = F * refl + spec + (1.0 - F) * (body + vec3(0.004, 0.03, 0.024) * u_sunE * k1);
    if (fc > 0.0) {
      vec3 fcol = vec3(0.9) * ((u_sunE * max(dot(N, L), 0.0) + u_moonE * max(dot(N, u_moonDir), 0.0)) / PI + amb);
      col = mix(col, fcol, pat * smoothstep(0.02, 0.25, len));
    }
    col = mix(col, horizonSky(-V), 1.0 - exp(-dist * u_fog));
  }
  o = vec4(finish(col), 1.0);
}`;

export const POINTS_VS = V300 + `
in vec3 aP; in float aS; in vec4 aC;
uniform mat4 uPV; uniform float uH;
out vec4 vC; out vec3 vW;
void main() { gl_Position = uPV * vec4(aP, 1.0); gl_PointSize = clamp(aS * uH / max(gl_Position.w, 0.05), 1.0, 256.0); vC = aC; vW = aP; }`;
export const POINTS_FS = V300 + SKY_GLSL + OPTICS_GLSL + TONEMAP_GLSL + LIGHT + `
uniform float u_glow;
uniform vec3 u_ptLight;
in vec4 vC; in vec3 vW;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p), a = smoothstep(1.0, 0.15, r);
  if (a < 0.01) discard;
  vec3 col = vC.rgb;
  if (u_glow < 0.5) {
    col = col * col * u_ptLight;
    vec3 v = vW - u_eye; float d = length(v); vec3 dir = v / max(d, 1e-4);
    if (lensDepth(dir) > 0.0) col = underwater(col, dir, d, u_dayE);
    col = finish(col);
  }
  o = vec4(col, vC.a * a);
}`;

// Volumetric shafts: march the view ray and gather sunlight focused by the surface above it.
export const SHAFTS_FS = V300 + SKY_GLSL + OPTICS_GLSL + TONEMAP_GLSL + LIGHT + `
uniform sampler2D u_sceneDepth;
uniform sampler2DArray u_deriv;
uniform vec4 u_L;
uniform mat4 u_invVP;
in vec2 v_uv;
out vec4 o;
void main() {
  float z = texture(u_sceneDepth, v_uv).x;
  vec4 w = u_invVP * vec4(v_uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  vec3 q = w.xyz / w.w - u_eye;
  float far = min(length(q), 28.0);
  vec3 rd = normalize(q);
  if (lensDepth(rd) <= 0.0) discard;
  vec3 L = -refract(-u_sunDir, vec3(0.0, 1.0, 0.0), 0.75);
  float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float step_ = far / 18.0;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    float t = (float(i) + jitter) * step_;
    vec3 s = u_eye + rd * t;
    float depth = seaAt(s.xz) - s.y;
    if (depth <= 0.0) continue;
    vec2 at = s.xz + L.xz / max(L.y, 0.3) * depth;
    vec2 sl = textureLod(u_deriv, vec3(at / u_L.y, 1.0), 3.0).xy * 1.6 + textureLod(u_deriv, vec3(at / u_L.z, 2.0), 3.0).xy;
    float beam = pow(clamp(0.45 + sl.x * 3.2 + sl.y * 2.1, 0.0, 1.0), 4.0);
    acc += beam * exp(-W_KD * depth - W_EXT * t) * step_;
  }
  vec3 col = acc * u_sunE * W_SCAT * max(u_sunDir.y, 0.0) * 0.55;
  o = vec4(1.0 - exp(-col * u_exposure), 1.0);
}`;
