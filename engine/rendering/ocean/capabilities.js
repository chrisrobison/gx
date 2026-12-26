// Which ocean can this device draw? Pure decision (testable) plus the browser probe.
//   full: WebGL2 with float render targets: spectral FFT ocean, refraction, caustics
//   lite: WebGL1: a few Gerstner waves from the same spectrum, fog, gradient sky

export function chooseTier({ webgl2 = false, floatTargets = false, floatLinear = false, maxTextures = 0, touch = false }, override = null) {
  if (override === 'lite') return { tier: 'lite', reason: 'chosen by the player' };
  if (!webgl2) return { tier: 'lite', reason: 'this browser has no WebGL2' };
  if (!floatTargets) return { tier: 'lite', reason: 'this GPU cannot render to float textures' };
  if (maxTextures < 12) return { tier: 'lite', reason: 'this GPU has too few texture units' };
  const low = override === 'low' || (override !== 'high' && touch);
  return { tier: 'full', reason: '', fft: low ? 128 : 256, meshSegments: low ? 144 : 232, samples: low ? 0 : 4, shafts: !low, floatLinear };
}

export function probeCapabilities() {
  const c = document.createElement('canvas'), gl = c.getContext('webgl2');
  const out = { webgl2: !!gl, floatTargets: false, floatLinear: false, maxTextures: 0, touch: !!globalThis.matchMedia?.('(pointer: coarse)').matches };
  if (!gl) return out;
  out.floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  out.floatLinear = !!gl.getExtension('OES_texture_float_linear');
  out.maxTextures = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return out;
}
export function oceanOverride() {
  try { return new URLSearchParams(location.search).get('ocean') || localStorage.getItem('gx:ocean'); } catch { return null; }
}
