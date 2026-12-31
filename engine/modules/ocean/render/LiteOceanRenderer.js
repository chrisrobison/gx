// Fallback for devices without WebGL2 float targets: the engine's WebGL1 renderer, a water
// sheet moved by the eight strongest waves of the same spectrum, and depth-tinted fog. Same
// interface as OceanRenderer.

import { Renderer } from '../../../rendering/Renderer.js';
import { skyState } from '../sim/Celestial.js';
import { OPTICS, transmit, daylight } from './WaterOptics.js';

const VS = `attribute vec2 aP;uniform mat4 uPV;uniform vec2 uC;uniform float uT;uniform vec4 uW[8];uniform float uPh[8];
varying vec3 vW;varying vec3 vN;
void main(){vec2 xz=aP+uC;float h=0.;vec2 s=vec2(0.);
 for(int i=0;i<8;i++){vec4 w=uW[i];float a=dot(w.yz,xz)-w.w*uT+uPh[i];float fade=1./(1.+dot(aP,aP)*dot(w.yz,w.yz)*.00012);h+=w.x*fade*cos(a);s+=-w.x*fade*sin(a)*w.yz;}
 vW=vec3(xz.x,h,xz.y);vN=normalize(vec3(-s.x,1.,-s.y));gl_Position=uPV*vec4(vW,1.);}`;
const FS = `precision highp float;uniform vec3 uEye,uSun,uSunCol,uSky,uHorizon,uWater,uDeep;uniform float uUnder,uTime;varying vec3 vW;varying vec3 vN;
void main(){vec3 V=normalize(uEye-vW);
 vec3 n=normalize(vN+vec3(sin(vW.x*1.7+uTime*2.1)+sin(vW.z*3.1-uTime),0.,cos(vW.z*1.9+uTime*1.7)+sin((vW.x+vW.z)*2.3))*.035);
 float d=length(uEye-vW);vec3 col;float a;
 if(uUnder>.5){float c=abs(dot(n,V));float win=smoothstep(.62,.7,c);col=mix(uDeep,uSky,win);a=1.;col=mix(col,uDeep,1.-exp(-d*.05));}
 else{float F=.02+.98*pow(1.-clamp(dot(n,V),0.,1.),5.);vec3 R=reflect(-V,n);R.y=abs(R.y);
  col=mix(uWater,mix(uHorizon,uSky,clamp(R.y*2.,0.,1.)),F)+uSunCol*pow(max(dot(R,uSun),0.),240.)*1.5;
  a=clamp(.62+F*.4+d*.012,0.,1.);col=mix(col,uHorizon,1.-exp(-d*.0006));}
 gl_FragColor=vec4(col,a);}`;

export class LiteOceanRenderer extends Renderer {
  constructor(canvas, pres) {
    super(canvas, pres);
    this.tier = 'lite';
    this.surf = this.program(VS, FS);
    this.grid = this.buildGrid(96, 40);
    this.detail = { props: () => 55, sway: false, life: 34, terrain: 0 };
    this.celestial = skyState(9);
    this.sea = null; this.camDepth = -1; this.results = new Map(); this.requests = [];
    this.floats = {
      want: (id, x, z) => { const s = this.sea; if (s) this.results.set(id, { height: s.heightAt(x, z), up: s.upAt(x, z) }); },
      get: id => this.results.get(id) || null,
    };
    this.waveU = new Float32Array(32); this.phaseU = new Float32Array(8);
  }
  setSea(s) {
    this.sea = s;
    this.waveU.fill(0); this.phaseU.fill(0);
    s.modes.slice(0, 8).forEach((m, i) => { this.waveU.set([m.a * 1.6, m.kx, m.kz, m.w], i * 4); this.phaseU[i] = m.phase; });
  }
  splash() {}
  buildGrid(seg, rings) {
    const radii = [0.5]; while (radii.length < rings) radii.push(radii[radii.length - 1] * 1.28);
    const pos = new Float32Array((1 + rings * seg) * 2), idx = new Uint16Array(seg * 3 + (rings - 1) * seg * 6);
    let k = 2, m = 0;
    for (const r of radii) for (let j = 0; j < seg; j++) { const a = j / seg * 2 * Math.PI; pos[k++] = r * Math.cos(a); pos[k++] = r * Math.sin(a); }
    for (let j = 0; j < seg; j++) { idx[m++] = 0; idx[m++] = 1 + (j + 1) % seg; idx[m++] = 1 + j; }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) { const a = 1 + i * seg + j, b = 1 + i * seg + (j + 1) % seg; idx.set([a, b, a + seg, b, b + seg, a + seg], m); m += 6; }
    const gl = this.gl, vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { vbo, ibo, n: idx.length };
  }
  begin(cam, time) {
    const s = this.sea, c = this.celestial = skyState(s.hour), e = this.env;
    this.camDepth = s.heightAt(cam.pos[0], cam.pos[2]) - cam.pos[1];
    const under = this.camDepth > 0, day = Math.max(0.06, Math.min(1, c.sun[1] * 2.5 + 0.12)) * (1 - 0.35 * s.cloud);
    const lum = daylight(Math.max(0, this.camDepth)), lamp = s.lamp?.[1] || 0;
    const water = OPTICS.scatter.map((v, i) => v * 12 * day * transmit(OPTICS.diffuse, Math.max(0, this.camDepth))[i] ** 0.6);
    this.palette = { sky: [0.32 * day, 0.55 * day, 0.85 * day], horizon: [0.66 * day, 0.77 * day, 0.86 * day], deep: water };
    e.sun = c.sun[1] > 0 ? c.sun : c.moon;
    const k = under ? lum : 1;
    e.sunColor = [day * k, 0.95 * day * k, 0.85 * day * k]; e.ambSky = [0.55, 0.66, 0.85]; e.ambGnd = [0.5, 0.45, 0.4];
    e.ambK = 0.75 * day * Math.max(under ? lum : 1, 0.02) + lamp * 0.5;
    e.fog = under ? water : this.palette.horizon; e.fogD = under ? 1 / 22 : 1 / 2600; e.clear = e.fog; e.zenith = under ? water : this.palette.sky;
    e.clouds = under ? 0 : s.cloud > 0.2 ? 1 : 0; e.far = 6000; e.near = 0.12;
    super.begin(cam, time);
  }
  water() {
    const gl = this.gl, p = this.surf, s = this.sea, e = this.env;
    this.use(p);
    const u = n => this.u(p, n);
    gl.uniformMatrix4fv(u('uPV'), false, this.PV);
    gl.uniform2f(u('uC'), this.cam.pos[0], this.cam.pos[2]); gl.uniform1f(u('uT'), s.time % 1000); gl.uniform1f(u('uTime'), s.time % 1000);
    gl.uniform4fv(u('uW[0]') || u('uW'), this.waveU); gl.uniform1fv(u('uPh[0]') || u('uPh'), this.phaseU);
    gl.uniform3fv(u('uEye'), this.cam.pos); gl.uniform3fv(u('uSun'), e.sun); gl.uniform3fv(u('uSunCol'), e.sunColor);
    gl.uniform3fv(u('uSky'), this.palette.sky); gl.uniform3fv(u('uHorizon'), this.palette.horizon);
    gl.uniform3fv(u('uWater'), [0.02, 0.2, 0.27].map(v => v * e.sunColor[0])); gl.uniform3fv(u('uDeep'), this.palette.deep);
    gl.uniform1f(u('uUnder'), this.camDepth > 0 ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.grid.vbo); gl.vertexAttribPointer(p.a.aP, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.grid.ibo);
    this.transparent(true); gl.drawElements(gl.TRIANGLES, this.grid.n, gl.UNSIGNED_SHORT, 0); this.transparent(false);
    this.cur = null;
  }
  shafts() {}
}
