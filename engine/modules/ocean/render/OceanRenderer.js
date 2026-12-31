// The full-quality ocean renderer. A view drives it through a small interface, which
// LiteOceanRenderer also implements:
//   setSea(state)    weather spectrum, clock, islands, lamp: once per frame, before begin()
//   begin(cam, time) simulate the water and sky, then target the scene buffer
//   draw(...)        terrain and objects (the engine's usual calls)
//   water()          composite the scene, draw the surface over it
//   shafts()         light shafts, after everything else
//   floats           want(id, x, z, span, tilt) / get(id): where the drawn surface is
//   splash(x, z, amplitude, radius)
//   celestial, camDepth, detail: what a view may read

import { Renderer2, invert4 } from '../../../rendering/webgl2/Renderer.js';
import { VS_FULL } from '../../../rendering/webgl2/gl.js';
import { FFT } from '../../../rendering/webgl2/FFT.js';
import { M4 } from '../../../rendering/Geometry.js';
import { CASCADES } from '../sim/WaveSpectrum.js';
import { skyState, zenithLum } from '../sim/Celestial.js';
import { SpectralOcean } from './SpectralOcean.js';
import { RippleField, RIPPLE_L, RIPPLE_N } from './RippleField.js';
import { Atmosphere } from './Atmosphere.js';
import { FloatingObjects } from './FloatingObjects.js';
import { daylight } from './WaterOptics.js';
import { LIT_VS, LIT_FS, COMPOSITE_FS, OCEAN_VS, OCEAN_FS, POINTS_VS, POINTS_FS, SHAFTS_FS } from './shaders.js';

const NEAR = 0.12, FAR = 60000;

// samples usable for the float scene buffer: the general MAX_SAMPLES does not promise any for RGBA16F
export function msaaSamples(gl, wanted) {
  const most = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)?.[0] ?? 0;
  return Math.min(wanted, most(gl.RGBA16F), most(gl.DEPTH_COMPONENT24));
}

export class OceanRenderer extends Renderer2 {
  constructor(canvas, pres, quality) {
    super(canvas, pres);
    const gl = this.gl, kit = this.kit;
    this.quality = { fft: 256, meshSegments: 232, samples: 4, shafts: true, ...quality };
    this.tier = 'full';
    // how much of the world a view should draw for this renderer
    this.detail = { props: under => under ? 75 : 130, sway: true, life: 55, terrain: 1 };
    this.fftPass = new FFT(kit);
    this.ocean = new SpectralOcean(kit, this.fftPass, { size: this.quality.fft, segments: this.quality.meshSegments });
    this.ripples = new RippleField(kit, this.fftPass);
    this.sky2 = new Atmosphere(kit);
    this.floats = new FloatingObjects(kit, p => this.setDisp(p));
    this.quality.samples = msaaSamples(gl, this.quality.samples);
    this.sea = null; this.targets = null; this.out = 1; this.clock = null;
    this.islands = new Float32Array(32);
    this.celestial = skyState(9); this.celKey = null; this.exposure = 1;
    this.waterPlane = [0, 0, 0]; this.camDepth = -1; this.fwd = [0, 0, -1];
    this.cloudOff = [0, 0];
    this.stats = { passes: 0 };
    // made now, not at the first frame, so a failure reaches install()'s fallback
    this.resize(); this.ensureTargets();
  }
  createPrograms() {
    const { program } = this.kit;
    this.lit = program(LIT_VS, LIT_FS);
    this.pts = program(POINTS_VS, POINTS_FS);
    this.composite = program(VS_FULL, COMPOSITE_FS);
    this.surface = program(OCEAN_VS, OCEAN_FS);
    this.shaftProg = program(VS_FULL, SHAFTS_FS);
  }

  setSea(s) {
    const first = !this.sea;
    this.sea = s;
    this.islands.fill(0); (s.islands || []).slice(0, 8).forEach((I, i) => this.islands.set([I.x, I.z, I.R, I.seed ?? 3], i * 4));
    if (first || s.weatherKey !== this.weatherKey) { if (first) this.ocean.set(s.spectrum); else this.ocean.queue(s.spectrum); this.weatherKey = s.weatherKey; }
  }
  release() { super.release(); this.sea = null; this.clock = null; this.celKey = null; }
  splash(x, z, amp, r) { this.ripples.add(x, z, amp, r); }

  // --- render targets ---
  ensureTargets() {
    const W = this.W, H = this.H, old = this.targets;
    if (old && old.W === W && old.H === H) return;
    let next = this.makeTargets(W, H, this.quality.samples);
    if (!next && this.quality.samples > 1) { this.quality.samples = 0; next = this.makeTargets(W, H, 0); }
    if (!next) throw new Error('The ocean scene buffer could not be created');
    if (old) this.freeTargets(old);
    this.targets = next;
  }
  makeTargets(W, H, samples) {
    const gl = this.gl;
    const color = this.kit.tex2D(W, H, gl.RGBA16F, { filter: gl.LINEAR }), depth = this.kit.tex2D(W, H, gl.DEPTH_COMPONENT24);
    const complete = () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    const resolve = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, resolve);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    let ok = complete(), fbo = resolve, msaa = null;
    if (ok && samples > 1) {
      const rb = fmt => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, W, H); return r; };
      msaa = [rb(gl.RGBA16F), rb(gl.DEPTH_COMPONENT24)];
      fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaa[0]);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaa[1]);
      ok = complete();
    }
    const t = { W, H, fbo, resolve, msaa, color, depth };
    if (!ok) { this.freeTargets(t); return null; }
    return t;
  }
  freeTargets(t) {
    const gl = this.gl;
    if (t.fbo !== t.resolve) gl.deleteFramebuffer(t.fbo);
    gl.deleteFramebuffer(t.resolve); gl.deleteTexture(t.color); gl.deleteTexture(t.depth);
    if (t.msaa) for (const r of t.msaa) gl.deleteRenderbuffer(r);
  }

  // --- uniforms ---
  setDisp(prog) {
    const gl = this.gl, u = prog.u;
    gl.uniform1i(u.u_disp, 1); gl.uniform1i(u.u_ripple, 5);
    gl.uniform4fv(u.u_L, CASCADES); gl.uniform2fv(u.u_rO, this.ripples.origin); gl.uniform1f(u.u_rL, RIPPLE_L); gl.uniform1f(u.u_rN, RIPPLE_N);
    gl.uniform1f(u.u_texN, this.quality.fft); gl.uniform4fv(u.u_isl, this.islands);
    this.kit.bind(1, gl.TEXTURE_2D_ARRAY, this.ocean.disp); this.kit.bind(5, gl.TEXTURE_2D, this.ripples.tex);
  }
  setCommon(prog) {
    const gl = this.gl, u = prog.u, c = this.celestial, s = this.sea;
    gl.uniform1i(u.u_sky, 0); this.kit.bind(0, gl.TEXTURE_CUBE_MAP, this.sky2.tex);
    gl.uniform3fv(u.u_sunDir, c.sun); gl.uniform3fv(u.u_sunE, this.sunE); gl.uniform3fv(u.u_moonDir, c.moon); gl.uniform3fv(u.u_moonE, c.moonE);
    gl.uniform1f(u.u_cloud, s.cloud); gl.uniform2fv(u.u_cloudOff, this.cloudOff);
    gl.uniform1f(u.u_exposure, this.exposure); gl.uniform3fv(u.u_dayE, this.dayE);
    gl.uniform1f(u.u_fog, s.fog ?? 1 / 9000); gl.uniform1f(u.u_out, this.out);
    gl.uniform3fv(u.u_waterPlane, this.waterPlane); gl.uniform3fv(u.u_eye, this.cam.pos); gl.uniform1f(u.u_camDepth, this.camDepth);
    gl.uniform3fv(u.u_fwd, this.fwd);
  }

  simulate(time) {
    const s = this.sea, dt = this.clock == null ? 1 / 60 : Math.max(0, Math.min(0.1, time - this.clock));
    this.clock = time;
    const gl = this.gl;
    // sun, moon and exposure for this hour
    const key = Math.round(s.hour * 600) + '|' + Math.round(s.cloud * 50);
    if (key !== this.celKey) {
      this.celKey = key; this.celestial = skyState(s.hour);
      const c = this.celestial, overcast = 1 - 0.8 * Math.max(0, Math.min(1, (s.cloud - 0.55) / 0.45));
      this.sunE = c.sunE.map(v => v * overcast);
      this.baseExposure = Math.max(0.4, Math.min(9, 0.66 / Math.pow(zenithLum(c.sun), 0.25))) * (1 + 2.2 * c.night);
      this.sky2.placeStars(c.H);
      const amb = zenithLum(c.sun) * 3;
      this.dayE = [0, 1, 2].map(i => this.sunE[i] * Math.max(c.sun[1], 0) + c.moonE[i] * Math.max(c.moon[1], 0) + amb * [0.6, 0.85, 1.2][i] + 0.002);
    }
    // the eye adapts as the light goes, but not enough to make the deep bright
    const deep = Math.max(0, this.camDepth);
    // under water the eye stops down: the shallows are far brighter than they look from the deck
    const target = this.baseExposure * (this.camDepth > 0 ? 0.48 : 0.9) * Math.min(3.2, 1 + 0.4 * (1 / Math.max(0.2, Math.sqrt(daylight(deep))) - 1));
    this.exposure += (target - this.exposure) * Math.min(1, dt * 2 + (this.exposure === 1 ? 1 : 0));
    this.cloudOff[0] += dt * 0.004 * (s.wind || 4) * 0.1; this.cloudOff[1] += dt * 0.0015;
    this.ripples.follow(this.cam.pos[0], this.cam.pos[2]);
    this.ocean.update(s.time, dt, s.chop);
    this.ripples.update(dt, s.time);
    this.floats.want('camera', this.cam.pos[0], this.cam.pos[2], 1.2, 1);
    this.floats.update();
    this.sky2.update(this.celestial.sun);
    const probe = this.floats.get('camera');
    if (probe) this.waterPlane = [probe.height, -probe.up[0] / Math.max(probe.up[1], 0.3), -probe.up[2] / Math.max(probe.up[1], 0.3)];
    else this.waterPlane = [s.heightAt?.(this.cam.pos[0], this.cam.pos[2]) ?? 0, 0, 0];
    this.camDepth = this.waterPlane[0] - this.cam.pos[1];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.cur = null;
  }

  begin(cam, time) {
    const gl = this.gl;
    this.resize(); this.time = time; this.cam = cam;
    this.fy = (cam.fov || this.env.fov) * Math.PI / 180; this.asp = this.W / this.H;
    this.P = M4.persp(this.fy, this.asp, NEAR, FAR);
    const R = cam.rot, inv = M4.I();
    inv[0] = R[0]; inv[1] = R[4]; inv[2] = R[8]; inv[4] = R[1]; inv[5] = R[5]; inv[6] = R[9]; inv[8] = R[2]; inv[9] = R[6]; inv[10] = R[10];
    this.V = M4.mul(inv, M4.T(-cam.pos[0], -cam.pos[1], -cam.pos[2]));
    this.PV = M4.mul(this.P, this.V); this.camW = M4.mul(M4.T(...cam.pos), R);
    this.invPV = invert4(this.PV, this.invPV);
    this.fwd = [-R[8], -R[9], -R[10]];
    this.ensureTargets();
    this.simulate(time);
    this.out = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.fbo);
    gl.viewport(0, 0, this.W, this.H);
    gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    this.cur = null; this.useLit();
  }
  useLit() {
    const gl = this.gl, l = this.lit; this.use(l);
    this.setCommon(l);
    gl.uniformMatrix4fv(l.u.uPV, false, this.PV);
    gl.uniform1f(l.u.uTime, this.sea.time); gl.uniform1i(l.u.u_deriv, 2); gl.uniform4fv(l.u.u_L, CASCADES);
    this.kit.bind(2, gl.TEXTURE_2D_ARRAY, this.ocean.deriv);
    const lamp = this.sea.lamp || [0, 0, 0];
    gl.uniform3fv(l.u.u_torch, lamp.map(v => v / Math.max(this.exposure, 0.3))); gl.uniform3fv(l.u.u_torchDir, this.fwd); gl.uniform1f(l.u.u_torchReach, this.sea.lampReach || 1);
  }

  water() {
    const gl = this.gl, T = this.targets, W = this.W, H = this.H, bind = this.kit.bind;
    if (T.msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.resolve);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    for (let i = 0; i < 6; i++) gl.disableVertexAttribArray(i);
    this.out = 1; this.cur = null;
    // composite: scene, sky and open water
    let p = this.composite, u = p.u;
    gl.useProgram(p.p); this.setCommon(p);
    gl.uniform1i(u.u_scene, 6); gl.uniform1i(u.u_sceneDepth, 7); bind(6, gl.TEXTURE_2D, T.color); bind(7, gl.TEXTURE_2D, T.depth);
    gl.uniformMatrix4fv(u.u_invVP, false, this.invPV);
    const c = this.celestial;
    gl.uniform3fv(u.u_cel0, c.cel[0]); gl.uniform3fv(u.u_cel1, c.cel[1]); gl.uniform3fv(u.u_cel2, c.cel[2]);
    gl.uniform4fv(u.u_bstar, this.sky2.stars); gl.uniform1f(u.u_night, c.night * (1 - this.sea.cloud * 0.6));
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true); gl.disable(gl.BLEND);
    this.kit.fullscreen();
    gl.depthFunc(gl.LEQUAL);
    // the surface
    p = this.surface; u = p.u;
    const st = this.ocean.seaStats(), mesh = this.ocean.mesh;
    gl.useProgram(p.p); this.setCommon(p); this.setDisp(p);
    gl.uniform1i(u.u_deriv, 2); gl.uniform1i(u.u_var, 3); gl.uniform1i(u.u_turb, 4); gl.uniform1i(u.u_scene, 6); gl.uniform1i(u.u_sceneDepth, 7);
    bind(2, gl.TEXTURE_2D_ARRAY, this.ocean.deriv); bind(3, gl.TEXTURE_2D_ARRAY, this.ocean.variance); bind(4, gl.TEXTURE_2D_ARRAY, this.ocean.foamTex);
    bind(6, gl.TEXTURE_2D, T.color); bind(7, gl.TEXTURE_2D, T.depth);
    gl.uniformMatrix4fv(u.uPV, false, this.PV); gl.uniformMatrix4fv(u.u_invVP, false, this.invPV);
    gl.uniform2f(u.u_res, W, H); gl.uniform2f(u.u_center, this.cam.pos[0], this.cam.pos[2]); gl.uniform1f(u.u_ang, mesh.ang);
    gl.uniform1f(u.u_foam, this.sea.foam); gl.uniform1f(u.u_baseVar, st.baseVar); gl.uniform1f(u.u_hs, st.hs); gl.uniform1f(u.u_time, this.sea.time);
    gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }

  shafts() {
    if (!this.quality.shafts || this.camDepth < -0.05 || this.camDepth > 55 || this.celestial.sun[1] < 0.05) return;
    const gl = this.gl, p = this.shaftProg, u = p.u;
    for (let i = 0; i < 6; i++) gl.disableVertexAttribArray(i);
    this.cur = null;
    gl.useProgram(p.p); this.setCommon(p);
    gl.uniform1i(u.u_sceneDepth, 7); gl.uniform1i(u.u_deriv, 2); gl.uniform4fv(u.u_L, CASCADES); gl.uniformMatrix4fv(u.u_invVP, false, this.invPV);
    this.kit.bind(2, gl.TEXTURE_2D_ARRAY, this.ocean.deriv); this.kit.bind(7, gl.TEXTURE_2D, this.targets.depth);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    this.kit.fullscreen();
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  }

  // additive points are self-luminous (glints, bioluminescence); others are lit by the water
  points(buf, data, n, { additive = false } = {}) {
    if (!n) return;
    const gl = this.gl, p = this.pts; this.use(p);
    this.setCommon(p);
    const d = daylight(Math.max(0, this.camDepth)), lamp = (this.sea.lamp?.[1] || 0) / Math.max(this.exposure, 0.3);
    gl.uniform3f(p.u.u_ptLight, this.dayE[0] * d * 0.2 + lamp * 0.2, this.dayE[1] * d * 0.2 + lamp * 0.25, this.dayE[2] * d * 0.2 + lamp * 0.3);
    gl.uniform1f(p.u.u_glow, additive ? 1 : 0);
    gl.uniformMatrix4fv(p.u.uPV, false, this.PV); gl.uniform1f(p.u.uH, this.H / 2 / Math.tan(this.fy / 2));
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 8), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(p.a.aP, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(p.a.aS, 1, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(p.a.aC, 4, gl.FLOAT, false, 32, 16);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, additive ? gl.ZERO : gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
}
