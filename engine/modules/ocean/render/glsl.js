// GLSL shared by more than one of the ocean shaders.

// distance to the nearest island shore (negative inland)
export const SHORE_GLSL = `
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
`;

// fades the ripple simulation out at the edges of the square it covers
export const RIPPLE_WIN_GLSL = `
float rWin(vec2 uv) { vec2 a = smoothstep(vec2(0.0), vec2(0.12), uv) * (1.0 - smoothstep(vec2(0.88), vec2(1.0), uv)); return a.x * a.y; }
`;
