// Playable planetary surface rover expedition mode: terrain heightmaps, jump-jet physics, and core sampling.

import { ROVER_CONFIG } from './config.js';
import { clamp, createRng, fbm2D, ridgedNoise2D } from './prng.js';

export function createSurfaceExpedition(planet, specs) {
  const rng = createRng(planet.textureSeed * 19 + 73);
  const length = ROVER_CONFIG.terrainLength;
  const step = ROVER_CONFIG.terrainStep;
  const count = Math.floor(length / step) + 1;
  const heights = new Float32Array(count);

  const biome = planet.biome || 'ocean';
  const amp = biome === 'volcanic' ? 148 : biome === 'crystal' ? 132 : biome === 'ice' ? 115 : 95;

  for (let i = 0; i < count; i++) {
    const wx = i * step;
    // Flat landing shelf around x = 420
    const distFromPad = Math.abs(wx - 420);
    const padFlatten = clamp((distFromPad - 110) / 180, 0, 1);

    const n1 = fbm2D(wx * 0.0022, planet.textureSeed * 0.13, planet.textureSeed, 4);
    const n2 = ridgedNoise2D(wx * 0.0052, planet.textureSeed * 0.27, planet.textureSeed + 41, 3);
    const rawH = (n1 * 0.65 + n2 * 0.35 - 0.45) * amp;
    heights[i] = rawH * padFlatten;
  }

  // Generate surface discovery sites (relics, monoliths, mineral veins)
  const sites = [];
  const discoveryKeys = planet.surfaceDiscoveries && planet.surfaceDiscoveries.length > 0
    ? planet.surfaceDiscoveries
    : [`${planet.id}-sample-1`, `${planet.id}-sample-2`];

  const sitePositions = [1180, 2120, 2740];
  for (let i = 0; i < discoveryKeys.length; i++) {
    const sx = sitePositions[i] + Math.round((rng() - 0.5) * 180);
    sites.push({
      id: `${planet.id}-site-${i}`,
      discoveryKey: discoveryKeys[i],
      x: sx,
      y: sampleHeight(heights, sx, step),
      kind: i === discoveryKeys.length - 1 ? 'monolith' : 'specimen',
      scanned: false,
      progress: 0,
      label: i === discoveryKeys.length - 1 ? 'ANCIENT RELIC' : 'CORE SPECIMEN',
      pulsePhase: rng() * Math.PI * 2,
    });
  }

  // Surface hazards (thermal vents, cryo geysers, crystal arcs)
  const hazards = [];
  const hazardSpots = [860, 1520, 1840, 2460];
  for (const hxBase of hazardSpots) {
    const hx = hxBase + Math.round((rng() - 0.5) * 100);
    hazards.push({
      x: hx,
      y: sampleHeight(heights, hx, step),
      period: 3.4 + rng() * 1.8,
      phase: rng() * Math.PI * 2,
      activeHeight: 82 + rng() * 44,
      erupting: false,
    });
  }

  // Decorative foreground rocks / spires for rich horizon silhouette
  const props = [];
  for (let i = 0; i < 42; i++) {
    const px = 120 + rng() * (length - 240);
    if (Math.abs(px - 420) < 95) continue;
    props.push({
      x: px,
      y: sampleHeight(heights, px, step),
      scale: 0.65 + rng() * 1.35,
      variant: Math.floor(rng() * 3),
    });
  }

  const startX = 465;
  const startY = sampleHeight(heights, startX, step);

  return {
    planet,
    biome,
    length,
    step,
    heights,
    padX: 390,
    padY: sampleHeight(heights, 390, step),
    sites,
    hazards,
    props,
    rover: {
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      angle: 0,
      facing: 1,
      grounded: true,
      jumping: false,
      drilling: false,
      drillTarget: null,
      wheelPhase: 0,
      battery: specs.roverMaxBattery,
      maxBattery: specs.roverMaxBattery,
      integrity: 100,
      particles: [],
      pulseWaves: [],
    },
    cameraX: startX,
    time: 0,
    samplesCollectedThisDrop: 0,
    statusMessage: `DEPLOYED ON ${planet.name.toUpperCase()} — DRIVE TO SIGNAL SPIKES & HOLD SPACE TO CORE-SCAN`,
  };
}

export function sampleHeight(heights, wx, step = ROVER_CONFIG.terrainStep) {
  const clamped = clamp(wx, 0, (heights.length - 1) * step);
  const fIdx = clamped / step;
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(heights.length - 1, i0 + 1);
  const t = fIdx - i0;
  return heights[i0] + (heights[i1] - heights[i0]) * t;
}

export function sampleSlopeAngle(heights, wx, step = ROVER_CONFIG.terrainStep) {
  const hL = sampleHeight(heights, wx - 16, step);
  const hR = sampleHeight(heights, wx + 16, step);
  return Math.atan2(hR - hL, 32);
}

export function triggerRoverPing(surface, audio) {
  surface.rover.pulseWaves.push({
    x: surface.rover.x,
    y: surface.rover.y - 20,
    radius: 18,
    maxRadius: 560,
    alpha: 1,
  });
  if (audio) audio.playScanPulse();
}

export function stepSurfaceExpedition(state, input, dt, onSurfaceDiscovery, audio) {
  const surface = state.surface;
  if (!surface) return;

  const { rover, heights, step, length, sites, hazards } = surface;
  const specs = state.specs;
  surface.time += dt;

  // Horizontal drive control
  let drive = 0;
  if (input.left) drive -= 1;
  if (input.right) drive += 1;

  if (drive !== 0 && rover.battery > 0.2) {
    rover.facing = drive > 0 ? 1 : -1;
    const accel = rover.grounded ? ROVER_CONFIG.driveAccel : ROVER_CONFIG.driveAccel * 0.52;
    rover.vx += drive * accel * dt;
    rover.battery = Math.max(0, rover.battery - ROVER_CONFIG.batteryDrainMove * dt);
  } else if (rover.grounded) {
    rover.vx *= Math.pow(0.84, dt * 60);
  } else {
    rover.vx *= Math.pow(0.985, dt * 60);
  }
  rover.vx = clamp(rover.vx, -ROVER_CONFIG.maxSpeed, ROVER_CONFIG.maxSpeed);

  // Jump jets (W / Up / Shift)
  rover.jumping = false;
  if ((input.up || input.boost) && rover.battery > 0.5) {
    rover.vy -= specs.roverJumpThrust * dt;
    rover.grounded = false;
    rover.jumping = true;
    rover.battery = Math.max(0, rover.battery - ROVER_CONFIG.batteryDrainJump * dt);
    if (rover.particles.length < 140) {
      rover.particles.push({
        x: rover.x - rover.facing * 8,
        y: rover.y - 6,
        vx: rover.vx * 0.3 + (Math.random() - 0.5) * 40,
        vy: 90 + Math.random() * 70,
        color: '#6ff2ff',
        life: 0.34,
        maxLife: 0.34,
        size: 3.1,
      });
    }
  }

  // Gravity & terrain integration
  rover.vy += ROVER_CONFIG.gravity * dt;
  rover.x = clamp(rover.x + rover.vx * dt, 70, length - 90);
  rover.y += rover.vy * dt;

  const groundY = sampleHeight(heights, rover.x, step);
  if (rover.y >= groundY) {
    rover.y = groundY;
    rover.vy = 0;
    rover.grounded = true;
    const targetSlope = sampleSlopeAngle(heights, rover.x, step);
    rover.angle += (targetSlope - rover.angle) * Math.min(1, dt * 12);
    rover.wheelPhase += (rover.vx * dt) / 10;
  } else {
    rover.grounded = false;
    rover.angle *= 0.94;
  }

  // Recharging when parked next to the Lander Pod
  if (Math.abs(rover.x - surface.padX) < 88) {
    rover.battery = Math.min(rover.maxBattery, rover.battery + 28 * dt);
    rover.integrity = Math.min(100, rover.integrity + 18 * dt);
  }

  // Update hazards (geyser / thermal vent cycles)
  for (const hz of hazards) {
    const cycle = (surface.time + hz.phase) % hz.period;
    hz.erupting = cycle > hz.period * 0.56;
    if (hz.erupting) {
      const dx = Math.abs(rover.x - hz.x);
      const heightAbove = hz.y - rover.y;
      if (dx < 26 && heightAbove < hz.activeHeight) {
        rover.vy = -215;
        rover.integrity = Math.max(10, rover.integrity - 18 * dt);
        surface.statusMessage = 'THERMAL VENT UPDRAFT — USE JUMP JETS TO VAULT HAZARDS';
      }
    }
  }

  // Core drilling / harmonic site scanning
  let nearestSite = null;
  for (const site of sites) {
    site.pulsePhase += dt * 2.6;
    if (site.scanned) continue;
    if (Math.abs(rover.x - site.x) < ROVER_CONFIG.drillRange) {
      nearestSite = site;
      break;
    }
  }

  if (nearestSite && (input.scanHold || input.interactHold) && rover.battery > 0.2) {
    rover.drilling = true;
    rover.drillTarget = nearestSite;
    rover.battery = Math.max(0, rover.battery - ROVER_CONFIG.batteryDrainDrill * dt);
    nearestSite.progress = Math.min(1, nearestSite.progress + dt / specs.roverDrillTime);
    surface.statusMessage = `EXTRACTING ${nearestSite.label} · ${Math.round(nearestSite.progress * 100)}%`;

    if (Math.random() < 0.7 && rover.particles.length < 140) {
      rover.particles.push({
        x: nearestSite.x + (Math.random() - 0.5) * 18,
        y: nearestSite.y - 12,
        vx: (Math.random() - 0.5) * 90,
        vy: -55 - Math.random() * 80,
        color: '#ffe29a',
        life: 0.45,
        maxLife: 0.45,
        size: 2.5,
      });
    }
    if (audio) audio.playLockTick(nearestSite.progress);

    if (nearestSite.progress >= 1) {
      nearestSite.scanned = true;
      rover.drilling = false;
      rover.drillTarget = null;
      surface.samplesCollectedThisDrop += 1;
      surface.planet.surfaceSamplesFound = sites.filter((s) => s.scanned).length;
      if (surface.planet.surfaceSamplesFound >= sites.length) {
        surface.planet.surfaceSurveyed = true;
      }
      surface.statusMessage = `SPECIMEN ARCHIVED (${surface.planet.surfaceSamplesFound}/${sites.length}) — RETURN TO LANDER OR PRESS E TO LAUNCH`;
      if (onSurfaceDiscovery) {
        onSurfaceDiscovery(nearestSite.discoveryKey, surface.planet);
      }
    }
  } else {
    rover.drilling = false;
    rover.drillTarget = null;
  }

  // Update particles and sonar waves
  for (let i = rover.particles.length - 1; i >= 0; i--) {
    const p = rover.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) rover.particles.splice(i, 1);
  }
  for (let i = rover.pulseWaves.length - 1; i >= 0; i--) {
    const w = rover.pulseWaves[i];
    w.radius += 520 * dt;
    w.alpha = Math.max(0, 1 - w.radius / w.maxRadius);
    if (w.radius >= w.maxRadius) rover.pulseWaves.splice(i, 1);
  }

  // Smooth horizontal camera follow with forward look-ahead
  const targetCamX = rover.x + rover.facing * 90;
  surface.cameraX += (targetCamX - surface.cameraX) * Math.min(1, dt * 5.2);
}
