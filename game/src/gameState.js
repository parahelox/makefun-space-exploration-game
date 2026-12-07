// Central state machine: solar flare cycles, contracts, branching anomaly encounters & showcase presets.

import { getAnomalyEncounter } from './anomalies.js';
import { SECTOR_BLUEPRINTS, SIMULATION } from './config.js';
import { createDistressBeacon, createSectorContracts } from './contracts.js';
import { getDiscoveryEntry } from './discoveries.js';
import { createSurfaceExpedition, sampleHeight, triggerRoverPing } from './roverSurface.js';
import { createScannerState } from './scanner.js';
import { generateSector, updateBodyOrbits } from './sectors.js';
import { createShip, spawnFloater } from './shipPhysics.js';
import { computeShipSpecs, createInitialUpgrades } from './upgrades.js';

export function createGameState(sectorIndex = 0) {
  const sector = generateSector(sectorIndex);
  sector.distress = createDistressBeacon(sector);
  const upgrades = createInitialUpgrades();
  const discoveryBonuses = {};
  const specs = computeShipSpecs(upgrades, discoveryBonuses);

  const spoke = sector.bodies.find((b) => b.kind === 'station') ?? sector.bodies[0];
  const ship = createShip(spoke.x + 145, spoke.y - 45);
  ship.angle = -0.35;

  const firstWp = sector.bodies[1]?.id ?? null;
  return {
    mode: 'title',
    sectorIndex,
    sector,
    ship,
    upgrades,
    discoveryBonuses,
    specs,
    scanner: createScannerState(),
    surface: null,
    contracts: createSectorContracts(sectorIndex, sector),
    resources: { data: 25, ore: 12, totalDiscoveries: 0, sectorsCleared: 0 },
    expeditionLog: [],
    discoveredKeys: new Set(),
    activeToast: null,
    activeEncounter: null,
    waypointBodyId: firstWp,
    routeChain: firstWp ? [firstWp] : [],
    camera: { x: ship.x, y: ship.y, zoom: 0.92, targetZoom: 0.92 },
    solarCycle: {
      timer: SIMULATION.solarCycleDuration,
      duration: SIMULATION.solarCycleDuration,
      cycleNumber: 1,
      waveActive: false,
      waveRadius: 0,
    },
    elapsed: 0,
    muted: false,
    announcement: 'Vela Drift ready. Launch expedition from Oakhaven Spoke.',
  };
}

export function selectRouteWaypoint(state, bodyId, append = false) {
  if (!bodyId) return;
  if (append) {
    if (!state.routeChain.includes(bodyId)) {
      state.routeChain = [...state.routeChain.slice(-3), bodyId];
    }
  } else {
    state.routeChain = [bodyId];
  }
  state.waypointBodyId = state.routeChain[0] || bodyId;
}

export function recordDiscovery(state, discoveryKey, sourceBody, audio, allowEncounter = true) {
  const uniqueId = `${state.sectorIndex}:${discoveryKey}`;
  if (state.discoveredKeys.has(uniqueId)) return;

  const entry = getDiscoveryEntry(discoveryKey, sourceBody?.name ?? 'Frontier Site');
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
    if (state.sector.triangulationClues >= 2) {
      for (const b of state.sector.bodies) {
        if (b.isHidden && !b.revealed) {
          b.revealed = true;
          b.echoPulse = 1;
          selectRouteWaypoint(state, b.id, false);
        }
      }
    }
  }

  if (entry.gateKey) state.sector.gateKeys += 1;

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
  if (state.expeditionLog.length > SIMULATION.maxLogEntries) state.expeditionLog.pop();

  state.activeToast = { ...logItem, life: 5.2, maxLife: 5.2 };
  state.announcement = `Discovery logged: ${entry.title}. ${entry.effectTag}.`;
  spawnFloater(state.ship, sourceBody?.x ?? state.ship.x, (sourceBody?.y ?? state.ship.y) - (sourceBody?.radius || 20) - 18, `+${entry.data} DATA`, entry.color);

  if (allowEncounter && state.mode === 'space') {
    const enc = getAnomalyEncounter(discoveryKey);
    if (enc) state.activeEncounter = enc;
  }

  if (audio) audio.playDiscoveryChord();
  if (entry.grandRelic) {
    state.resources.sectorsCleared = SECTOR_BLUEPRINTS.length;
    state.mode = 'victory';
  }
}

export function stepSolarCycle(state, dt, audio) {
  const sc = state.solarCycle;
  if (state.mode !== 'space' && state.mode !== 'chart' && state.mode !== 'upgrades') return;

  sc.timer -= dt;
  if (sc.timer <= 0 && !sc.waveActive) {
    sc.waveActive = true;
    sc.waveRadius = state.sector.star.radius + 40;
    sc.timer = 0;
    if (audio) audio.playFlareWarning();
  }

  if (sc.waveActive) {
    sc.waveRadius += SIMULATION.flareWaveSpeed * dt;
    const shipR = Math.hypot(state.ship.x, state.ship.y);
    if (Math.abs(shipR - sc.waveRadius) < SIMULATION.flareWaveThickness * 0.5 && !state.ship.inShadow) {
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
  if (!planet?.landable) return false;
  state.activeEncounter = null;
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
  const next = state.sectorIndex + 1;
  if (next >= SECTOR_BLUEPRINTS.length) {
    state.mode = 'victory';
    return;
  }
  state.sectorIndex = next;
  state.resources.sectorsCleared = Math.max(state.resources.sectorsCleared, next);
  state.sector = generateSector(next);
  state.sector.distress = createDistressBeacon(state.sector);
  state.contracts = createSectorContracts(next, state.sector);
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
  state.ship.floaters = [];
  state.scanner = createScannerState();
  state.activeEncounter = null;
  selectRouteWaypoint(state, state.sector.bodies[1]?.id ?? null, false);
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
  if (!shotName) return;

  if (shotName === 'cover') {
    state.mode = 'space';
    updateBodyOrbits(state.sector.bodies, 0);
    const oakhaven = state.sector.bodies.find((b) => b.id === 'oakhaven');
    const thalassa = state.sector.bodies.find((b) => b.id === 'thalassa');
    const pyrite = state.sector.bodies.find((b) => b.id === 'pyrite');
    const saffron = state.sector.bodies.find((b) => b.id === 'saffron');
    const pell = state.sector.bodies.find((b) => b.id === 'pell');

    oakhaven.scanned = true;
    thalassa.scanned = true;
    pyrite.scanned = true;
    thalassa.surfaceSamplesFound = 1;
    recordDiscovery(state, 'oakhaven-orbital', oakhaven, null, false);
    recordDiscovery(state, 'thalassa-orbital', thalassa, null, false);
    recordDiscovery(state, 'thalassa-surface-1', thalassa, null, false);
    recordDiscovery(state, 'pyrite-orbital', pyrite, null, false);

    // Panoramic orbital alignment showcasing Thalassa Glass, Pell, Saffron Ring & Oakhaven Spoke cleanly
    thalassa.x = saffron.x - 420;
    thalassa.y = saffron.y + 62;
    oakhaven.x = saffron.x - 245;
    oakhaven.y = saffron.y - 178;
    pell.x = saffron.x - 165;
    pell.y = saffron.y + 215;

    // Position crystal asteroids & SOS probe for rich world density
    if (state.sector.asteroids.length > 4) {
      const a0 = state.sector.asteroids[0];
      a0.x = saffron.x + 210;
      a0.y = saffron.y + 152;
      a0.rich = true;
      a0.mined = false;
      a0.radius = 20;
      const a1 = state.sector.asteroids[1];
      a1.x = saffron.x - 35;
      a1.y = saffron.y - 190;
      a1.rich = true;
      a1.mined = false;
      a1.radius = 16;
    }

    state.ship.x = saffron.x - 245;
    state.ship.y = saffron.y + 52;
    // Tangential gravity-skim velocity arching gracefully above Saffron Ring's upper atmosphere
    state.ship.vx = 104;
    state.ship.vy = -172;
    state.ship.angle = -0.34;
    state.ship.thrusting = true;
    state.ship.boosting = false;
    state.ship.fuel = 74;
    state.ship.hull = 94;
    state.ship.heat = 18;
    state.resources.data = 162;
    state.resources.ore = 58;
    selectRouteWaypoint(state, saffron.id, false);
    state.contracts[0].done = true;
    state.contracts[1].done = true;
    state.solarCycle.timer = 64;
    state.ship.floaters = [
      { x: state.ship.x - 36, y: state.ship.y - 34, text: '+14 ORE EXTRACTED', color: '#7cf7ff', life: 2.0, maxLife: 2.2 },
    ];
    state.ship.lootShards = [
      { x: state.ship.x - 62, y: state.ship.y + 42, color: '#7cf7ff', ore: 5, fuel: 0, life: 12 },
      { x: state.ship.x - 84, y: state.ship.y + 24, color: '#ffe29a', ore: 4, fuel: 10, life: 12 },
    ];

    state.ship.trail = [];
    for (let i = 0; i < 38; i++) {
      const t = i / 37;
      const back = (1 - t) * 280;
      state.ship.trail.push({
        x: state.ship.x - back * 0.9 - Math.sin(t * 2.4) * 16,
        y: state.ship.y + back * 0.4 + (1 - t) * 24,
        boost: i > 30,
        alpha: 0.14 + t * 0.86,
      });
    }
    for (let i = 0; i < 24; i++) {
      const back = 22 + i * 5.2;
      state.ship.particles.push({
        x: state.ship.x - Math.cos(state.ship.angle) * back + (Math.random() - 0.5) * 9,
        y: state.ship.y - Math.sin(state.ship.angle) * back + (Math.random() - 0.5) * 9,
        vx: -90,
        vy: 30,
        color: i < 8 ? '#ffe29a' : '#58f7f0',
        life: 0.28,
        maxLife: 0.36,
        size: 4.5 - i * 0.12,
      });
    }

    state.scanner.pulses.push({ x: state.ship.x, y: state.ship.y, radius: 245, maxRadius: 920, speed: 860, hitIds: new Set(['saffron']), alpha: 0.76 });
    state.scanner.echoes.push({
      bodyId: pell.id,
      name: pell.name,
      x: pell.x,
      y: pell.y,
      angle: Math.atan2(pell.y - state.ship.y, pell.x - state.ship.x),
      dist: Math.round(Math.hypot(pell.x - state.ship.x, pell.y - state.ship.y)),
      color: '#ffd074',
      life: 2.1,
      maxLife: 2.6,
      radius: pell.radius + 20,
    });
    saffron.scanProgress = 0.72;
    state.scanner.activeBeamTarget = saffron;
    state.scanner.oscilloscopeEnergy = 0.96;
    state.scanner.lastPingSummary = 'ORBITAL SCAN: SAFFRON RING 72%';
    state.activeToast = null;
    state.activeEncounter = null;

    state.camera.x = saffron.x - 108;
    state.camera.y = saffron.y + 18;
    state.camera.zoom = 0.86;
    state.camera.targetZoom = 0.86;
    return;
  }

  if (shotName === 'surface') {
    updateBodyOrbits(state.sector.bodies, 0);
    const thalassa = state.sector.bodies.find((b) => b.id === 'thalassa');
    const oakhaven = state.sector.bodies.find((b) => b.id === 'oakhaven');
    thalassa.scanned = true;
    oakhaven.scanned = true;
    recordDiscovery(state, 'oakhaven-orbital', oakhaven, null, false);
    recordDiscovery(state, 'thalassa-orbital', thalassa, null, false);
    recordDiscovery(state, 'thalassa-surface-1', thalassa, null, false);

    deploySurfaceRover(state, thalassa, null);
    const surf = state.surface;
    const site = surf.sites[0];
    surf.padX = site.x - 320;
    surf.padY = sampleHeight(surf.heights, surf.padX, surf.step);
    surf.hazards[0].x = site.x + 170;
    surf.hazards[0].y = sampleHeight(surf.heights, surf.hazards[0].x, surf.step);
    surf.hazards[0].erupting = true;

    surf.rover.x = site.x - 86;
    surf.rover.y = sampleHeight(surf.heights, surf.rover.x, surf.step);
    surf.rover.facing = 1;
    surf.rover.battery = 84;
    surf.rover.drilling = true;
    surf.rover.drillTarget = site;
    site.progress = 0.76;
    surf.cameraX = surf.rover.x - 20;
    surf.time = 6.2;
    triggerRoverPing(surf, null);
    surf.rover.pulseWaves[0].radius = 235;
    surf.rover.pulseWaves[0].alpha = 0.62;
    for (let i = 0; i < 14; i++) {
      surf.rover.particles.push({
        x: site.x + (Math.random() - 0.5) * 28,
        y: site.y - 34 + (Math.random() - 0.5) * 24,
        vx: 0,
        vy: 0,
        color: i % 2 === 0 ? '#fff0b8' : '#7cfcf6',
        life: 0.35,
        maxLife: 0.45,
        size: 3.4,
      });
    }
    surf.statusMessage = 'CORE DRILLING PRISM SPIRE · 76% · SAMPLES 1/2';
    // Leave aurora sky & giant ringed horizon completely unobstructed!
    state.activeToast = null;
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
    const gate = state.sector.bodies.find((b) => b.id === 'meridian-gate');

    for (const b of [oakhaven, thalassa, saffron, bramwell, relay]) b.scanned = true;
    recordDiscovery(state, 'oakhaven-orbital', oakhaven, null, false);
    recordDiscovery(state, 'thalassa-orbital', thalassa, null, false);
    recordDiscovery(state, 'saffron-orbital', saffron, null, false);
    recordDiscovery(state, 'bramwell-orbital', bramwell, null, false);
    recordDiscovery(state, 'relay-orbital', relay, null, false);

    state.upgrades.ionDrive = 2;
    state.upgrades.fuelTanks = 1;
    state.upgrades.spectrometer = 1;
    state.upgrades.coronaScoop = 1;
    state.specs = computeShipSpecs(state.upgrades, state.discoveryBonuses);

    state.ship.x = oakhaven.x + 95;
    state.ship.y = oakhaven.y + 185;
    state.ship.fuel = 88;
    state.ship.hull = 92;
    state.resources.data = 185;
    state.resources.ore = 68;
    state.contracts[0].done = true;
    state.contracts[2].done = true;
    state.routeChain = [saffron.id, umbral.id, gate.id];
    state.waypointBodyId = umbral.id;
    state.activeToast = null;
    state.activeEncounter = null;
    state.mode = 'chart';
    return;
  }

  if (shotName === 'frontier') {
    state.sectorIndex = 1;
    state.sector = generateSector(1);
    state.sector.distress = createDistressBeacon(state.sector);
    state.contracts = createSectorContracts(1, state.sector);
    updateBodyOrbits(state.sector.bodies, 0);
    state.upgrades.ionDrive = 2;
    state.upgrades.fuelTanks = 2;
    state.upgrades.spectrometer = 2;
    state.upgrades.coronaScoop = 1;
    state.upgrades.ablativeHull = 2;
    state.specs = computeShipSpecs(state.upgrades, state.discoveryBonuses);

    const reef = state.sector.bodies.find((b) => b.id === 'reef-1');
    const giant = state.sector.bodies.find((b) => b.id === 'giant-1');
    const astrolabe = state.sector.bodies.find((b) => b.id === 'astrolabe-1');
    const sing = state.sector.bodies.find((b) => b.id === 'singularity-1');
    const gate = state.sector.bodies.find((b) => b.kind === 'gate');
    sing.revealed = true;
    sing.scanned = true;
    reef.scanned = true;
    giant.scanned = true;
    astrolabe.scanned = true;

    // Frame Cobalt Atoll & its emerald shadow shelter cone cleanly ahead of the fiery flare wave
    reef.x = sing.x - 285;
    reef.y = sing.y - 188;
    if (gate) {
      gate.x = sing.x + 285;
      gate.y = sing.y - 95;
    }

    recordDiscovery(state, 'cobalt-reef', reef, null, false);
    recordDiscovery(state, 'indigo-giant', giant, null, false);
    recordDiscovery(state, 'observatory-hulk', astrolabe, null, false);
    recordDiscovery(state, 'umbral-orbital', sing, null, true);

    state.ship.x = sing.x - 215;
    state.ship.y = sing.y + 72;
    state.ship.vx = 132;
    state.ship.vy = -138;
    state.ship.angle = -0.46;
    state.ship.thrusting = true;
    state.ship.boosting = true;
    state.ship.fuel = 68;
    state.ship.hull = 114;
    state.ship.heat = 42;
    state.resources.data = 290;
    state.resources.ore = 104;
    state.contracts[0].done = true;
    state.contracts[2].done = true;
    state.solarCycle.timer = 12;
    state.solarCycle.waveActive = true;
    state.solarCycle.waveRadius = Math.hypot(sing.x, sing.y) - 395;
    selectRouteWaypoint(state, gate ? gate.id : sing.id, false);
    state.ship.floaters = [
      { x: sing.x, y: sing.y - 112, text: '+95 DATA · GATE KEY DECODED', color: '#ffe29a', life: 2.0, maxLife: 2.2 },
    ];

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
    state.scanner.pulses.push({ x: state.ship.x, y: state.ship.y, radius: 300, maxRadius: 1200, speed: 860, hitIds: new Set(), alpha: 0.65 });
    state.scanner.oscilloscopeEnergy = 1.08;
    state.scanner.lastPingSummary = 'KEYS 2/2 · MERIDIAN GATE II ACTIVE';
    state.activeToast = null;
    state.activeEncounter = getAnomalyEncounter('umbral-orbital');
    state.camera.x = sing.x - 10;
    state.camera.y = sing.y - 15;
    state.camera.zoom = 0.86;
    state.camera.targetZoom = 0.86;
    state.mode = 'space';
  }
}
