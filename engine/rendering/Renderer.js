// WebGL renderer: the original three programs (lit / sky / points), generalised. The lit shader
// keeps the original modes (0 lit, 1 terrain, 2 water, 3 unlit, 4 glass) and now takes its
// lighting, fog and terrain colours from the game's `presentation` block. The sky program has
// two looks: 'gradient' (desert, with clouds) and 'space' (stars, sun, and an analytic Earth).

import { M4 } from './Geometry.js';

const NOISE = `
float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),f.x),f.y);}
float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

const LIT_VS = `attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;
uniform mat4 uPV;uniform mat4 uM;uniform vec3 uMat[16];uniform vec3 uSlot[16];varying vec3 vW;varying vec3 vN;varying vec3 vC;varying vec3 vMat;varying vec3 vSlot;
void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;vN=(uM*vec4(aN,0.)).xyz;vC=aC;
 vMat=vec3(0.);vSlot=vec3(0.);int k=int(aC.z+.5)-1;for(int q=0;q<16;q++){if(q==k){vMat=uMat[q];vSlot=uSlot[q];}}
 gl_Position=uPV*w;}`;
const LIT_FS = `precision highp float;
varying vec3 vW;varying vec3 vN;varying vec3 vC;varying vec3 vMat;varying vec3 vSlot;
uniform sampler2D uTexA,uTexB,uTexC;uniform vec3 uAvgA,uAvgB,uAvgC,uTile,uTexOn;
uniform float uFoam,uDugK;uniform vec3 uDug,uSpoil;
uniform vec3 uSun,uSunCol,uCam,uFog,uEmis,uAmbSky,uAmbGnd,uSand,uRock,uRock2,uGrass,uPond,uWater1,uWater2,uZenith,uTex;
uniform float uMode,uAlpha,uFogD,uTime,uAmbK;
${NOISE}
// a ground texture as a ratio to its own average, so the material keeps its colour. A second,
// larger sample hides the repeat.
vec3 grain(sampler2D t,vec2 p,vec3 avg){return mix(texture2D(t,p).rgb,texture2D(t,p*.23+vec2(.37,.61)).rgb,.3)/avg;}
// river surface: xy = slope of the ripple height field, z = height (0..1), also used for foam
float rh(vec2 p){return vn(p*.8)*.55+vn(p*1.9+3.1)*.3+vn(p*4.3+7.7)*.15;}
vec3 ripple(vec2 p){float h=rh(p);return vec3((rh(p+vec2(.12,0.))-h)/.12,(rh(p+vec2(0.,.12))-h)/.12,h);}
void main(){
 vec3 n=normalize(vN);vec3 V=uCam-vW;float dist=length(V);V/=max(dist,1e-4);
 if(dot(n,V)<0.)n=-n;
 vec3 base=vC;float spec=0.;
 if(uMode>0.5&&uMode<1.5){
  float depth=vC.x;vec3 sd=vC.z>.5?vMat:uSand;float fade=clamp(1.-dist/70.,0.,1.);
  float rip=sin(dot(vW.xz,vec2(.8,.6))*3.6+vn(vW.xz*.3)*7.);
  vec3 w=vSlot*uTexOn;
  sd*=1.+uTex.x*rip*fade*(1.-min(1.,w.x+w.y));sd*=.9+.14*vn(vW.xz*.05)+.05*vn(vW.xz*.9)*fade;
  vec2 pa=vW.xz/uTile.x,pb=vW.xz/uTile.y;
  vec3 ga=grain(uTexA,pa,uAvgA),gb=grain(uTexB,pb,uAvgB);
  // grass gets a third, very broad sample so meadows are patchy and do not look tiled
  vec3 gc=grain(uTexC,vW.xz/uTile.z,uAvgC)*(.78+.44*vn(vW.xz*.11));
  sd*=mix(vec3(1.),ga,w.x)*mix(vec3(1.),gb,w.y*.75)*mix(vec3(1.),gc,w.z);
  // light and shade on the pebbles, from the brightness slope of the gravel texture
  vec3 lum=vec3(.33);float h0=dot(texture2D(uTexB,pb).rgb,lum);
  vec2 slope=vec2(dot(texture2D(uTexB,pb+vec2(.006,0.)).rgb,lum),dot(texture2D(uTexB,pb+vec2(0.,.006)).rgb,lum))-h0;
  n=normalize(n-vec3(slope.x,0.,slope.y)*1.5*w.y*fade);
  vec3 rk=mix(uRock,uRock2,vn(vW.xz*.25));
  float cr=smoothstep(.025,0.,abs(vn(vW.xz*1.7)-.5))*clamp(1.-dist/30.,0.,1.);rk*=1.-uTex.y*cr;
  float dp=length(vW.xz-uPond.xy);
  rk=mix(rk,uGrass*(.85+.3*vn(vW.xz*1.3)),smoothstep(uPond.z+7.,uPond.z+1.,dp)*.85);
  base=mix(rk,sd,smoothstep(.02,uTex.z,depth));spec=.04*fade;
  // freshly dug earth is darker the deeper it goes; heaped spoil is paler. vC.y is metres below
  // (or, negative, above) the ground as it was
  if(uDugK>0.){float cut=vC.y,grit=.8+.4*vn(vW.xz*6.);
   base=mix(base,uDug*grit*(1.-.35*smoothstep(.25,1.3,cut)),smoothstep(.015,.07,cut)*.9);
   base=mix(base,uSpoil*grit,smoothstep(.015,.07,-cut)*.85);}
 }
 float dif=max(dot(n,uSun),0.);
 vec3 amb=mix(uAmbGnd,uAmbSky,n.y*.5+.5);
 vec3 col=base*(amb*uAmbK+uSunCol*dif*1.02)+uEmis;
 if(uMode>1.5&&uMode<2.5){
  vec3 wn=normalize(vec3(sin(vW.x*1.3+uTime*1.7)*.07+sin(vW.z*2.3-uTime*1.1)*.05,1.,cos(vW.z*1.2+uTime*1.4)*.07+sin(vW.x*2.7+uTime)*.04));
  float fr=pow(1.-max(dot(wn,V),0.),3.);vec3 rf=reflect(-V,wn);
  col=mix(vec3(.08,.38,.44),vec3(.95,.84,.7),fr*.85)+vec3(1.,.9,.7)*pow(max(dot(rf,uSun),0.),70.)*1.4;
 }
 float alpha=uAlpha;
 if(uMode>4.5&&uMode<5.5){
  // flowing water: vC = (flow x, flow z, depth 0..1). Two half-offset phases carry the ripples
  // downstream, so the pattern never smears however long the game runs or however the river bends.
  vec2 fl=vC.xy;float dep=clamp(vC.z,0.,1.),spd=length(fl);
  float steep=smoothstep(.03,.25,1.-abs(n.y)),rapid=max(steep,smoothstep(1.35,2.4,spd));
  float ph0=fract(uTime*.5),ph1=fract(uTime*.5+.5),w0=1.-abs(2.*ph0-1.);
  vec2 q0=vW.xz-fl*(ph0-.5)*3.4,q1=vW.xz-fl*(ph1-.5)*3.4+vec2(5.3,2.1);
  vec3 r=ripple(q1)*(1.-w0)+ripple(q0)*w0;
  float fade=1./(1.+dist*.035);
  vec3 wn=normalize(vec3(-r.x,1.,-r.y)*vec3((.11+.2*rapid)*fade,1.,(.11+.2*rapid)*fade));
  float fr=.02+.98*pow(1.-clamp(dot(wn,V),0.,1.),5.);
  vec3 rf=reflect(-V,wn);rf.y=abs(rf.y);
  // the reflection is sky overhead and the dark valley sides near the horizon
  vec3 sky=mix(uFog,uZenith,pow(clamp(rf.y,0.,1.),.5));
  vec3 refl=mix(uGrass*.5,sky,.45+.55*smoothstep(0.,.18,rf.y));
  float light=.55+.5*max(dot(wn,uSun),0.);
  vec3 wc=mix(uWater1,uWater2,smoothstep(.15,1.,dep))*light;
  col=mix(wc,refl,clamp(fr*1.3+.06,0.,1.));
  // foam: broken patches along the banks and over rapids, carried by the same flow
  float patches=r.z;
  float foam=smoothstep(.68,.9,patches+(1.-smoothstep(.15,.5,dep))*.2+rapid*.24);
  float sheet=vn(vec2((vW.x+vW.z)*2.6,vW.y*1.3+uTime*6.));
  foam=max(foam,steep*smoothstep(.25,.7,sheet))*uFoam;
  vec3 fc=vec3(.9,.95,.96)*(.6+.45*max(dot(n,uSun),0.));
  col=mix(col,fc,foam*.85);
  col+=uSunCol*(pow(max(dot(rf,uSun),0.),220.)*3.+pow(max(dot(rf,uSun),0.),24.)*.12)*(1.-foam);
  // shallow edges are clear enough to show the bed
  alpha=clamp(uAlpha*mix(.55,1.08,smoothstep(.15,.8,dep))+fr*.3+foam*.4,0.,1.);
 }
 if(uMode>2.5&&uMode<3.5)col=base+uEmis;
 if(uMode>3.5&&uMode<4.5){float fr=pow(1.-max(dot(n,V),0.),2.);vec3 rf=reflect(-V,n);
  col=mix(base*.9,vec3(1.,.95,.85),fr)+vec3(1.,.95,.8)*pow(max(dot(rf,uSun),0.),40.)*2.;}
 col+=uSunCol*spec*pow(max(dot(reflect(-V,n),uSun),0.),12.);
 if(uFogD>0.){float f=1.-exp(-pow(dist*uFogD,1.5));col=mix(col,uFog,clamp(f,0.,1.));}
 gl_FragColor=vec4(col,alpha);
}`;
const SKY_VS = `attribute vec2 aP;varying vec2 vP;void main(){vP=aP;gl_Position=vec4(aP,.99999,1.);}`;
const SKY_FS = `precision highp float;varying vec2 vP;
uniform vec3 uF,uR,uU,uSun,uFog,uZen,uPlanetDir;uniform vec2 uT;uniform float uTime,uType,uClouds,uPlanetR;
${NOISE}
vec3 stars(vec3 d){vec3 c=floor(d*260.);float h=h3(c);float s=smoothstep(.9965,1.,h);
 float band=exp(-pow(dot(d,normalize(vec3(.3,.9,-.3)))*3.2,2.));
 return vec3(.85,.9,1.)*s*(.4+.6*h3(c+1.))+vec3(.16,.16,.22)*band*(.4+.6*vn3(d*9.));}
void main(){
 vec3 d=normalize(uF+vP.x*uT.x*uR+vP.y*uT.y*uU);
 float s=max(dot(d,uSun),0.);
 vec3 col;
 if(uType<0.5){
  float y=d.y;col=mix(uFog,uZen,pow(clamp(y,0.,1.),.5));if(y<0.)col=uFog;
  if(uClouds>.5&&y>.01){vec2 cp=d.xz/(y+.08)*1.6+vec2(uTime*.006,0.);
   float c=vn(cp)*.55+vn(cp*2.2)*.3+vn(cp*5.1)*.15;c=smoothstep(.56,.86,c)*smoothstep(.01,.22,y);
   col=mix(col,vec3(1.,.95,.9)+vec3(0.,-.06,-.12)*(1.-y),c*.7);}
  col+=vec3(1.,.78,.5)*pow(s,10.)*.32+vec3(1.,.95,.82)*pow(s,300.)*.6+vec3(1.,.97,.9)*smoothstep(.9994,.9997,s);
 } else {
  col=stars(d);
  vec3 c=uPlanetDir;float R=uPlanetR;float b=dot(d,c);float disc=b*b-(1.-R*R);
  if(disc>0.&&b>0.){
   float t=b-sqrt(disc);vec3 n=normalize(d*t-c);
   float land=vn3(n*3.1)*.6+vn3(n*7.3)*.3+vn3(n*17.)*.1;
   vec3 ground=land>.53?mix(vec3(.25,.38,.16),vec3(.62,.52,.36),smoothstep(.56,.75,land)):mix(vec3(.02,.09,.24),vec3(.05,.2,.38),smoothstep(.3,.53,land));
   if(abs(n.y)>.86)ground=vec3(.85,.9,.95);
   vec3 cn=n+vec3(uTime*.0015,0.,uTime*.001);
   float cl=smoothstep(.5,.78,vn3(cn*4.)*.6+vn3(cn*11.)*.4);
   float light=max(dot(n,uSun),0.);
   vec3 day=mix(ground,vec3(.95),cl)*(.08+light*1.1);
   float nightMask=smoothstep(.1,-.15,dot(n,uSun));
   float city=smoothstep(.985,1.,h3(floor(n*420.)))*step(.53,land)*(1.-cl);
   col=day+vec3(1.,.75,.4)*city*nightMask*.9;
   float rim=pow(1.-max(dot(n,-d),0.),2.5);
   col=mix(col,vec3(.35,.6,1.)*(.25+light),rim*.75);
  } else {
   float miss=sqrt(max(0.,1.-b*b))-R;
   if(b>0.)col+=vec3(.3,.55,1.)*exp(-max(miss,0.)*55.)*(.25+.75*max(dot(normalize(d-c*b),uSun),0.));
  }
  col+=vec3(1.,.92,.8)*pow(s,600.)*3.+vec3(1.,.9,.75)*pow(s,40.)*.25+vec3(1.,.97,.9)*smoothstep(.99965,.9998,s)*2.;
 }
 gl_FragColor=vec4(col,1.);
}`;
const PTS_VS = `attribute vec3 aP;attribute float aS;attribute vec4 aC;
uniform mat4 uPV;uniform vec3 uCam,uFog;uniform float uH,uFogD;varying vec4 vC;
void main(){gl_Position=uPV*vec4(aP,1.);float w=max(gl_Position.w,.05);gl_PointSize=clamp(aS*uH/w,1.,512.);
 float f=0.;if(uFogD>0.){float d=length(aP-uCam);f=1.-exp(-pow(d*uFogD,1.5));}vC=vec4(mix(aC.rgb,uFog,clamp(f,0.,1.)),aC.a);}`;
const PTS_FS = `precision mediump float;varying vec4 vC;uniform float uStar;
void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);float a;
 if(uStar>.5){a=max(0.,1.-r*1.6)*.7+max(0.,1.-abs(p.x)*9.)*max(0.,1.-abs(p.y))+max(0.,1.-abs(p.y)*9.)*max(0.,1.-abs(p.x));}
 else a=smoothstep(1.,.15,r);
 if(a<.01)discard;gl_FragColor=vec4(vC.rgb,vC.a*min(a,1.));}`;

const Z3 = [0, 0, 0];
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };

export class Renderer {
  constructor(canvas, pres = {}) {
    this.canvas = canvas;
    const gl = this.gl = this.createContext(canvas);
    this.createPrograms();
    this.cur = null;
    this.live = { meshes: new Set(), buffers: new Set() };   // what release() frees
    this.skyBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.setPresentation(pres);
    this.W = 1; this.H = 1; this.time = 0; this.PV = M4.I();
    gl.enable(gl.DEPTH_TEST);
    this.matSlots = new Float32Array(48);
    this.ground = [0, 1, 2].map(unit => ({ tex: this.texture(unit, new Uint8Array([128, 128, 128, 255])), avg: [0.5, 0.5, 0.5], tile: 3, on: 0 }));
  }
  // Other renderers (see modules/ocean/render/) extend this class and override these two.
  createContext(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL is not available');
    return gl;
  }
  createPrograms() { this.lit = this.program(LIT_VS, LIT_FS); this.sky = this.program(SKY_VS, SKY_FS); this.pts = this.program(PTS_VS, PTS_FS); }
  texture(unit, pixel) {
    const gl = this.gl, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return t;
  }
  // up to three tiling ground textures (power-of-two images). Until one arrives, or if it never
  // does, its materials stay flat-coloured.
  loadGroundTextures(base, list = []) {
    const gl = this.gl, aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    list.slice(0, 3).forEach((def, unit) => {
      const slot = this.ground[unit], img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = 1;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 1, 1);
        slot.avg = [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => Math.max(v, 8) / 255);
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, slot.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        slot.tile = def.tile ?? 3; slot.on = 1; this.cur = null;
      };
      img.onerror = () => console.warn(`Ground texture failed to load: ${def.file}`);
      img.src = `${base}/${def.file}`;
    });
  }
  // which texture (0, 1 or 2) each material of a layered heightfield uses
  setMaterialTextures(slots) { this.matSlots = new Float32Array(48); slots.slice(0, 16).forEach((s, i) => { if (s >= 0 && s < 3) this.matSlots[i * 3 + s] = 1; }); this.cur = null; }
  setPresentation(p) {
    const t = p.terrain || {};
    this.env = {
      sun: norm(p.sun || [0.58, 0.4, 0.71]), sunColor: p.sunColor || [1, 0.9, 0.74], ambSky: p.ambientSky || [0.58, 0.68, 0.86], ambGnd: p.ambientGround || [0.78, 0.56, 0.38],
      ambK: p.ambientStrength ?? 0.52, fog: p.fog || [0.96, 0.8, 0.62], fogD: p.fogDensity ?? 1 / 420, far: p.far || 2600, near: p.near || 0.06,
      skyType: p.sky?.type === 'space' ? 1 : 0, zenith: p.sky?.zenith || [0.27, 0.5, 0.8], clouds: p.sky?.clouds ? 1 : 0,
      planetDir: norm(p.sky?.planet?.direction || [0, -1, 0]), planetR: Math.sin(p.sky?.planet?.angularRadius ?? 1.2),
      sand: t.sand || [0.91, 0.73, 0.49], rock: t.rock || [0.84, 0.64, 0.47], rock2: t.rock2 || [0.74, 0.54, 0.4], grass: t.grass || [0.5, 0.6, 0.3],
      pond: [...(t.grassCenter || [1e6, 1e6]), t.grassRadius ?? 0],
      // surface texture: ripple strength, crack darkness, depth at which material fully covers rock
      tex: [t.ripple ?? 0.055, t.cracks ?? 0.22, t.coverDepth ?? 0.3], fov: p.fov || 72, clear: p.clear || p.fog || [0, 0, 0],
      water1: p.water?.shallow || [0.3, 0.6, 0.62], water2: p.water?.deep || [0.05, 0.22, 0.3], foam: p.water?.foam ?? 1, dugK: p.terrain?.dug ? 1 : 0, dug: p.terrain?.dug || [0, 0, 0], spoil: p.terrain?.spoil || p.terrain?.sand || [0, 0, 0],
    };
    this.matPalette = this.matPalette || new Float32Array(48);
  }
  // colours of a layered heightfield's materials (index 1..16 in the terrain's third colour channel)
  setMaterialPalette(colors) { this.matPalette = new Float32Array(48); colors.slice(0, 16).forEach((c, i) => this.matPalette.set(c, i * 3)); this.cur = null; }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
      gl.deleteShader(sh);          // freed with the program
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const o = { p, a: {}, u: {} };
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i < n; i++) { const nm = gl.getActiveAttrib(p, i).name; o.a[nm] = gl.getAttribLocation(p, nm); }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const nm = gl.getActiveUniform(p, i).name; o.u[nm] = gl.getUniformLocation(p, nm); }
    return o;
  }
  use(pr) {
    if (this.cur === pr) return; this.cur = pr; const gl = this.gl;
    gl.useProgram(pr.p);
    for (let i = 0; i < 6; i++) gl.disableVertexAttribArray(i);
    for (const k in pr.a) gl.enableVertexAttribArray(pr.a[k]);
  }
  u(pr, n) { return pr.u[n] || null; }
  // --- meshes: interleaved pos/normal/color, optional Uint16 indices ---
  mesh(data, indices = null, dynamic = false) {
    const gl = this.gl, vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    const m = { vbo, n: data.length / 9 };
    if (indices) { m.ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW); m.ni = indices.length; }
    this.live.meshes.add(m);
    return m;
  }
  updateMesh(m, data, offsetFloats = 0) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, offsetFloats * 4, data); }
  replaceMesh(m, data) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); m.n = data.length / 9; }
  deleteMesh(m) { if (!m || !this.live.meshes.delete(m)) return; this.gl.deleteBuffer(m.vbo); if (m.ibo) this.gl.deleteBuffer(m.ibo); }
  // Frees every mesh and buffer handed out since the last call: all the views, models and effects
  // of one engine. Programs, textures and render targets belong to the renderer and stay.
  release() {
    for (const m of this.live.meshes) this.deleteMesh(m);
    for (const b of this.live.buffers) this.gl.deleteBuffer(b);
    this.live.buffers.clear(); this.cur = null;
  }

  resize() {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.75), c = this.canvas;
    const W = Math.max(1, Math.floor(c.clientWidth * dpr)), H = Math.max(1, Math.floor(c.clientHeight * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    this.W = W; this.H = H; this.cssW = c.clientWidth; this.cssH = c.clientHeight;
  }
  // camera: { pos, rot (4x4 rotation), fov }
  begin(cam, time) {
    const gl = this.gl, e = this.env; this.time = time; this.resize();
    gl.viewport(0, 0, this.W, this.H);
    const asp = this.W / this.H, fy = (cam.fov || e.fov) * Math.PI / 180;
    this.fy = fy; this.asp = asp;
    this.P = M4.persp(fy, asp, e.near, e.far);
    const R = cam.rot, inv = M4.I();
    inv[0] = R[0]; inv[1] = R[4]; inv[2] = R[8]; inv[4] = R[1]; inv[5] = R[5]; inv[6] = R[9]; inv[8] = R[2]; inv[9] = R[6]; inv[10] = R[10];
    this.V = M4.mul(inv, M4.T(-cam.pos[0], -cam.pos[1], -cam.pos[2]));
    this.PV = M4.mul(this.P, this.V); this.cam = cam;
    this.camW = M4.mul(M4.T(...cam.pos), R);
    gl.clearColor(...e.clear, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // sky
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    const s = this.sky; this.use(s);
    gl.uniform3fv(this.u(s, 'uF'), [-R[8], -R[9], -R[10]]); gl.uniform3fv(this.u(s, 'uR'), [R[0], R[1], R[2]]); gl.uniform3fv(this.u(s, 'uU'), [R[4], R[5], R[6]]);
    gl.uniform2f(this.u(s, 'uT'), Math.tan(fy / 2) * asp, Math.tan(fy / 2));
    gl.uniform3fv(this.u(s, 'uSun'), e.sun); gl.uniform3fv(this.u(s, 'uFog'), e.fog); gl.uniform3fv(this.u(s, 'uZen'), e.zenith);
    gl.uniform1f(this.u(s, 'uTime'), time); gl.uniform1f(this.u(s, 'uType'), e.skyType); gl.uniform1f(this.u(s, 'uClouds'), e.clouds);
    gl.uniform3fv(this.u(s, 'uPlanetDir'), e.planetDir); gl.uniform1f(this.u(s, 'uPlanetR'), e.planetR);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf); gl.vertexAttribPointer(s.a.aP, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    this.useLit();
  }
  useLit() {
    const gl = this.gl, l = this.lit, e = this.env; this.use(l);
    gl.uniformMatrix4fv(this.u(l, 'uPV'), false, this.PV);
    for (const [k, v] of [['uSun', e.sun], ['uSunCol', e.sunColor], ['uCam', this.cam.pos], ['uFog', e.fog], ['uAmbSky', e.ambSky], ['uAmbGnd', e.ambGnd], ['uSand', e.sand], ['uRock', e.rock], ['uRock2', e.rock2], ['uGrass', e.grass], ['uPond', e.pond], ['uTex', e.tex]]) gl.uniform3fv(this.u(l, k), v);
    gl.uniform1f(this.u(l, 'uFogD'), e.fogD); gl.uniform1f(this.u(l, 'uTime'), this.time); gl.uniform1f(this.u(l, 'uAmbK'), e.ambK);
    gl.uniform3fv(this.u(l, 'uWater1'), e.water1); gl.uniform3fv(this.u(l, 'uWater2'), e.water2); gl.uniform1f(this.u(l, 'uFoam'), e.foam); gl.uniform1f(this.u(l, 'uDugK'), e.dugK); gl.uniform3fv(this.u(l, 'uDug'), e.dug); gl.uniform3fv(this.u(l, 'uSpoil'), e.spoil); gl.uniform3fv(this.u(l, 'uZenith'), e.zenith);
    const um = this.u(l, 'uMat[0]') || this.u(l, 'uMat'); if (um) gl.uniform3fv(um, this.matPalette);
    gl.uniform3fv(this.u(l, 'uSlot[0]'), this.matSlots);
    const [a, b, c] = this.ground;
    gl.uniform1i(this.u(l, 'uTexA'), 0); gl.uniform1i(this.u(l, 'uTexB'), 1); gl.uniform1i(this.u(l, 'uTexC'), 2);
    gl.uniform3fv(this.u(l, 'uAvgA'), a.avg); gl.uniform3fv(this.u(l, 'uAvgB'), b.avg); gl.uniform3fv(this.u(l, 'uAvgC'), c.avg);
    gl.uniform3f(this.u(l, 'uTile'), a.tile, b.tile, c.tile); gl.uniform3f(this.u(l, 'uTexOn'), a.on, b.on, c.on);
  }
  draw(mesh, model, mode = 0, emis = Z3, alpha = 1) {
    if (!mesh || !mesh.n) return;
    const gl = this.gl, l = this.lit;
    if (this.cur !== l) this.useLit();
    gl.uniformMatrix4fv(this.u(l, 'uM'), false, model);
    gl.uniform1f(this.u(l, 'uMode'), mode); gl.uniform3fv(this.u(l, 'uEmis'), emis); gl.uniform1f(this.u(l, 'uAlpha'), alpha);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.vertexAttribPointer(l.a.aP, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(l.a.aN, 3, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(l.a.aC, 3, gl.FLOAT, false, 36, 24);
    if (mesh.ibo) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo); gl.drawElements(gl.TRIANGLES, mesh.ni, gl.UNSIGNED_SHORT, 0); }
    else gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
  }
  transparent(on) {
    const gl = this.gl;
    if (on) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    else { gl.depthMask(true); gl.disable(gl.BLEND); }
  }
  // points: Float32Array of [x,y,z,size,r,g,b,a] * n
  points(buf, data, n, { star = false, additive = false } = {}) {
    if (!n) return;
    const gl = this.gl, p = this.pts, e = this.env; this.use(p);
    gl.uniformMatrix4fv(this.u(p, 'uPV'), false, this.PV); gl.uniform3fv(this.u(p, 'uCam'), this.cam.pos); gl.uniform3fv(this.u(p, 'uFog'), e.fog);
    gl.uniform1f(this.u(p, 'uFogD'), e.fogD); gl.uniform1f(this.u(p, 'uH'), this.H / 2 / Math.tan(this.fy / 2)); gl.uniform1f(this.u(p, 'uStar'), star ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 8), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(p.a.aP, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(p.a.aS, 1, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(p.a.aC, 4, gl.FLOAT, false, 32, 16);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, additive ? gl.ZERO : gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  buffer() { const b = this.gl.createBuffer(); this.live.buffers.add(b); return b; }
  clearDepth() { this.gl.clear(this.gl.DEPTH_BUFFER_BIT); }
  project(p) {
    const m = this.PV, cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], cy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (cw < 0.1) return null;
    // sizes from resize(): asking the canvas here would force a layout for every label
    return [(cx / cw * 0.5 + 0.5) * this.cssW, (0.5 - cy / cw * 0.5) * this.cssH];
  }
}
