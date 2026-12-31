// Keyboard, mouse (pointer lock with a free-look fallback) and touch, normalised into
// held keys, edge-triggered presses, look deltas and a virtual stick.

// keys typed into a text field belong to the field, not the game
const typing = el => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'file'].includes(el.type)));

export class Input {
  constructor(canvas, { touch = false, onLockLost = () => {}, onNotice = () => {} } = {}) {
    this.canvas = canvas; this.touch = touch; this.onLockLost = onLockLost; this.onNotice = onNotice;
    this.keys = new Set(); this.pressed = new Set(); this.dx = 0; this.dy = 0; this.primary = false;
    this.locked = false; this.fallback = false; this.pending = false; this.fails = 0; this.active = false;
    this.stick = { x: 0, y: 0 }; this.tbtn = {}; this.listeners = new Set();
    addEventListener('keydown', e => {
      if (e.code !== 'Escape' && typing(e.target)) return;
      if (this.active && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code); for (const fn of this.listeners) fn(e);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.primary = false; });
    canvas.addEventListener('mousedown', e => {
      if (!this.active || this.touch) return;
      if (!this.locked && !this.fallback) { this.lock(); return; }
      if (e.button === 0) this.primary = true;
    });
    addEventListener('mouseup', e => { if (e.button === 0) this.primary = false; });
    addEventListener('mousemove', e => {
      if (!this.active || this.touch || (!this.locked && !this.fallback)) return;
      this.dx += Math.max(-250, Math.min(250, e.movementX || 0)); this.dy += Math.max(-250, Math.min(250, e.movementY || 0));
    });
    addEventListener('contextmenu', e => { if (this.active) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      // Capture and release both arrive late. An old release must not count against a new
      // request, and a capture that lands on a menu would leave its buttons unclickable.
      if (!this.locked && this.pending) return;
      this.pending = false;
      if (this.locked) this.fails = 0;
      if (this.locked && !this.active) document.exitPointerLock();
      if (!this.locked && this.active && !this.fallback) this.onLockLost();
    });
    document.addEventListener('pointerlockerror', () => this.lockFail());
  }
  onKey(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  lock() {
    if (this.touch || this.fallback) return;
    this.pending = true;
    try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => this.lockFail()); } catch { this.lockFail(); }
  }
  lockFail() {
    if (!this.pending) return; this.pending = false; this.fails++;
    if (this.fails >= 2) { this.fallback = true; this.onNotice('Free mouse look', 'The mouse could not be captured here, so just move it to look around. Esc pauses.'); }
    else this.onLockLost('retry');
  }
  // a capture still on its way is dropped too: it arrives to find the game inactive and lets go
  unlock() { this.pending = false; if (this.locked) document.exitPointerLock(); }
  down(code) { return this.keys.has(code); }
  any(...codes) { return codes.some(c => this.keys.has(c)); }
  hit(code) { return this.pressed.has(code); }
  look() { const o = { dx: this.dx, dy: this.dy }; this.dx = this.dy = 0; return o; }
  endFrame() { this.pressed.clear(); }
  reset() { this.keys.clear(); this.primary = false; this.dx = this.dy = 0; this.stick.x = this.stick.y = 0; this.tbtn = {}; this.releaseTouch?.(); }
  // touch: stick element, look on the canvas, named hold buttons
  bindTouch(stick, buttons) {
    const knob = stick.firstElementChild; let sid = null, lookId = null, lx = 0, ly = 0;
    const move = e => { const r = stick.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick.x = x; this.stick.y = y; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; };
    this.releaseTouch = () => { sid = lookId = null; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', e => { if (sid !== null) return; sid = e.pointerId; stick.setPointerCapture(sid); move(e); });
    stick.addEventListener('pointermove', e => { if (e.pointerId === sid) move(e); });
    const end = e => { if (e.pointerId === sid) { sid = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; } };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    this.canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' || !this.active || lookId !== null) return; lookId = e.pointerId; this.canvas.setPointerCapture?.(lookId); lx = e.clientX; ly = e.clientY; });
    this.canvas.addEventListener('pointermove', e => { if (e.pointerId !== lookId) return; this.dx += (e.clientX - lx) * 2.2; this.dy += (e.clientY - ly) * 2.2; lx = e.clientX; ly = e.clientY; });
    const le = e => { if (e.pointerId === lookId) lookId = null; };
    this.canvas.addEventListener('pointerup', le); this.canvas.addEventListener('pointercancel', le);
    for (const [name, el] of Object.entries(buttons)) {
      el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); this.tbtn[name] = true; if (name === 'primary') this.primary = true; else this.pressed.add('touch:' + name); });
      const off = () => { this.tbtn[name] = false; if (name === 'primary') this.primary = false; };
      el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
    }
  }
}
