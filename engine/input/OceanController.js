// Translates input into the expedition's intent and builds the first-person camera for each
// way of moving. It holds no game state: look angles, smoothing and camera only.

import { M4 } from '../rendering/Geometry.js';
import { EYE } from '../simulation/Expedition.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class OceanController {
  constructor(game) {
    this.g = game; this.e = game.engine; this.x = this.e.systems.expedition; this.P = this.e.player;
    this.forward = [0, 0, -1]; this.speed = 0; this.step = 0; this.fov = game.renderer.env.fov;
    this.eyePos = null; this.lastBoatYaw = this.x.boat.yaw; this.homing = false; this.lamp = false; this.steering = false;
  }
  touchLabels() { return { jump: 'UP', down: 'DOWN', primary: !!this.e.systems.salvage }; }
  get salvage() { return this.e.systems.salvage; }
  get handlesPrimary() { return !!this.salvage; }
  update(dt, input, settings) {
    const P = this.P, x = this.x, i = x.intent, k = 0.0022 * settings.sens;
    const look = input.look();
    P.yaw -= look.dx * k; P.pitch = clamp(P.pitch - look.dy * k * (settings.invert ? -1 : 1), -1.5, 1.5);
    if (input.down('ArrowLeft')) P.yaw += 2 * dt; if (input.down('ArrowRight')) P.yaw -= 2 * dt;
    if (input.down('ArrowUp')) P.pitch = clamp(P.pitch + 1.5 * dt, -1.5, 1.5); if (input.down('ArrowDown')) P.pitch = clamp(P.pitch - 1.5 * dt, -1.5, 1.5);
    // the view turns with the boat
    if (x.mode === 'helm' || x.mode === 'deck') P.yaw += x.boat.yaw - this.lastBoatYaw;
    this.lastBoatYaw = x.boat.yaw;
    let f = 0, s = 0;
    if (input.down('KeyW')) f += 1; if (input.down('KeyS')) f -= 1; if (input.down('KeyD')) s += 1; if (input.down('KeyA')) s -= 1;
    f = clamp(f - input.stick.y, -1, 1); s = clamp(s + input.stick.x, -1, 1);
    const up = input.down('Space') || input.tbtn.jump, down = input.down('KeyC') || input.tbtn.down;
    if (this.steering) {
      const course = this.e.systems.chart?.course, b = x.boat;
      if (f || s || x.mode !== 'helm' || !course) this.steering = false;
      else {
        const dx = course[0] - b.x, dz = course[1] - b.z, off = Math.atan2(-dx, -dz) - b.yaw, turn = Math.atan2(Math.sin(off), Math.cos(off));
        if (Math.hypot(dx, dz) < 18 || b.aground) {
          this.steering = false;
          this.g.toast(b.aground ? 'Shoal water' : 'On station', b.aground ? 'The helm is yours.' : 'You have reached your mark.', '', '⚓');
        } else { f = Math.abs(turn) > 1.2 ? 0.4 : 1; s = clamp(-turn * 2, -1, 1); }
      }
    }
    i.forward = f; i.strafe = s; i.vertical = (up ? 1 : 0) - (down ? 1 : 0);
    i.boost = input.any('ShiftLeft', 'ShiftRight') || (input.touch && Math.hypot(input.stick.x, input.stick.y) > 0.95);
    if (input.hit('KeyR')) this.setHoming(!this.homing);
    if (this.homing && (f || s || up || down || !x.under)) this.homing = false;
    i.homing = this.homing; i.yaw = P.yaw; i.pitch = P.pitch; i.dig = !!input.primary;
    if (input.hit('KeyL')) this.lamp = !this.lamp;
    if (input.hit('Space') || input.hit('touch:jump')) x.jump();
    const cam = this.camera(dt);
    this.fov += (this.g.renderer.env.fov - this.fov) * Math.min(1, dt * 4);
    this.forward = [-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)];
    return { pos: cam, rot: M4.mul(M4.RY(P.yaw), M4.RX(P.pitch)), fov: this.fov };
  }
  // The simulation steps at 30 Hz; ease toward it so the camera stays smooth.
  camera(dt) {
    const x = this.x, p = this.P.position;
    let target;
    if (x.mode === 'helm' || x.mode === 'deck') {
      // ride the boat exactly as it is drawn
      const seat = x.mode === 'helm' ? 1.45 : EYE;
      const v = this.g.view?.deckPoint?.(x.local[0], x.local[1], seat);
      if (v) { this.eyePos = v; return v; }
      target = [p[0], p[1] + seat, p[2]];
    } else if (x.mode === 'walk') {
      target = [p[0], p[1] + EYE, p[2]];
      this.speed = x.intent.forward || x.intent.strafe ? 3 : 0;
      this.step += dt * this.speed * 1.6;
    } else target = [p[0], p[1] + (x.mode === 'sub' ? 0.5 : 0.22), p[2]];
    if (!this.eyePos || Math.hypot(target[0] - this.eyePos[0], target[1] - this.eyePos[1], target[2] - this.eyePos[2]) > 4) this.eyePos = [...target];
    const k = Math.min(1, dt * 14);
    this.eyePos = this.eyePos.map((v, n) => v + (target[n] - v) * k);
    return this.eyePos;
  }
  setHoming(on) {
    this.homing = on && this.x.under;
    if (this.homing) this.g.toast('Returning to the boat', 'Any movement key takes over again.', '', '⚓');
  }
  // hold the boat on the course marked on the chart until a movement key is touched
  steer() {
    if (this.x.mode !== 'helm') return this.g.toast('Take the helm first', '', '', '⚓');
    if (!this.e.systems.chart?.course) return this.g.toast('No course marked', 'Open the chart and click where you want to go.', '', '⚓');
    this.steering = !this.steering;
    this.g.toast(this.steering ? 'Steering for your mark' : 'Helm is yours', '', '', '⚓');
  }
  get toggleIcon() { return '⚓'; }
  toggles() { const a = this.x.assist; return [{ kind: 'assist', label: 'Depth hold (F)', value: a.depthHold ? 'On' : 'Off' }, { kind: 'stabilize', label: 'Current compensation (V)', value: a.currentAssist ? 'On' : 'Off' }]; }
  toggle(kind) {
    const a = this.x.assist;
    if (kind === 'assist') { a.depthHold = !a.depthHold; return `Depth hold ${a.depthHold ? 'on' : 'off'}`; }
    a.currentAssist = !a.currentAssist; return `Current compensation ${a.currentAssist ? 'on' : 'off'}`;
  }
  prompt() {
    const find = this.salvage?.target();
    if (find) return `Recover ${this.salvage.name(find)}`;
    const label = this.x.action()?.label || null;
    // before the first dive, say how the boat works where the player is looking
    if (!this.e.counters.dives && this.x.mode === 'helm') return `${label} (${this.g.touch ? 'stick to drive and steer' : 'W/S drive, A/D steer'})`;
    return label;
  }
  interact() {
    const r = this.salvage?.interact();
    if (!r) return this.x.interact();
    if (!r.ok) this.g.setMsg(r.reason, 2.5);
    return true;
  }
  target() { return null; }
  homeTarget() {
    if (this.x.mode === 'helm' || this.x.mode === 'deck') return null;
    const b = this.x.boat;
    return { def: { name: 'Boat', position: [b.x, 1, b.z] } };
  }
}
