// How water treats light, in one place so the seabed, the surface and the particles agree.
// Beer-Lambert absorption per colour channel: red dies in a few metres, green next, blue last,
// which is what carries a dive from turquoise shallows into black.

export const OPTICS = {
  extinction: [0.30, 0.066, 0.046],     // along a view path, per metre
  diffuse: [0.22, 0.050, 0.030],        // loss of daylight with depth, per metre
  scatter: [0.0036, 0.030, 0.052],      // colour of the water itself seen sideways, under full light
  surfaceBody: [0.0009, 0.0046, 0.0074], // Adrift's deep-water colour seen from above
};
export const transmit = (k, d) => k.map(c => Math.exp(-c * Math.max(0, d)));
// fraction of daylight (luminance) left at a depth; drives eye adaptation, snow and audio
export const daylight = depth => { const t = transmit(OPTICS.diffuse, depth); return 0.2 * t[0] + 0.7 * t[1] + 0.1 * t[2]; };

const v3 = a => `vec3(${a.join(', ')})`;
export const OPTICS_GLSL = `
const vec3 W_EXT = ${v3(OPTICS.extinction)};
const vec3 W_KD = ${v3(OPTICS.diffuse)};
const vec3 W_SCAT = ${v3(OPTICS.scatter)};
const vec3 W_BODY = ${v3(OPTICS.surfaceBody)};
uniform vec3 u_waterPlane;     // height of the sea at the camera, and its slope in x and z
uniform vec3 u_eye;
uniform float u_camDepth;      // positive under water
// height of the surface near the camera
float seaAt(vec2 xz) { return u_waterPlane.x + u_waterPlane.y * (xz.x - u_eye.x) + u_waterPlane.z * (xz.y - u_eye.z); }
// light scattered toward the eye by a long column of water, looking along dir from depth z
vec3 inscatter(vec3 dir, float z, vec3 daylightE) {
  float up = clamp(dir.y, -1.0, 1.0);
  float zz = max(z - up * 7.0, 0.0);
  return W_SCAT * daylightE * exp(-W_KD * zz) * (0.75 + 0.9 * max(up, 0.0) + 0.3 * min(up, 0.0));
}
// fog a colour seen from the (submerged) eye over 'd' metres of water
vec3 underwater(vec3 col, vec3 dir, float d, vec3 daylightE) {
  vec3 t = exp(-W_EXT * d);
  return col * t + inscatter(dir, u_camDepth, daylightE) * (1.0 - t);
}`;

// Adrift's tonemap
export const TONEMAP_GLSL = `
uniform float u_exposure;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 finish(vec3 c) {
  vec3 x = max(c, 0.0) * u_exposure;
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  vec3 h = x * (aces(vec3(l)).r / max(l, 1e-6));
  h /= max(1.0, max(h.r, max(h.g, h.b)));
  c = pow(mix(aces(x), h, 0.35), vec3(1.0 / 2.2));
  return c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}`;
