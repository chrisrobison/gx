// Procedural Web Audio. Games describe sounds in game.json:
//   sounds: { id: [ { burst: freqHz, q, dur, gain, filter, to, jitter, delay } | { tone: freqHz, dur, wave, gain, delay, to } ] }
//   loops:  { id: { noise: filterType, f, q, gain } | { osc: waveType, f, lowpass, gain } }
// Nothing is created until the first user gesture (browsers require it).

export class AudioEngine {
  constructor(def = {}, settings = { vol: 0.7, mute: false }) {
    this.def = { sounds: {}, loops: {}, ...def }; this.settings = settings; this.ctx = null; this.loops = {};
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx; this.out = c.createGain(); this.out.gain.value = this.settings.mute ? 0 : this.settings.vol; this.out.connect(c.destination);
    const len = c.sampleRate * 2; this.nb = c.createBuffer(1, len, c.sampleRate); const d = this.nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    for (const [id, l] of Object.entries(this.def.loops)) this.loops[id] = l.noise ? this.noiseLoop(l) : this.oscLoop(l);
    if (this.def.ambient) this.set(this.def.ambient, this.def.loops[this.def.ambient]?.gain ?? 0.05);
  }
  volume() { if (this.out) this.out.gain.setTargetAtTime(this.settings.mute ? 0 : this.settings.vol, this.ctx.currentTime, 0.05); }
  noiseLoop(l) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.nb; s.loop = true; const f = c.createBiquadFilter(); f.type = l.noise; f.frequency.value = l.f; f.Q.value = l.q ?? 1; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.out); s.start(); return { g, f }; }
  oscLoop(l) { const c = this.ctx, o = c.createOscillator(); o.type = l.osc; o.frequency.value = l.f; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = l.lowpass ?? 1000; const g = c.createGain(); g.gain.value = 0; o.connect(f); f.connect(g); g.connect(this.out); o.start(); return { g, o, f }; }
  set(id, gain, tc = 0.08) { const l = this.loops[id]; if (this.ctx && l) l.g.gain.setTargetAtTime(gain, this.ctx.currentTime, tc); }
  pitch(id, hz) { const l = this.loops[id]; if (this.ctx && l?.o) l.o.frequency.setTargetAtTime(hz, this.ctx.currentTime, 0.1); }
  play(id) {
    const list = this.def.sounds[id]; if (!this.ctx || !list) return;
    for (const s of list) s.burst ? this.burst(s) : this.tone(s);
  }
  burst(s) {
    const c = this.ctx, t = c.currentTime + (s.delay || 0), src = c.createBufferSource(); src.buffer = this.nb; src.loop = true;
    const f = c.createBiquadFilter(); f.type = s.filter || 'bandpass'; f.frequency.setValueAtTime(s.burst + (s.jitter ? (Math.random() - 0.5) * 2 * s.jitter : 0), t);
    if (s.to) f.frequency.exponentialRampToValueAtTime(s.to, t + s.dur); f.Q.value = s.q ?? 1;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(s.gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + s.dur);
    src.connect(f); f.connect(g); g.connect(this.out); src.start(t, Math.random() * 1.5); src.stop(t + s.dur + 0.05);
  }
  tone(s) {
    const c = this.ctx, t = c.currentTime + (s.delay || 0), o = c.createOscillator(); o.type = s.wave || 'sine'; o.frequency.setValueAtTime(s.tone, t);
    if (s.to) o.frequency.exponentialRampToValueAtTime(s.to, t + s.dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(s.gain ?? 0.1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + s.dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + s.dur + 0.05);
  }
}
