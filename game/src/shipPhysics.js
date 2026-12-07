// Newtonian 2D ship flight kinematics, gravity slingshots, corona fuel scooping, and shadow shelter physics.

import { SHIP_BASE, SIMULATION } from './config.js';
import { clamp, wrapAngle } from './prng.js';

export function createShip(spawnX, spawnY) {
  return {
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    angle: -0.45,
    angVel: 0,
    fuel: SHIP_BASE.maxFuel,
    hull: SHIP_BASE.maxHull,
    heat: 0,
    thrusting: false,
    boosting: false,
    braking: false,
    turning: 0, // -1 left, 0 none, 1 right
    inShadow: false,
    shadowBodyName: null,
    scoopingSource: null,
    nearestBody: null,
    nearestBodyDist: Infinity,
    dockedBody: null,
    dishAngle: 0,
    trail: [],
    particles: [],
    lootShards: [],
    floaters: [],
    hasSkimmed: false,
    shake: 0,
    distanceFlown: 0,
  };
}

export function spawnFloater(ship, x, y, text, color = '#ffe29a') {
  if (!ship.floaters) ship.floaters = [];
  if (ship.floaters.length > 18) ship.floaters.shift();
  ship.floaters.push({ x, y, text, color, life: 2.2, maxLife: 2.2 });
}

export function isPointInPlanetShadow(px, py, sector) {
  const star = sector.star;
  for (const body of sector.bodies) {
    if (body.radius < 38 || body.kind === 'station' || body.kind === 'gate' || body.kind === 'derelict' || body.kind === 'relay') {
      continue;
    }
    const sx = body.x - star.x;
    const sy = body.y - star.y;
    const starDist = Math.hypot(sx, sy);
    if (starDist < 1) continue;
    const ux = sx / starDist;
    const uy = sy / starDist;

    const rx = px - body.x;
    const ry = py - body.y;
    const along = rx * ux + ry * uy;
    if (along > body.radius * 0.4 && along < body.radius * 6.8) {
      const perp = Math.abs(rx * -uy + ry * ux);
      const coneHalfWidth = body.radius * (0.94 + along / (body.radius * 18));
      if (perp <= coneHalfWidth) {
        return body.name;
      }
    }
  }
  return null;
}

export function spawnThrusterParticle(ship, x, y, vx, vy, color, life, size) {
  if (ship.particles.length > 260) return;
  ship.particles.push({ x, y, vx, vy, color, life, maxLife: life, size });
}

export function stepShipPhysics(state, input, dt, audio) {
  const { ship, sector, specs } = state;

  ship.thrusting = false;
  ship.boosting = false;
  ship.braking = false;
  ship.turning = 0;
  ship.scoopingSource = null;

  // Rotation control (keyboard A/D or Left/Right)
  let turnInput = 0;
  if (input.left) turnInput -= 1;
  if (input.right) turnInput += 1;

  // Optional mouse hold-right-button steering toward cursor
  if (turnInput === 0 && input.mouseSteerActive && input.worldMouse) {
    const desired = Math.atan2(input.worldMouse.y - ship.y, input.worldMouse.x - ship.x);
    const diff = wrapAngle(desired - ship.angle);
    if (Math.abs(diff) > 0.05) {
      turnInput = clamp(diff * 3.2, -1, 1);
    }
  }

  ship.turning = Math.sign(turnInput);
  ship.angVel += turnInput * specs.turnRate * 7.8 * dt;
  ship.angVel *= Math.pow(SIMULATION.angularDrag, dt * 60);
  ship.angVel = clamp(ship.angVel, -specs.turnRate, specs.turnRate);
  ship.angle = wrapAngle(ship.angle + ship.angVel * dt);

  // RCS vernier puff visuals when turning
  if (Math.abs(turnInput) > 0.2 && ship.fuel > 0.2) {
    const side = turnInput > 0 ? -1 : 1;
    const perpX = -Math.sin(ship.angle) * side;
    const perpY = Math.cos(ship.angle) * side;
    const noseX = ship.x + Math.cos(ship.angle) * 14 + perpX * 6;
    const noseY = ship.y + Math.sin(ship.angle) * 14 + perpY * 6;
    spawnThrusterParticle(
      ship,
      noseX,
      noseY,
      ship.vx + perpX * 85,
      ship.vy + perpY * 85,
      '#9df9ff',
      0.22,
      2.1,
    );
  }

  // Forward thrust + afterburner boost
  const wantsThrust = input.up || input.mouseThrust;
  const wantsBoost = wantsThrust && input.boost;
  if (wantsThrust && ship.fuel > 0.05) {
    const boostMult = wantsBoost ? specs.boostMultiplier : 1;
    const burnMult = wantsBoost ? specs.boostBurnMultiplier : 1;
    const accel = specs.thrustAccel * boostMult;
    const fx = Math.cos(ship.angle);
    const fy = Math.sin(ship.angle);

    ship.vx += fx * accel * dt;
    ship.vy += fy * accel * dt;
    ship.fuel = Math.max(0, ship.fuel - specs.fuelBurnPerSec * burnMult * dt);
    ship.thrusting = true;
    ship.boosting = wantsBoost;
    if (wantsBoost) {
      ship.heat = Math.min(specs.maxHeat, ship.heat + 6.5 * dt);
      ship.shake = Math.max(ship.shake, 1.8);
    }

    // Dual nozzle plasma particles
    const perpX = -fy;
    const perpY = fx;
    for (const side of [-5.5, 5.5]) {
      const spread = (Math.random() - 0.5) * 0.28;
      const ejectSpeed = wantsBoost ? 230 : 155;
      const ex = ship.x - fx * 17 + perpX * side;
      const ey = ship.y - fy * 17 + perpY * side;
      spawnThrusterParticle(
        ship,
        ex,
        ey,
        ship.vx - (fx * Math.cos(spread) - fy * Math.sin(spread)) * ejectSpeed,
        ship.vy - (fy * Math.cos(spread) + fx * Math.sin(spread)) * ejectSpeed,
        wantsBoost ? '#ffd27a' : '#58f2ec',
        wantsBoost ? 0.42 : 0.34,
        wantsBoost ? 3.8 : 2.9,
      );
    }
  } else if (input.down && ship.fuel > 0.02) {
    // Retro-thruster inertial brake
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 4) {
      const damp = Math.pow(SIMULATION.brakeDamping, dt * 60);
      ship.vx *= damp;
      ship.vy *= damp;
      ship.fuel = Math.max(0, ship.fuel - specs.fuelBurnPerSec * 0.55 * dt);
      ship.braking = true;
      const fx = Math.cos(ship.angle);
      const fy = Math.sin(ship.angle);
      spawnThrusterParticle(
        ship,
        ship.x + fx * 15,
        ship.y + fy * 15,
        ship.vx + fx * 90,
        ship.vy + fy * 90,
        '#ffbc6b',
        0.25,
        2.4,
      );
    } else {
      ship.vx *= 0.85;
      ship.vy *= 0.85;
    }
  }

  // Gravity wells from central star and massive bodies
  const star = sector.star;
  const sdx = star.x - ship.x;
  const sdy = star.y - ship.y;
  const sDist = Math.hypot(sdx, sdy);

  if (sDist > 1 && sDist < star.gravityRange) {
    const falloff = 1 - sDist / star.gravityRange;
    const pull = (SIMULATION.gravityG * SIMULATION.starGravityMultiplier * falloff) / Math.max(32000, sDist * sDist * 0.55);
    ship.vx += (sdx / sDist) * pull * dt;
    ship.vy += (sdy / sDist) * pull * dt;
  }

  // Star corona fuel scooping & thermal hazard
  if (sDist < star.coronaOuter && sDist > star.radius + 14) {
    const depth = clamp(1 - (sDist - star.coronaInner) / (star.coronaOuter - star.coronaInner), 0.15, 1);
    ship.fuel = Math.min(specs.maxFuel, ship.fuel + specs.scoopRate * depth * dt);
    ship.heat = Math.min(specs.maxHeat, ship.heat + specs.coronaHeatRate * depth * dt);
    ship.scoopingSource = `${star.name} Corona`;
    if (Math.random() < 0.65) {
      const ang = Math.atan2(ship.y - star.y, ship.x - star.x) + (Math.random() - 0.5) * 0.3;
      spawnThrusterParticle(
        ship,
        ship.x - Math.cos(ang) * 28,
        ship.y - Math.sin(ang) * 28,
        (Math.cos(ang) * 75) + ship.vx * 0.4,
        (Math.sin(ang) * 75) + ship.vy * 0.4,
        '#ffca62',
        0.45,
        3.2,
      );
    }
  } else if (sDist <= star.radius + 14) {
    // Repel safely from photosphere with heavy heat & hull penalty
    const nx = -sdx / Math.max(1, sDist);
    const ny = -sdy / Math.max(1, sDist);
    ship.x = star.x + nx * (star.radius + 18);
    ship.y = star.y + ny * (star.radius + 18);
    ship.vx = nx * 165;
    ship.vy = ny * 165;
    ship.heat = specs.maxHeat;
    ship.hull = Math.max(0, ship.hull - 16 * specs.flareDamageScale);
    ship.shake = 9;
  }

  // Planetary gravity, gas-giant scooping, nearest-body tracking, and gentle collision bounce
  let nearest = null;
  let nearestDist = Infinity;
  ship.dockedBody = null;

  for (const body of sector.bodies) {
    if (!body.revealed) continue;
    const dx = body.x - ship.x;
    const dy = body.y - ship.y;
    const dist = Math.hypot(dx, dy);
    const surfaceDist = dist - body.radius;

    if (surfaceDist < nearestDist) {
      nearestDist = surfaceDist;
      nearest = body;
    }

    if (body.gravityRange > 0 && dist < body.gravityRange && dist > body.radius) {
      const gFactor = 1 - dist / body.gravityRange;
      const pull = (body.mass * 2.4 * gFactor) / Math.max(5500, dist * dist * 0.35);
      ship.vx += (dx / dist) * pull * dt;
      ship.vy += (dy / dist) * pull * dt;
    }

    // Gas giant deuterium upper-atmosphere skimming
    if (body.canSkimFuel && dist < body.radius + 88 && dist > body.radius + 6) {
      ship.fuel = Math.min(specs.maxFuel, ship.fuel + specs.scoopRate * 0.72 * dt);
      ship.heat = Math.min(specs.maxHeat, ship.heat + specs.coronaHeatRate * 0.25 * dt);
      ship.scoopingSource = `${body.name} Upper Band`;
      ship.hasSkimmed = true;
    }

    // Waystation docking auto-refuel & hull repair
    if (body.kind === 'station' && dist < body.radius + 95) {
      ship.dockedBody = body;
      ship.fuel = Math.min(specs.maxFuel, ship.fuel + 38 * dt);
      ship.hull = Math.min(specs.maxHull, ship.hull + 26 * dt);
      ship.heat = Math.max(0, ship.heat - 35 * dt);
    }

    // Soft orbital barrier bounce so ship glides around surfaces instead of clipping
    const minDist = body.radius + SHIP_BASE.radius + 4;
    if (dist < minDist && dist > 0.01 && body.kind !== 'gate') {
      const nx = -dx / dist;
      const ny = -dy / dist;
      ship.x = body.x + nx * minDist;
      ship.y = body.y + ny * minDist;
      const vn = ship.vx * nx + ship.vy * ny;
      if (vn < 0) {
        ship.vx -= 1.45 * vn * nx;
        ship.vy -= 1.45 * vn * ny;
        if (Math.abs(vn) > 125) {
          ship.hull = Math.max(0, ship.hull - Math.abs(vn) * 0.05 * specs.flareDamageScale);
          ship.shake = Math.max(ship.shake, 5);
        }
      }
    }
  }

  ship.nearestBody = nearest;
  ship.nearestBodyDist = nearestDist;

  // Asteroid collision and crystal shard attraction
  for (const ast of sector.asteroids) {
    const dx = ship.x - ast.x;
    const dy = ship.y - ast.y;
    const dist = Math.hypot(dx, dy);
    const hitDist = ast.radius + SHIP_BASE.radius;
    if (dist < hitDist && dist > 0.1) {
      const nx = dx / dist;
      const ny = dy / dist;
      ship.x = ast.x + nx * (hitDist + 2);
      ship.y = ast.y + ny * (hitDist + 2);
      const impact = Math.hypot(ship.vx, ship.vy);
      ship.vx = nx * Math.max(60, impact * 0.55);
      ship.vy = ny * Math.max(60, impact * 0.55);
      ship.hull = Math.max(0, ship.hull - 5.5 * specs.flareDamageScale);
      ship.shake = Math.max(ship.shake, 5.5);
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2;
        spawnThrusterParticle(ship, ship.x, ship.y, Math.cos(a) * 110, Math.sin(a) * 110, '#ffb670', 0.42, 2.4);
      }
    }
  }

  // Magnetize & collect loot shards (mined crystals)
  for (let i = ship.lootShards.length - 1; i >= 0; i--) {
    const shard = ship.lootShards[i];
    const dx = ship.x - shard.x;
    const dy = ship.y - shard.y;
    const d = Math.hypot(dx, dy);
    if (d < 230) {
      shard.vx += (dx / Math.max(1, d)) * 520 * dt;
      shard.vy += (dy / Math.max(1, d)) * 520 * dt;
    }
    shard.vx *= 0.96;
    shard.vy *= 0.96;
    shard.x += shard.vx * dt;
    shard.y += shard.vy * dt;
    shard.life -= dt;
    if (d < 26) {
      state.resources.ore += shard.ore;
      if (shard.fuel > 0) {
        ship.fuel = Math.min(specs.maxFuel, ship.fuel + shard.fuel);
        spawnFloater(ship, ship.x, ship.y - 26, `+${shard.ore} ORE · +${shard.fuel} FUEL`, '#ffe29a');
      } else {
        spawnFloater(ship, ship.x, ship.y - 26, `+${shard.ore} ORE`, '#7cf7ff');
      }
      if (audio) audio.playPickup();
      ship.lootShards.splice(i, 1);
    } else if (shard.life <= 0) {
      ship.lootShards.splice(i, 1);
    }
  }

  // Passive heat cooling & overheat damage
  if (!ship.scoopingSource && !ship.boosting) {
    ship.heat = Math.max(0, ship.heat - specs.heatCoolRate * dt);
  }
  if (ship.heat >= specs.maxHeat - 0.5) {
    ship.hull = Math.max(0, ship.hull - 9 * specs.flareDamageScale * dt);
    ship.shake = Math.max(ship.shake, 2.2);
  }

  // Integrate ship velocity with tiny vacuum drag & soft sector boundary
  const drag = Math.pow(SIMULATION.spaceDrag, dt * 60);
  ship.vx *= drag;
  ship.vy *= drag;
  const maxSpeed = 480;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > maxSpeed) {
    ship.vx = (ship.vx / speed) * maxSpeed;
    ship.vy = (ship.vy / speed) * maxSpeed;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.distanceFlown += speed * dt;

  // Soft outer rim containment tether
  const rFromStar = Math.hypot(ship.x, ship.y);
  if (rFromStar > SIMULATION.sectorRadius) {
    const nx = ship.x / rFromStar;
    const ny = ship.y / rFromStar;
    ship.x = nx * SIMULATION.sectorRadius;
    ship.y = ny * SIMULATION.sectorRadius;
    ship.vx -= nx * 120 * dt;
    ship.vy -= ny * 120 * dt;
  }

  // Shadow shelter check against central star
  const shelter = isPointInPlanetShadow(ship.x, ship.y, sector);
  ship.inShadow = Boolean(shelter || ship.dockedBody);
  ship.shadowBodyName = ship.dockedBody ? ship.dockedBody.name : shelter;

  // Rotating sensor dish
  ship.dishAngle += (state.scanner.activeBeamTarget ? 4.4 : 0.9) * dt;
  ship.shake = Math.max(0, ship.shake - 16 * dt);

  // Record smooth orbital drift ribbon
  if (speed > 14 || ship.thrusting) {
    const last = ship.trail[ship.trail.length - 1];
    if (!last || Math.hypot(ship.x - last.x, ship.y - last.y) > 9) {
      ship.trail.push({ x: ship.x, y: ship.y, boost: ship.boosting, alpha: 1 });
      if (ship.trail.length > 52) ship.trail.shift();
    }
  }
  for (let i = ship.trail.length - 1; i >= 0; i--) {
    ship.trail[i].alpha -= dt * 0.42;
    if (ship.trail[i].alpha <= 0) ship.trail.splice(i, 1);
  }

  // Step particles & floating world-space telemetry popups
  for (let i = ship.particles.length - 1; i >= 0; i--) {
    const p = ship.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
    p.life -= dt;
    if (p.life <= 0) ship.particles.splice(i, 1);
  }
  if (ship.floaters) {
    for (let i = ship.floaters.length - 1; i >= 0; i--) {
      const f = ship.floaters[i];
      f.y -= 20 * dt;
      f.life -= dt;
      if (f.life <= 0) ship.floaters.splice(i, 1);
    }
  }

  if (audio) {
    audio.setThrustLevel(ship.thrusting ? (ship.boosting ? 1 : 0.6) : ship.braking ? 0.35 : 0);
  }
}
