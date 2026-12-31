// Walking/riding on a heightfield: WASD relative to yaw, run, jump, gravity, terrain following,
// world colliders, ride eye heights and hover from the equipped item's stats.

import { M4 } from '../../rendering/Geometry.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class GroundController {
  constructor(game) {
    this.g = game; this.e = game.engine; this.w = game.engine.world; this.P = game.engine.player;
    this.vx = 0; this.vz = 0; this.vy = 0; this.onGround = true; this.step = 0; this.speed = 0;
    this.eye = this.e.stats.get('eyeHeight') || 1.65; this.fov = game.renderer.env.fov; this.forward = [0, 0, -1];
    this.P.position[1] = this.w.surfaceHeight(this.P.position[0], this.P.position[2]);
  }
  touchLabels() { return { jump: 'JUMP' }; }
  update(dt, input, settings) {
    const P = this.P, s = this.e.stats, w = this.w, pos = P.position;
    const look = input.look(), k = 0.0022 * settings.sens;
    P.yaw -= look.dx * k; P.pitch = clamp(P.pitch - look.dy * k * (settings.invert ? -1 : 1), -1.52, 1.45);
    if (input.down('ArrowLeft')) P.yaw += 2.2 * dt; if (input.down('ArrowRight')) P.yaw -= 2.2 * dt;
    if (input.down('ArrowUp')) P.pitch = clamp(P.pitch + 1.6 * dt, -1.52, 1.45); if (input.down('ArrowDown')) P.pitch = clamp(P.pitch - 1.6 * dt, -1.52, 1.45);
    let mx = 0, mz = 0;
    if (input.down('KeyW')) mz += 1; if (input.down('KeyS')) mz -= 1; if (input.down('KeyA')) mx -= 1; if (input.down('KeyD')) mx += 1;
    mx += input.stick.x; mz -= input.stick.y;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const run = input.any('ShiftLeft', 'ShiftRight') || (input.touch && ml > 0.95);
    const sp = s.get('movementSpeed') * (run ? 1.35 : 1), vehicle = s.get('vehicle') > 0;
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    const a = Math.min(1, dt * (vehicle ? 4 : 12));
    this.vx += ((fx * mz + rx * mx) * sp - this.vx) * a; this.vz += ((fz * mz + rz * mx) * sp - this.vz) * a;
    const ox = pos[0], oz = pos[2];
    pos[0] += this.vx * dt; pos[2] += this.vz * dt;
    w.collide(pos, 0.35, pos[1]);
    this.speed = Math.hypot(pos[0] - ox, pos[2] - oz) / Math.max(dt, 1e-4);
    const hover = s.get('hover') || 0, gH = w.surfaceHeight(pos[0], pos[2]) + hover;
    if ((input.hit('Space') || input.hit('touch:jump')) && this.onGround) { this.vy = 6.2; this.onGround = false; }
    this.vy -= 19 * dt; pos[1] += this.vy * dt;
    if (pos[1] <= gH) { pos[1] = gH; this.vy = 0; this.onGround = true; }
    else if (this.onGround && this.vy <= 0 && pos[1] - gH < 0.6 + this.speed * dt * 2) { pos[1] = gH; this.vy = 0; }
    else this.onGround = false;
    this.eye += ((s.get('eyeHeight') || 1.65) - this.eye) * Math.min(1, dt * 3);
    const feet = this.g.equipped(this.g.rideSlot?.() || 'feet')?.visual || {};
    if (this.onGround && this.speed > 0.5) {
      const prev = this.step; this.step += dt * this.speed * (vehicle ? 0.35 : 1.6);
      if (Math.floor(prev) !== Math.floor(this.step) && feet.footsteps !== false && !vehicle) this.g.audio.play('step');
    }
    const bobAmt = feet.bob ?? (vehicle ? 0 : 0.045);
    const bob = Math.sin(this.step * Math.PI) * bobAmt * Math.min(1, this.speed / 4);
    this.fov += (this.g.renderer.env.fov + clamp(this.speed - 10, 0, 30) * 0.35 - this.fov) * 0.08;
    const rot = M4.mul(M4.RY(P.yaw), M4.RX(P.pitch));
    this.forward = [-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)];
    return { pos: [pos[0], pos[1] + this.eye + bob, pos[2]], rot, fov: this.fov };
  }
  target(cam) { return this.w.raycast(cam.pos, this.forward, this.e.stats.get('reach')); }
  rideMatrix() {
    const P = this.P, hover = this.e.stats.get('hover') || 0, camel = (this.g.equipped(this.g.rideSlot?.() || 'feet')?.visual?.bob ?? 0) > 0.06;
    return M4.mul(M4.T(P.position[0], P.position[1] - hover + (camel ? Math.sin(this.step * Math.PI) * 0.06 * Math.min(1, this.speed / 4) : 0), P.position[2]), M4.RY(P.yaw));
  }
}
