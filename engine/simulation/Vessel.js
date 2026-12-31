// A small surface boat: Adrift's boat movement (quadratic drag, speed-dependent steering,
// wind and current drift) as a pure function of state, plus grounding on the shallows.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const forwardOf = yaw => [-Math.sin(yaw), -Math.cos(yaw)];
export const rightOf = yaw => [Math.cos(yaw), -Math.sin(yaw)];
// boat-local (right, aft) -> world x/z. Local -z is the bow, like the engine's cameras.
export const toWorld = (b, lx, lz) => [b.x + Math.cos(b.yaw) * lx + Math.sin(b.yaw) * lz, b.z - Math.sin(b.yaw) * lx + Math.cos(b.yaw) * lz];
export const toLocal = (b, x, z) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [c * dx - s * dz, s * dx + c * dz]; };

export function stepVessel(b, ctl, dt, { sea, world, spec }) {
  const thr = clamp(ctl.throttle || 0, -0.45, 1), turn = clamp(ctl.turn || 0, -1, 1);
  const thrust = thr * (thr > 0 ? spec.thrust ?? 4.2 : spec.thrust ?? 3);
  const half = spec.length / 2, yaw0 = b.yaw;
  // keep bow and stern in water deep enough to float
  const grounded = at => [-half, 0, half].some(l => { const [px, pz] = toWorld(at, 0, l); return world.surfaceHeight(px, pz) > -(spec.draft ?? 0.7); });
  const wasGrounded = grounded(b);
  b.v += (thrust - 0.12 * b.v * Math.abs(b.v) - 0.06 * b.v) * dt;
  b.yaw += turn * (0.35 + 0.18 * Math.min(Math.abs(b.v), 4)) * (b.v < -0.1 ? -1 : 1) * dt;
  b.throttle = thr;
  let [dx, dz] = forwardOf(b.yaw); dx *= b.v; dz *= b.v;
  if (!b.anchored) {
    const c = sea.current.at(b.x, 0, b.z), w = sea.look().wind, th = (sea.state.windB ?? 0) * Math.PI / 180;
    dx += c[0] - Math.sin(th) * w * 0.012; dz += c[2] + Math.cos(th) * w * 0.012;
  }
  const nx = b.x + dx * dt, nz = b.z + dz * dt;
  const next = { ...b, x: nx, z: nz };
  if (grounded(next) && !wasGrounded) { b.yaw = yaw0; b.v *= -0.1; b.aground = true; }
  else { b.x = nx; b.z = nz; b.aground = false; }
}
