// Swimming: thrust against water drag, buoyancy, wave orbits and currents, the seabed,
// wrecks and the equipment's depth rating. Pure simulation.

export function stepDiver(d, ctl, dt, { sea, world, spec, t }) {
  const surf = sea.height(d.x, d.z, t), depth = surf - d.y;
  const sp = (spec.speed ?? 2.6) * (ctl.boost ? 1.7 : 1);
  const cy = Math.cos(ctl.yaw), sy = Math.sin(ctl.yaw), cp = Math.cos(ctl.pitch), pit = Math.sin(ctl.pitch);
  const f = ctl.forward || 0, r = ctl.strafe || 0, u = ctl.vertical || 0;
  let wx = -sy * cp * f + cy * r, wy = pit * f + u, wz = -cy * cp * f - sy * r;
  const l = Math.hypot(wx, wy, wz); if (l > 1) { wx /= l; wy /= l; wz /= l; }
  const atSurface = depth < 0.55;
  // water resistance and inertia: velocity eases toward what the swimmer is pushing for
  const k = Math.min(1, dt * (spec.response ?? 2.8));
  d.vx += (wx * sp - d.vx) * k; d.vz += (wz * sp - d.vz) * k;
  const lift = ctl.depthHold ? 0 : (spec.buoyancy ?? 0.35);
  d.vy += (wy * sp + (l < 0.05 ? lift : 0) - d.vy) * k;
  const flow = sea.flow(d.x, Math.max(0, depth), d.z, t);
  const resist = ctl.currentAssist ? 0.3 : 1;
  d.x += (d.vx + flow[0] * resist) * dt;
  d.y += (d.vy + flow[1] * (atSurface ? 0 : resist)) * dt;
  d.z += (d.vz + flow[2] * resist) * dt;
  // at the surface the swimmer rides the waves unless deliberately diving
  const after = sea.height(d.x, d.z, t);
  if (d.y > after - 0.45 && wy > -0.15) { d.y += (after - 0.12 - d.y) * Math.min(1, dt * 6); d.vy = Math.min(d.vy, 0); }
  if (d.y > after + 0.1) d.y = after + 0.1;
  const rating = spec.depthRating ?? Infinity;
  d.limited = after - d.y >= rating - 0.05 && wy < 0;
  if (after - d.y > rating) { d.y = after - rating; d.vy = Math.max(d.vy, 0); }
  const vel = [d.vx, d.vy, d.vz], pos = [d.x, d.y, d.z];
  world.collideSphere?.(pos, vel, 0.45);
  [d.x, d.y, d.z] = pos; [d.vx, d.vy, d.vz] = vel;
  const floor = world.surfaceHeight(d.x, d.z) + 0.45;
  d.touching = d.y <= floor + 0.3;
  if (d.y < floor) { d.y = floor; d.vy = Math.max(d.vy, 0); }
}
