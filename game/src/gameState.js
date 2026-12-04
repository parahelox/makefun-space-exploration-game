// Central state machine, solar flare cycle clock, expedition log, sector jumps, and showcase presets.

import { SECTOR_BLUEPRINTS, SIMULATION } from './config.js';
import { getDiscoveryEntry } from './discoveries.js';
import { createSurfaceExpedition, sampleHeight, triggerRoverPing } from './roverSurface.js';
import { createScannerState, triggerScanPulse } from './scanner.js';
import { generateSector, updateBodyOrbits } from './sectors.js';
import { createShip } from './shipPhysics.js';
import { computeShipSpecs, createInitialUpgrades } from './upgrades.js';

export function createGameState(sectorIndex = 0) {
  const sector = generateSector(sectorIndex);
  const upgrades = createInitialUpgrades();
  const discoveryBonuses = {};
  const specs = computeShipSpecs(upgrades, discoveryBonuses);

  // Spawn near Oakhaven Spoke with a clear sightline toward Thalassa Glass and Vela-A
  const spoke = sector.bodies.find((b) => b.kind === 'station') ?? sector.bodies[0];
  const ship = createShip(spoke.x + 145, spoke.y - 45);
  ship.angle = -0.35;

  return {
    mode: 'title', // 'title' | 'space' | 'surface' | 'chart' | 'upgrades' | 'victory' | 'stranded'
    sectorIndex,
    sector,
    ship,
    upgrades,
    discoveryBonuses,
    specs,
    scanner: createScannerState(),
    surface: null,
    resources: {
      data: 25,
      ore: 12,
      totalDiscoveries: 0,
      sectorsCleared: 0,
    },
    expeditionLog: [],
    discoveredKeys: new Set(),
    activeToast: null,
    waypointBodyId: sector.bodies[1]?.id ?? null,
    camera: {
      x: ship.x,
      y: ship.y,
      zoom: 0.92,
      targetZoom: 0.92,
    },
    solarCycle: {
      timer: SIMULATION.solarCycleDuration,
      duration: SIMULATION.solarCycleDuration,
      cycleNumber: 1,
      waveActive: false,
      waveRadius: 0,
      hitThisWave: false,
    },
    elapsed: 0,
    muted: false,
    announcement: 'Vela Drift ready. Launch expedition from Oakhaven Spoke.',
  };
}

export function recordDiscovery(state, discoveryKey, sourceBody, audio) {
  const uniqueId = `${state.sectorIndex}:${discoveryKey}`;
  const already = state.discoveredKeys.has(uniqueId);
  const entry = getDiscoveryEntry(discoveryKey, sourceBody?.name ?? 'Frontier Site');

  if (!already) {
    state.discoveredKeys.add(uniqueId);
    state.resources.totalDiscoveries += 1;
    state.resources.data += entry.data;
    state.resources.ore += entry.ore;
    state.ship.fuel = Math.min(state.specs.maxFuel, state.ship.fuel + (entry.fuel || 0));

    if (entry.bonus) {
      for (const [k, v] of Object.entries(entry.bonus)) {
        state.discoveryBonuses[k] = (state.discoveryBonuses[k] || 0) + v;
      }
      state.specs = computeShipSpecs(state.upgrades, state.discoveryBonuses);
    }

    if (entry.triangulates) {
      state.sector.triangulationClues += 1;
      if (sourceBody) {
        state.sector.triangulationOrigins.push({ x: sourceBody.x, y: sourceBody.y, name: sourceBody.name });
      }
      // Triangulating 2+ clues reveals the hidden outer-rim singularity on the Star Chart
      if (state.sector.triangulationClues >= 2) {
        for (const b of state.sector.bodies) {
          if (b.isHidden && !b.revealed) {
            b.revealed = true;
            b.echoPulse = 1;
            state.waypointBodyId = b.id;
          }
        }
      }
    }

    if (entry.gateKey) {
      state.sector.gateKeys += 1;
    }

    const logItem = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      sectorCode: state.sector.code,
      siteName: sourceBody?.name ?? 'Deep Space',
      title: entry.title,
      category: entry.category,
      color: entry.color,
      effectTag: entry.effectTag,
      summary: entry.summary,
      data: entry.data,
      ore: entry.ore,
      cycle: state.solarCycle.cycleNumber,
    };

    state.expeditionLog.unshift(logItem);
    if (state.expeditionLog.length > SIMULATION.maxLogEntries) {
      state.expeditionLog.pop();
    }

    state.activeToast = {
      ...logItem,
      life: 5.5,
      maxLife: 5.5,
    };
    state.announcement = `Discovery logged: ${entry.title}. ${entry.effectTag}.`;

    if (audio) audio.playDiscoveryChord();

    if (entry.grandRelic) {
      state.resources.sectorsCleared = SECTOR_BLUEPRINTS.length;
      state.mode = 'victory';
    }
  }
}

export function stepSolarCycle(state, dt, audio) {
  const sc = state.solarCycle;
  if (state.mode !== 'space' && state.mode !== 'chart' && state.mode !== 'upgrades') {
    return;
  }

  sc.timer -= dt;
  if (sc.timer <= 0 && !sc.waveActive) {
    sc.waveActive = true;
    sc.waveRadius = state.sector.star.radius + 40;
    sc.hitThisWave = false;
    sc.timer = 0;
    if (audio) audio.playFlareWarning();
  }

  if (sc.waveActive) {
    sc.waveRadius += SIMULATION.flareWaveSpeed * dt;
    const shipR = Math.hypot(state.ship.x, state.ship.y);
    const inWave = Math.abs(shipR - sc.waveRadius) < SIMULATION.flareWaveThickness * 0.5;
    if (inWave && !state.ship.inShadow) {
      state.ship.heat = Math.min(state.specs.maxHeat, state.ship.heat + 28 * dt);
      state.ship.hull = Math.max(0, state.ship.hull - 14 * state.specs.flareDamageScale * dt);
      state.ship.shake = Math.max(state.ship.shake, 4.2);
    }

    if (sc.waveRadius > SIMULATION.sectorRadius + 400) {
      sc.waveActive = false;
      sc.waveRadius = 0;
      sc.cycleNumber += 1;
      sc.timer = sc.duration;
    }
  }
}

export function deploySurfaceRover(state, planet, audio) {
  if (!planet || !planet.landable) return false;
  state.surface = createSurfaceExpedition(planet, state.specs);
  state.mode = 'surface';
  state.announcement = `Deployed surface rover on ${planet.name}.`;
  if (audio) audio.playDockChime();
  return true;
}

export function launchRoverToOrbit(state, audio) {
  if (!state.surface) return;
  const planet = state.surface.planet;
  state.surface = null;
  state.mode = 'space';
  state.ship.x = planet.x + planet.radius + 54;
  state.ship.y = planet.y - 24;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.announcement = `Returned to orbit above ${planet.name}.`;
  if (audio) audio.playDockChime();
}

export function jumpToNextSector(state, audio) {
  const nextIndex = state.sectorIndex + 1;
  if (nextIndex >= SECTOR_BLUEPRINTS.length) {
    state.mode = 'victory';
    return;
  }

  state.sectorIndex = nextIndex;
  state.resources.sectorsCleared = Math.max(state.resources.sectorsCleared, nextIndex);
  state.sector = generateSector(nextIndex);
  const spoke = state.sector.bodies.find((b) => b.kind === 'station') ?? state.sector.bodies[0];
  state.ship.x = spoke.x + 150;
  state.ship.y = spoke.y - 40;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.ship.fuel = state.specs.maxFuel;
  state.ship.hull = state.specs.maxHull;
  state.ship.heat = 0;
  state.ship.trail = [];
  state.ship.particles = [];
  state.scanner = createScannerState();
  state.waypointBodyId = state.sector.bodies[1]?.id ?? null;
  state.solarCycle.timer = state.solarCycle.duration;
  state.solarCycle.waveActive = false;
  state.camera.x = state.ship.x;
  state.camera.y = state.ship.y;
  state.mode = 'space';

  state.activeToast = {
    title: `ARRIVED: ${state.sector.name.toUpperCase()}`,
    category: state.sector.code,
    siteName: state.sector.starName,
    color: '#76baff',
    effectTag: 'NEW FRONTIER CHARTED',
    summary: state.sector.description,
    life: 5.5,
    maxLife: 5.5,
  };
  if (audio) audio.playDiscoveryChord();
}

export function applyShowcasePreset(state, shotName) {
  // Deterministic live-engine scenes for automated visual inspection and screenshot capture.
  if (!shotName) return;

  if (shotName === 'cover') {
    state.mode = 'space';
    updateBodyOrbits(state.sector.bodies, 0);
    // Log 3 genuine discoveries so the Expedition Log and bonuses are alive
    const oakhaven = state.sector.bodies.find((b) => b.id === 'oakhaven');
    const thalassa = state.sector.bodies.find((b) => b.id === 'thalassa');
    const pyrite = state.sector.bodies.find((b) => b.id === 'pyrite');
    const saffron = state.sector.bodies.find((b) => b.id === 'saffron');
    const pell = state.sector.bodies.find((b) => b.id === 'pell');

    oakhaven.scanned = true;
    thalassa.scanned = true;
    pyrite.scanned = true;
    recordDiscovery(state, 'oakhaven-orbital', oakhaven, null);
    recordDiscovery(state, 'thalassa-orbital', thalassa, null);
    recordDiscovery(state, 'pyrite-orbital', pyrite, null);

    // Position MSV Calyx-3 gliding past Saffron Ring with Pell & Thalassa in frame
    state.ship.x = saffron.x - 295;
    state.ship.y = saffron.y + 115;
    state.ship.vx = 148;
    state.ship.vy = -52;
    state.ship.angle = -0.34;
    state.ship.thrusting = true;
    state.ship.boosting = false;
    state.ship.fuel = 74;
    state.ship.hull = 94;
    state.ship.heat = 18;
    state.resources.data = 128;
    state.resources.ore = 46;
    state.waypointBodyId = saffron.id;
    state.solarCycle.timer = 64;

    // Populate real drift ribbon & exhaust plumes
    state.ship.trail = [];
    for (let i = 0; i < 36; i++) {
      const t = i / 35;
      const back = (1 - t) * 290;
      state.ship.trail.push({
        x: state.ship.x - back * 0.91 - Math.sin(t * 2.2) * 18,
        y: state.ship.y + back * 0.36 + (1 - t) * 26,
        boost: i > 28,
        alpha: 0.15 + t * 0.85,
      });
    }
    for (let i = 0; i < 24; i++) {
      const back = 18 + i * 5.2;
      state.ship.particles.push({
        x: state.ship.x - Math.cos(state.ship.angle) * back + (Math.random() - 0.5) * 9,
        y: state.ship.y - Math.sin(state.ship.angle) * back + (Math.random() - 0.5) * 9,
        vx: -90,
        vy: 30,
        color: i < 8 ? '#ffe29a' : '#4ce8e0',
        life: 0.25,
        maxLife: 0.35,
        size: 4.2 - i * 0.12,
      });
    }

    // Active expanding pulse wave + orbital scan beam + answering echo on Pell
    state.scanner.pulses.push({
      x: state.ship.x,
      y: state.ship.y,
      radius: 265,
      maxRadius: 920,
      speed: 860,
      hitIds: new Set(['saffron']),
      alpha: 0.72,
    });
    state.scanner.echoes.push({
      bodyId: pell.id,
      name: pell.name,
      x: pell.x,
      y: pell.y,
      angle: Math.atan2(pell.y - state.ship.y, pell.x - state.ship.x),
      dist: Math.hypot(pell.x - state.ship.x, pell.y - state.ship.y),
      color: '#f5b94c',
      life: 1.9,
      maxLife: 2.6,
      radius: pell.radius + 26,
    });
    saffron.scanProgress = 0.68;
    state.scanner.activeBeamTarget = saffron;
    state.scanner.oscilloscopeEnergy = 0.92;
    state.scanner.lastPingSummary = 'ORBITAL SCAN: SAFFRON RING 68%';
    state.activeToast = null;

    state.camera.x = saffron.x + 28;
    state.camera.y = saffron.y + 42;
    state.camera.zoom = 0.96;
    state.camera.targetZoom = 0.96;
    return;
  }

  if (shotName === 'surface') {
    updateBodyOrbits(state.sector.bodies, 0);
    const thalassa = state.sector.bodies.find((b) => b.id === 'thalassa');
    const oakhaven = state.sector.bodies.find((b) => b.id === 'oakhaven');
    thalassa.scanned = true;
    oakhaven.scanned = true;
    recordDiscovery(state, 'oakhaven-orbital', oakhaven, null);
    recordDiscovery(state, 'thalassa-orbital', thalassa, null);

    deploySurfaceRover(state, thalassa, null);
    const surf = state.surface;
    const targetSite = surf.sites[0];
    // Bring Lander Pod within vista range behind Rover so Lander + Rover + Core Specimen + Geyser all shine together
    surf.padX = targetSite.x - 325;
    surf.padY = sampleHeight(surf.heights, surf.padX, surf.step);
    surf.hazards[0].x = targetSite.x + 175;
    surf.hazards[0].y = sampleHeight(surf.heights, surf.hazards[0].x, surf.step);
    surf.hazards[0].erupting = true;

    surf.rover.x = targetSite.x - 74;
    surf.rover.y = sampleHeight(surf.heights, surf.rover.x, surf.step);
    surf.rover.facing = 1;
    surf.rover.battery = 82;
    surf.rover.drilling = true;
    surf.rover.drillTarget = targetSite;
    targetSite.progress = 0.74;
    surf.cameraX = surf.rover.x - 18;
    surf.time = 8.4;
    triggerRoverPing(surf, null);
    surf.rover.pulseWaves[0].radius = 225;
    surf.rover.pulseWaves[0].alpha = 0.64;
    surf.statusMessage = 'EXTRACTING CORE SPECIMEN · 74% — BIOLUMINESCENT SILICA SPIRE';
    state.activeToast = {
      title: 'Luminous Kelp Lithograph',
      category: 'SURFACE SPECIMEN',
      siteName: 'Thalassa Glass',
      color: '#4ce8e0',
      effectTag: 'CORE DRILL LOCKED · +14 ORE',
      summary: 'Drilling bioluminescent silica spire beneath the orbital horizon.',
      life: 4.8,
      maxLife: 5.5,
    };
    return;
  }

  if (shotName === 'chart') {
    updateBodyOrbits(state.sector.bodies, 0);
    const oakhaven = state.sector.bodies.find((b) => b.id === 'oakhaven');
    const thalassa = state.sector.bodies.find((b) => b.id === 'thalassa');
    const saffron = state.sector.bodies.find((b) => b.id === 'saffron');
    const bramwell = state.sector.bodies.find((b) => b.id === 'bramwell');
    const relay = state.sector.bodies.find((b) => b.id === 'relay-amber');
    const umbral = state.sector.bodies.find((b) => b.id === 'umbral-well');

    for (const b of [oakhaven, thalassa, saffron, bramwell, relay]) b.scanned = true;
    recordDiscovery(state, 'oakhaven-orbital', oakhaven, null);
    recordDiscovery(state, 'thalassa-orbital', thalassa, null);
    recordDiscovery(state, 'saffron-orbital', saffron, null);
    recordDiscovery(state, 'bramwell-orbital', bramwell, null);
    recordDiscovery(state, 'relay-orbital', relay, null);

    state.upgrades.ionDrive = 1;
    state.upgrades.spectrometer = 1;
    state.upgrades.coronaScoop = 1;
    state.specs = computeShipSpecs(state.upgrades, state.discoveryBonuses);

    state.ship.x = saffron.x + 210;
    state.ship.y = saffron.y - 160;
    state.ship.fuel = 86;
    state.ship.hull = 92;
    state.resources.data = 165;
    state.resources.ore = 64;
    state.waypointBodyId = umbral.id;
    state.activeToast = null;
    state.mode = 'chart';
    return;
  }

  if (shotName === 'frontier') {
    state.sectorIndex = 1;
    state.sector = generateSector(1);
    updateBodyOrbits(state.sector.bodies, 0);
    state.upgrades.ionDrive = 2;
    state.upgrades.fuelTanks = 1;
    state.upgrades.spectrometer = 2;
    state.upgrades.coronaScoop = 1;
    state.upgrades.ablativeHull = 1;
    state.specs = computeShipSpecs(state.upgrades, state.discoveryBonuses);

    const reef = state.sector.bodies.find((b) => b.id === 'reef-1');
    const giant = state.sector.bodies.find((b) => b.id === 'giant-1');
    const astrolabe = state.sector.bodies.find((b) => b.id === 'astrolabe-1');
    const singularity = state.sector.bodies.find((b) => b.id === 'singularity-1');
    const gate = state.sector.bodies.find((b) => b.kind === 'gate');
    singularity.revealed = true;
    singularity.scanned = true;
    reef.scanned = true;
    giant.scanned = true;
    astrolabe.scanned = true;

    // Position Meridian Gate II in dramatic view across the gravitational rim
    if (gate) {
      gate.x = singularity.x + 255;
      gate.y = singularity.y - 115;
    }

    recordDiscovery(state, 'cobalt-reef', reef, null);
    recordDiscovery(state, 'indigo-giant', giant, null);
    recordDiscovery(state, 'observatory-hulk', astrolabe, null);
    recordDiscovery(state, 'umbral-orbital', singularity, null);

    state.ship.x = singularity.x - 245;
    state.ship.y = singularity.y + 105;
    state.ship.vx = 148;
    state.ship.vy = -82;
    state.ship.angle = -0.48;
    state.ship.thrusting = true;
    state.ship.boosting = true;
    state.ship.fuel = 58;
    state.ship.hull = 88;
    state.ship.heat = 38;
    state.resources.data = 260;
    state.resources.ore = 98;
    state.solarCycle.timer = 14;
    state.solarCycle.waveActive = true;
    state.solarCycle.waveRadius = Math.hypot(singularity.x, singularity.y) - 340;
    state.waypointBodyId = gate ? gate.id : singularity.id;

    state.ship.trail = [];
    for (let i = 0; i < 36; i++) {
      const t = i / 35;
      const back = (1 - t) * 280;
      state.ship.trail.push({
        x: state.ship.x - back * 0.86,
        y: state.ship.y + back * 0.5 - Math.sin(t * 2.8) * 22,
        boost: true,
        alpha: 0.14 + t * 0.86,
      });
    }
    state.scanner.pulses.push({
      x: state.ship.x,
      y: state.ship.y,
      radius: 315,
      maxRadius: 1200,
      speed: 860,
      hitIds: new Set(),
      alpha: 0.65,
    });
    state.scanner.oscilloscopeEnergy = 1.05;
    state.scanner.lastPingSummary = 'GATE KEYS 2/2 · MERIDIAN GATE II ACTIVE';
    state.camera.x = singularity.x + 15;
    state.camera.y = singularity.y + 10;
    state.camera.zoom = 0.88;
    state.camera.targetZoom = 0.88;
    state.mode = 'space';
  }
}
