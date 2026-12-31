// GPU Stockham FFT over RGBA32F textures (two complex numbers per texel), from Adrift.
// `two` transforms a pair of targets in one pass (multiple render targets).

import { V300, VS_FULL } from './gl.js';

// complex arithmetic on vec2, for any shader working with the spectrum
export const CPLX_GLSL = `
const float PI = 3.141592653589793;
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 imul(vec2 a) { return vec2(-a.y, a.x); }
`;

const BODY = two => V300 + (two ? '#define TWO\n' : '') + CPLX_GLSL + `
uniform sampler2D u_in0;
#ifdef TWO
uniform sampler2D u_in1;
#endif
uniform int u_N, u_sub, u_horiz;
layout(location = 0) out vec4 o0;
#ifdef TWO
layout(location = 1) out vec4 o1;
#endif
vec4 bfly(vec4 a, vec4 b, vec2 w) { return vec4(a.xy + cmul(w, b.xy), a.zw + cmul(w, b.zw)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int idx = u_horiz == 1 ? p.x : p.y;
  int hs = u_sub >> 1;
  int ev = (idx / u_sub) * hs + (idx % hs);
  int od = ev + (u_N >> 1);
  ivec2 pe = u_horiz == 1 ? ivec2(ev, p.y) : ivec2(p.x, ev);
  ivec2 po = u_horiz == 1 ? ivec2(od, p.y) : ivec2(p.x, od);
  float ang = 2.0 * PI * float(idx % u_sub) / float(u_sub);
  vec2 w = vec2(cos(ang), sin(ang));
  o0 = bfly(texelFetch(u_in0, pe, 0), texelFetch(u_in0, po, 0), w);
#ifdef TWO
  o1 = bfly(texelFetch(u_in1, pe, 0), texelFetch(u_in1, po, 0), w);
#endif
}`;

export class FFT {
  constructor(kit) {
    this.kit = kit;
    this.one = kit.program(VS_FULL, BODY(false));
    this.two = kit.program(VS_FULL, BODY(true));
  }
  // sets[0] holds the input; the result is written back to sets[0] (2 log2 N passes)
  run(size, sets, fbos, two) {
    const { gl, bind, fullscreen } = this.kit, prog = two ? this.two : this.one, logn = Math.log2(size);
    gl.useProgram(prog.p);
    gl.uniform1i(prog.u.u_N, size); gl.uniform1i(prog.u.u_in0, 0); gl.uniform1i(prog.u.u_in1, 1);
    let cur = 0;
    for (const horiz of [1, 0]) {
      gl.uniform1i(prog.u.u_horiz, horiz);
      for (let s = 0; s < logn; s++) {
        gl.uniform1i(prog.u.u_sub, 2 << s);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[1 - cur]);
        sets[cur].forEach((t, i) => bind(i, gl.TEXTURE_2D, t));
        fullscreen();
        cur = 1 - cur;
      }
    }
  }
}
