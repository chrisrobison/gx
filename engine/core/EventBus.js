// Minimal synchronous publish/subscribe. '*' receives every event as (data, type).
export class EventBus {
  constructor() { this.handlers = new Map(); }
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.off(type, fn);
  }
  once(type, fn) {
    const wrapper = (d, t) => { off(); fn(d, t); };
    wrapper.wraps = fn;
    const off = this.on(type, wrapper);
    return off;
  }
  off(type, fn) {
    const set = this.handlers.get(type); if (!set) return;
    for (const h of set) if (h === fn || h.wraps === fn) set.delete(h);
  }
  // one listener failing does not stop the others hearing; the first error is thrown afterwards
  emit(type, data) {
    let failed = null;
    for (const key of type === '*' ? ['*'] : [type, '*']) {
      const set = this.handlers.get(key);
      if (set) for (const fn of [...set]) { try { fn(data, type); } catch (err) { failed ||= err; } }
    }
    if (failed) throw failed;
  }
}
