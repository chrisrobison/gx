// GPU-based displacement and orientation of floating things: a small pass samples the same
// displacement textures the surface is drawn from, and the result is read back without
// stalling (pixel buffer + fence), a frame or two late. Presentation only: the simulation
// never sees these numbers.

import { V300, VS_FULL } from '../../../rendering/webgl2/gl.js';
import { DISP_GLSL } from './SpectralOcean.js';

export const MAX_FLOATS = 8;
const FS = V300 + DISP_GLSL + `
uniform vec4 u_obj[${MAX_FLOATS}];    // x, z, sample span, tilt factor
out vec4 o;
void main() {
  int x = int(gl_FragCoord.x);
  vec4 q = u_obj[x / 2];
  float e = q.z;
  if ((x & 1) == 0) {
    // the surface above (x, z) may come from elsewhere because waves are choppy: step back once
    vec2 p = q.xy - oceanDisp(q.xy, e).xz;
    vec3 d = oceanDisp(p, e);
    o = vec4(p.x + d.x - q.x, d.y, p.y + d.z - q.y, 1.0);
    return;
  }
  vec3 px = oceanDisp(q.xy + vec2(e, 0.0), e) - oceanDisp(q.xy - vec2(e, 0.0), e) + vec3(2.0 * e, 0.0, 0.0);
  vec3 pz = oceanDisp(q.xy + vec2(0.0, e), e) - oceanDisp(q.xy - vec2(0.0, e), e) + vec3(0.0, 0.0, 2.0 * e);
  o = vec4(normalize(mix(vec3(0.0, 1.0, 0.0), normalize(cross(pz, px)), q.w)), 1.0);
}`;

export class FloatingObjects {
  constructor(kit, setDisp) {
    const { gl, program, tex2D, framebuffer } = kit;
    this.kit = kit; this.setDisp = setDisp; this.prog = program(VS_FULL, FS);
    this.tex = tex2D(MAX_FLOATS * 2, 1, gl.RGBA32F);
    this.fbo = framebuffer([this.tex]);
    this.pbo = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, MAX_FLOATS * 32, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.req = new Float32Array(MAX_FLOATS * 4); this.out = new Float32Array(MAX_FLOATS * 8);
    this.ids = []; this.sent = []; this.sync = null; this.results = new Map();
  }
  // request a sample for this frame
  want(id, x, z, span = 1, tilt = 1) {
    let i = this.ids.indexOf(id);
    if (i < 0) { i = this.ids.length; if (i >= MAX_FLOATS) return; this.ids.push(id); }
    this.req.set([x, z, Math.max(0.3, span / 2), tilt], i * 4);
  }
  // { height, up: [x, y, z] } from the last readback, or null
  get(id) { return this.results.get(id) || null; }
  update() {
    const { gl, fullscreen } = this.kit;
    if (this.sync) {
      if (gl.getSyncParameter(this.sync, gl.SYNC_STATUS) !== gl.SIGNALED) { this.ids.length = 0; return; }
      gl.deleteSync(this.sync); this.sync = null;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.sent.forEach((id, i) => {
        const o = this.out.subarray(i * 8, i * 8 + 8);
        if (Number.isFinite(o[1])) this.results.set(id, { height: o[1], up: [o[4], o[5], o[6]] });
      });
    }
    if (!this.ids.length) return;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, MAX_FLOATS * 2, 1);
    gl.useProgram(this.prog.p);
    this.setDisp(this.prog);
    gl.uniform4fv(this.prog.u.u_obj, this.req);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); fullscreen();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.readPixels(0, 0, MAX_FLOATS * 2, 1, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.sent = this.ids; this.ids = [];
    gl.flush();
  }
}
