// Small WebGL2 helpers (from Adrift's gl/context.js): programs, immutable textures, float
// render targets and full-screen passes.

export function createKit(gl) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const ANISO = aniso ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error(log + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
      throw new Error('A shader failed to compile: ' + log);
    }
    return s;
  }
  // { p, u: uniform locations, a: attribute locations }, the shape the engine's Renderer uses
  function program(vs, fs, attribs = []) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    for (const s of gl.getAttachedShaders(p)) gl.deleteShader(s);   // freed with the program
    attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('A shader failed to link: ' + gl.getProgramInfoLog(p));
    const u = {}, a = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, nm); }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i < n; i++) { const nm = gl.getActiveAttrib(p, i).name; if (!nm.startsWith('gl_')) a[nm] = gl.getAttribLocation(p, nm); }
    return { p, a, u: new Proxy(u, { get: (t, k) => t[k] ?? null }) };
  }
  function tex2D(w, h, fmt, { levels = 1, filter = gl.NEAREST, wrap = gl.CLAMP_TO_EDGE } = {}) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }
  function texArray(w, h, layers, levels) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA16F, w, h, layers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (ANISO) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, ANISO);
    return t;
  }
  // attachments: a texture, { tex, layer } or { tex, face }
  function framebuffer(atts) {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    atts.forEach((a, i) => {
      const slot = gl.COLOR_ATTACHMENT0 + i;
      if (a.layer !== undefined) gl.framebufferTextureLayer(gl.FRAMEBUFFER, slot, a.tex, 0, a.layer);
      else if (a.face !== undefined) gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_CUBE_MAP_POSITIVE_X + a.face, a.tex, 0);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, a, 0);
    });
    gl.drawBuffers(atts.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('A render target could not be created (status 0x' + st.toString(16) + ').');
    return f;
  }
  const bind = (unit, target, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); };
  const emptyVAO = gl.createVertexArray();
  const fullscreen = () => { gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); };
  return { gl, ANISO, compile, program, tex2D, texArray, framebuffer, bind, fullscreen };
}

export const V300 = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DArray;\nprecision highp samplerCube;\n';
export const VS_FULL = V300 + `out vec2 v_uv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
