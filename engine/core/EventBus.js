// Minimal synchronous publish/subscribe. '*' receives every event as (data, type).
export class EventBus {
  constructor() { this.handlers = new Map(); }
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.off(type, fn);
  }
  once(type, fn) { const off = this.on(type, (d, t) => { off(); fn(d, t); }); return off; }
  off(type, fn) { this.handlers.get(type)?.delete(fn); }
  emit(type, data) {
    for (const key of [type, '*']) {
      const set = this.handlers.get(key);
      if (set) for (const fn of [...set]) fn(data, type);
    }
  }
}
