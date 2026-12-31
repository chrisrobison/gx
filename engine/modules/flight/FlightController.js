// Six-degrees-of-freedom flight with inertia. Thrust accelerates; flight assist (F) steers the
// velocity toward where you are pushing and damps drift; X brakes; Shift boosts. Orientation is
// either stabilised (yaw/pitch about the station's up axis, no roll: comfortable) or free (V):
// mouse turns about the craft's own axes and Q/R roll.

import { M4, Quat } from '../../rendering/Geometry.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class FlightController {
  constructor(game) {
    this.g = game; this.e = game.engine; this.P = game.engine.player;
    this.P.velocity = this.P.velocity || [0, 0, 0];
    this.q = Quat.fromYawPitch(this.P.yaw || 0, this.P.pitch || 0);
    this.assist = true; this.stabilized = true; this.speed = 0; this.step = 0; this.forward = [0, 0, -1]; this.fov = game.renderer.env.fov;
    this.thrusting = 0;
  }
  touchLabels() { return { jump: 'UP', down: 'DOWN' }; }
  toggles() { return [{ kind: 'assist', label: 'Flight assist (F)', value: this.assist ? 'On' : 'Off' }, { kind: 'stabilize', label: 'View (V)', value: this.stabilized ? 'Stabilised' : 'Free rotation' }]; }
  toggle(kind) {
    if (kind === 'assist') { this.assist = !this.assist; return this.assist ? 'Flight assist on' : 'Flight assist off: pure inertia'; }
    this.stabilized = !this.stabilized;
    if (this.stabilized) { const f = Quat.rotate(this.q, [0, 0, -1]); this.P.yaw = Math.atan2(-f[0], -f[2]); this.P.pitch = Math.asin(clamp(f[1], -1, 1)); }
    return this.stabilized ? 'Stabilised view' : 'Free rotation (Q/R roll)';
  }
  update(dt, input, settings) {
    const P = this.P, s = this.e.stats, look = input.look(), k = 0.0022 * settings.sens * (settings.invert ? -1 : 1);
    if (this.stabilized) {
      P.yaw -= look.dx * 0.0022 * settings.sens; P.pitch = clamp(P.pitch - look.dy * k, -1.55, 1.55);
      if (input.down('ArrowLeft')) P.yaw += 1.8 * dt; if (input.down('ArrowRight')) P.yaw -= 1.8 * dt;
      if (input.down('ArrowUp')) P.pitch = clamp(P.pitch + 1.4 * dt, -1.55, 1.55); if (input.down('ArrowDown')) P.pitch = clamp(P.pitch - 1.4 * dt, -1.55, 1.55);
      this.q = Quat.fromYawPitch(P.yaw, P.pitch);
    } else {
      let r = 0; if (input.down('KeyQ')) r += 1.4 * dt; if (input.down('KeyR')) r -= 1.4 * dt;
      this.q = Quat.norm(Quat.mul(this.q, Quat.mul(Quat.axis([0, 1, 0], -look.dx * 0.0022 * settings.sens), Quat.mul(Quat.axis([1, 0, 0], -look.dy * k), Quat.axis([0, 0, 1], r)))));
    }
    let ix = 0, iy = 0, iz = 0;
    if (input.down('KeyW')) iz -= 1; if (input.down('KeyS')) iz += 1; if (input.down('KeyA')) ix -= 1; if (input.down('KeyD')) ix += 1;
    if (input.down('Space') || input.tbtn.jump) iy += 1; if (input.any('KeyC', 'ControlLeft') || input.tbtn.down) iy -= 1;
    ix += input.stick.x; iz += input.stick.y;
    const il = Math.hypot(ix, iy, iz); if (il > 1) { ix /= il; iy /= il; iz /= il; }
    const boost = input.any('ShiftLeft', 'ShiftRight') ? 1.6 : 1;
    const maxV = s.get('movementSpeed') * boost, acc = s.get('acceleration') * boost;
    const dir = Quat.rotate(this.q, [ix, iy, iz]), v = P.velocity;
    this.thrusting = Math.min(1, il);
    if (this.assist) {
      const want = dir.map(c => c * maxV), g = Math.min(1, dt * acc / Math.max(1, maxV) * 2.2);
      for (let i = 0; i < 3; i++) v[i] += (want[i] - v[i]) * (il > 0.05 ? g : Math.min(1, dt * 1.1));
    } else for (let i = 0; i < 3; i++) v[i] += dir[i] * acc * dt;
    if (input.down('KeyX')) for (let i = 0; i < 3; i++) v[i] *= Math.exp(-dt * 3);
    const sp = Math.hypot(...v), cap = maxV * (this.assist ? 1 : 1.5);
    if (sp > cap) for (let i = 0; i < 3; i++) v[i] *= cap / sp;
    const pos = P.position;
    for (let i = 0; i < 3; i++) pos[i] += v[i] * dt;
    this.e.world.collideSphere?.(pos, v, 1.2);
    // operating range: a soft leash to the station
    const range = s.get('operatingRange'), spawn = this.e.def.player.spawn || [0, 0, 0], off = [pos[0] - spawn[0], pos[1] - spawn[1], pos[2] - spawn[2]], d = Math.hypot(...off);
    this.outOfRange = Number.isFinite(range) && d > range;
    if (this.outOfRange) { const push = Math.min(1, (d - range) / 50) * dt * 20; for (let i = 0; i < 3; i++) v[i] -= off[i] / d * push * 4; }
    this.speed = Math.hypot(...v);
    this.fov += (this.g.renderer.env.fov + clamp(this.speed - 20, 0, 120) * 0.08 - this.fov) * 0.08;
    const rot = M4.Q(this.q);
    this.forward = [-rot[8], -rot[9], -rot[10]];
    if (this.thrusting > 0.05) this.g.particles.emit(5, pos[0] - dir[0] * 1.5 + (Math.random() - 0.5) * 0.4, pos[1] - dir[1] * 1.5 - 0.6, pos[2] - dir[2] * 1.5, -dir[0] * 6 + v[0], -dir[1] * 6 + v[1], -dir[2] * 6 + v[2], 0.5, 0.12, [0.75, 0.85, 1], 0.5);
    return { pos: [...pos], rot, fov: this.fov };
  }
  target(cam) { return this.e.world.raycast(cam.pos, this.forward, this.e.stats.get('reach')); }
  rideMatrix() { return null; }
}
