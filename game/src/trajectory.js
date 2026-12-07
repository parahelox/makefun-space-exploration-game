// Predictive gravity-slingshot orbit integrator: projects ship trajectory under live gravity wells.

import { SIMULATION } from './config.js';

export function computeGravityAccel(px, py, sector) {
  let ax = 0;
  let ay = 0;
  const star = sector.star;
  const sdx = star.x - px;
  const sdy = star.y - py;
  const sDist = Math.hypot(sdx, sdy);

  if (sDist > 1 && sDist < star.gravityRange) {
    const falloff = 1 - sDist / star.gravityRange;
    const pull = (SIMULATION.gravityG * SIMULATION.starGravityMultiplier * falloff) / Math.max(32000, sDist * sDist * 0.55);
    ax += (sdx / sDist) * pull;
    ay += (sdy / sDist) * pull;
  }

  for (const body of sector.bodies) {
    if (!body.revealed || body.gravityRange <= 0) continue;
    const dx = body.x - px;
    const dy = body.y - py;
    const dist = Math.hypot(dx, dy);
    if (dist > body.radius && dist < body.gravityRange) {
      const gFactor = 1 - dist / body.gravityRange;
      const pull = (body.mass * 2.4 * gFactor) / Math.max(5500, dist * dist * 0.35);
      ax += (dx / dist) * pull;
      ay += (dy / dist) * pull;
    }
  }
  return { ax, ay };
}

export function predictTrajectory(ship, sector, steps = 46, stepDt = 0.085) {
  const startSpeed = Math.hypot(ship.vx, ship.vy);
  if (startSpeed < 22) return { points: [], tag: null, deltaV: 0 };

  let px = ship.x;
  let py = ship.y;
  let vx = ship.vx;
  let vy = ship.vy;
  let maxSpeed = startSpeed;
  let status = 'cruise';
  const points = [];
  const drag = Math.pow(SIMULATION.spaceDrag, stepDt * 60);

  for (let i = 0; i < steps; i++) {
    const { ax, ay } = computeGravityAccel(px, py, sector);
    vx = (vx + ax * stepDt) * drag;
    vy = (vy + ay * stepDt) * drag;
    px += vx * stepDt;
    py += vy * stepDt;

    const spd = Math.hypot(vx, vy);
    if (spd > maxSpeed) maxSpeed = spd;

    const sr = Math.hypot(px - sector.star.x, py - sector.star.y);
    if (sr <= sector.star.radius + 14) {
      status = 'impact';
      points.push({ x: px, y: py, status });
      break;
    }
    if (sr < sector.star.coronaOuter) status = 'scoop';

    let hitBody = false;
    for (const b of sector.bodies) {
      if (!b.revealed || b.kind === 'gate') continue;
      const bd = Math.hypot(px - b.x, py - b.y);
      if (bd <= b.radius + 16) {
        status = 'impact';
        hitBody = true;
        break;
      }
      if (b.canSkimFuel && bd < b.radius + 88) status = 'scoop';
    }
    points.push({ x: px, y: py, status });
    if (hitBody) break;
  }

  const deltaV = Math.round(maxSpeed - startSpeed);
  if (status === 'cruise' && deltaV >= 14) status = 'slingshot';
  const tag =
    status === 'impact'
      ? 'IMPACT WARNING'
      : status === 'scoop'
        ? 'SKIM TRAJECTORY'
        : status === 'slingshot'
          ? `SLINGSHOT +${deltaV} m/s`
          : null;

  return { points, status, tag, deltaV };
}
