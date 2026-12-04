// Procedural multi-sector star system generator with distinct biomes, orbits, nebulae, and anomalies.

import { SECTOR_BLUEPRINTS, SIMULATION } from './config.js';
import { createRng } from './prng.js';

function createPlanet(cfg) {
  return {
    id: cfg.id,
    name: cfg.name,
    subtitle: cfg.subtitle,
    kind: cfg.kind, // 'ocean' | 'gas' | 'volcanic' | 'crystal' | 'ice' | 'station' | 'derelict' | 'singularity' | 'gate' | 'relay'
    orbitRadius: cfg.orbitRadius,
    orbitAngle: cfg.orbitAngle,
    orbitSpeed: cfg.orbitSpeed ?? 0,
    parentId: cfg.parentId ?? null,
    x: 0,
    y: 0,
    radius: cfg.radius,
    mass: cfg.mass ?? cfg.radius * cfg.radius * 0.45,
    gravityRange: cfg.gravityRange ?? cfg.radius * 5.2,
    scanRadius: cfg.scanRadius ?? cfg.radius + 115,
    landable: Boolean(cfg.landable),
    canDock: Boolean(cfg.canDock),
    canSkimFuel: Boolean(cfg.canSkimFuel),
    isHidden: Boolean(cfg.isHidden),
    revealed: !cfg.isHidden,
    scanned: false,
    surfaceSurveyed: false,
    surfaceSamplesFound: 0,
    surfaceSamplesTotal: cfg.landable ? (cfg.surfaceDiscoveries?.length ?? 2) : 0,
    orbitalDiscoveryKey: cfg.orbitalDiscoveryKey,
    surfaceDiscoveries: cfg.surfaceDiscoveries ?? [],
    biome: cfg.biome ?? 'ocean',
    colors: cfg.colors,
    hasRings: Boolean(cfg.hasRings),
    ringTilt: cfg.ringTilt ?? -0.34,
    ringInner: cfg.ringInner ?? cfg.radius * 1.42,
    ringOuter: cfg.ringOuter ?? cfg.radius * 2.38,
    ringColor: cfg.ringColor ?? 'rgba(240, 198, 128, 0.52)',
    textureSeed: cfg.textureSeed ?? 101,
    zone: cfg.zone ?? 'INNER CORE',
    hazard: cfg.hazard ?? 'SAFE',
    echoPulse: 0,
    scanProgress: 0,
  };
}

function buildSectorOneBodies() {
  return [
    createPlanet({
      id: 'oakhaven',
      name: 'Oakhaven Spoke',
      subtitle: 'Cartography Waystation',
      kind: 'station',
      orbitRadius: 560,
      orbitAngle: -2.42,
      orbitSpeed: 0.0055,
      radius: 34,
      mass: 0,
      gravityRange: 0,
      scanRadius: 155,
      canDock: true,
      orbitalDiscoveryKey: 'oakhaven-orbital',
      colors: { primary: '#d9e7f5', secondary: '#4ce8e0', glow: '#4ee69a' },
      zone: 'INNER CORE',
      hazard: 'SAFE DOCK',
      textureSeed: 1001,
    }),
    createPlanet({
      id: 'thalassa',
      name: 'Thalassa Glass',
      subtitle: 'Bioluminescent Ocean World',
      kind: 'ocean',
      biome: 'ocean',
      orbitRadius: 860,
      orbitAngle: -0.62,
      orbitSpeed: 0.0042,
      radius: 74,
      landable: true,
      orbitalDiscoveryKey: 'thalassa-orbital',
      surfaceDiscoveries: ['thalassa-surface-1', 'thalassa-surface-2'],
      colors: {
        base: '#0d4a73',
        ocean: '#12739e',
        land: '#28c7b8',
        highlight: '#7effec',
        atmo: '#53e5ff',
        skyTop: '#061931',
        skyHorizon: '#166682',
      },
      zone: 'INNER CORE',
      hazard: 'LOW',
      textureSeed: 2048,
    }),
    createPlanet({
      id: 'pyrite',
      name: 'Pyrite Kiln',
      subtitle: 'Tidally Locked Ember World',
      kind: 'volcanic',
      biome: 'volcanic',
      orbitRadius: 680,
      orbitAngle: 1.52,
      orbitSpeed: 0.0051,
      radius: 62,
      landable: true,
      orbitalDiscoveryKey: 'pyrite-orbital',
      surfaceDiscoveries: ['pyrite-surface-1', 'pyrite-surface-2'],
      colors: {
        base: '#2b1817',
        ocean: '#ff5d2a',
        land: '#613328',
        highlight: '#ffb648',
        atmo: '#ff7a3c',
        skyTop: '#1c0a0d',
        skyHorizon: '#6e2817',
      },
      zone: 'INNER CORE',
      hazard: 'THERMAL',
      textureSeed: 3117,
    }),
    createPlanet({
      id: 'saffron',
      name: 'Saffron Ring',
      subtitle: 'Deuterium Ringed Giant',
      kind: 'gas',
      biome: 'gas',
      orbitRadius: 1460,
      orbitAngle: -0.22,
      orbitSpeed: 0.0024,
      radius: 124,
      mass: 11200,
      gravityRange: 640,
      scanRadius: 270,
      canSkimFuel: true,
      hasRings: true,
      ringTilt: -0.32,
      ringInner: 162,
      ringOuter: 275,
      ringColor: 'rgba(244, 198, 122, 0.56)',
      orbitalDiscoveryKey: 'saffron-orbital',
      colors: {
        base: '#b8763e',
        ocean: '#6b422d',
        land: '#e6b16a',
        highlight: '#ffe0a3',
        atmo: '#f8be6c',
      },
      zone: 'AMBER BELT',
      hazard: 'HIGH-G SKIM',
      textureSeed: 4412,
    }),
    createPlanet({
      id: 'pell',
      name: 'Pell',
      subtitle: 'Cryo-Frost Moon of Saffron',
      kind: 'ice',
      biome: 'ice',
      parentId: 'saffron',
      orbitRadius: 345,
      orbitAngle: 2.38,
      orbitSpeed: 0.018,
      radius: 42,
      landable: true,
      orbitalDiscoveryKey: 'pell-orbital',
      surfaceDiscoveries: ['pell-surface-1'],
      colors: {
        base: '#7ea8cc',
        ocean: '#4d7399',
        land: '#cde8ff',
        highlight: '#ffffff',
        atmo: '#96e8ff',
        skyTop: '#08162a',
        skyHorizon: '#3c6e91',
      },
      zone: 'AMBER BELT',
      hazard: 'CRYO',
      textureSeed: 5201,
    }),
    createPlanet({
      id: 'rime',
      name: 'Rime Lattice',
      subtitle: 'Crystalline Acoustic Planetoid',
      kind: 'crystal',
      biome: 'crystal',
      orbitRadius: 1960,
      orbitAngle: 2.24,
      orbitSpeed: 0.0018,
      radius: 68,
      landable: true,
      hasRings: true,
      ringTilt: 0.45,
      ringInner: 96,
      ringOuter: 142,
      ringColor: 'rgba(130, 240, 255, 0.44)',
      orbitalDiscoveryKey: 'rime-orbital',
      surfaceDiscoveries: ['rime-surface-1'],
      colors: {
        base: '#193b5c',
        ocean: '#256c8a',
        land: '#6cd9f0',
        highlight: '#d6ffff',
        atmo: '#7ef2ff',
        skyTop: '#071129',
        skyHorizon: '#235e7c',
      },
      zone: 'AMBER BELT',
      hazard: 'ASTEROIDS',
      textureSeed: 6322,
    }),
    createPlanet({
      id: 'bramwell',
      name: 'Hulk Bramwell-2',
      subtitle: 'Derelict Survey Barge',
      kind: 'derelict',
      orbitRadius: 2240,
      orbitAngle: -1.78,
      orbitSpeed: 0.0012,
      radius: 36,
      mass: 0,
      gravityRange: 0,
      scanRadius: 175,
      orbitalDiscoveryKey: 'bramwell-orbital',
      colors: { primary: '#c9a68b', secondary: '#c58cff', glow: '#d89eff' },
      zone: 'VESPERA NEBULA',
      hazard: 'NEBULA STATIC',
      textureSeed: 7110,
    }),
    createPlanet({
      id: 'relay-amber',
      name: 'Amber Relay Spire',
      subtitle: 'Ancient Cartography Dish',
      kind: 'relay',
      orbitRadius: 2150,
      orbitAngle: 0.78,
      orbitSpeed: 0.0014,
      radius: 32,
      mass: 0,
      gravityRange: 0,
      scanRadius: 165,
      orbitalDiscoveryKey: 'relay-orbital',
      colors: { primary: '#f5b94c', secondary: '#4ce8e0', glow: '#ffda79' },
      zone: 'VESPERA NEBULA',
      hazard: 'SIGNAL DRIFT',
      textureSeed: 7811,
    }),
    createPlanet({
      id: 'umbral-well',
      name: 'The Umbral Well',
      subtitle: 'Gravitational Lensing Anomaly',
      kind: 'singularity',
      orbitRadius: 2880,
      orbitAngle: -0.92,
      orbitSpeed: 0.0008,
      radius: 78,
      mass: 15800,
      gravityRange: 720,
      scanRadius: 260,
      isHidden: true,
      orbitalDiscoveryKey: 'umbral-orbital',
      colors: { base: '#06030d', atmo: '#a97cff', highlight: '#ffcb74' },
      zone: 'OUTER RIM',
      hazard: 'EXTREME GRAVITY',
      textureSeed: 8913,
    }),
    createPlanet({
      id: 'meridian-gate',
      name: 'Meridian Gate I',
      subtitle: 'Inter-Sector Slipstream Ring',
      kind: 'gate',
      orbitRadius: 3060,
      orbitAngle: 0.14,
      orbitSpeed: 0.0006,
      radius: 56,
      mass: 0,
      gravityRange: 0,
      scanRadius: 210,
      canDock: true,
      orbitalDiscoveryKey: 'relay-orbital',
      colors: { primary: '#4ce8e0', secondary: '#f5b94c', glow: '#7ef9f0' },
      zone: 'OUTER RIM',
      hazard: 'JUMP GATE',
      textureSeed: 9502,
    }),
  ];
}

function buildHigherSectorBodies(blueprint) {
  const rng = createRng(blueprint.seed + 77);
  const isFinal = blueprint.index === 2;
  const bodies = [
    createPlanet({
      id: `spoke-${blueprint.index}`,
      name: isFinal ? 'Crown Outpost' : 'Filament Spoke',
      subtitle: 'Deep Frontier Waystation',
      kind: 'station',
      orbitRadius: 610,
      orbitAngle: -2.2,
      orbitSpeed: 0.0048,
      radius: 34,
      mass: 0,
      gravityRange: 0,
      scanRadius: 155,
      canDock: true,
      orbitalDiscoveryKey: 'oakhaven-orbital',
      colors: { primary: '#d9e7f5', secondary: '#76baff', glow: '#4ee69a' },
      zone: 'CORE',
      hazard: 'SAFE DOCK',
      textureSeed: blueprint.seed + 11,
    }),
    createPlanet({
      id: `reef-${blueprint.index}`,
      name: isFinal ? 'Aurelia Mist' : 'Cobalt Atoll',
      subtitle: 'Ionized Ocean World',
      kind: 'ocean',
      biome: 'ocean',
      orbitRadius: 980,
      orbitAngle: -0.45 + rng() * 0.4,
      orbitSpeed: 0.0038,
      radius: 76,
      landable: true,
      orbitalDiscoveryKey: 'cobalt-reef',
      surfaceDiscoveries: ['cobalt-surface', 'thalassa-surface-1'],
      colors: {
        base: '#112c66',
        ocean: '#2560b8',
        land: '#4dd5ff',
        highlight: '#c4f7ff',
        atmo: '#75c4ff',
        skyTop: '#070e2e',
        skyHorizon: '#23599c',
      },
      zone: 'INNER FILAMENT',
      hazard: 'ION STORMS',
      textureSeed: blueprint.seed + 23,
    }),
    createPlanet({
      id: `caldera-${blueprint.index}`,
      name: isFinal ? 'Cinder Crown' : 'Vermilion Kiln',
      subtitle: 'Superheated Basalt World',
      kind: 'volcanic',
      biome: 'volcanic',
      orbitRadius: 1320,
      orbitAngle: 1.68,
      orbitSpeed: 0.0031,
      radius: 66,
      landable: true,
      orbitalDiscoveryKey: 'vermilion-forge',
      surfaceDiscoveries: ['pyrite-surface-1', 'pyrite-surface-2'],
      colors: {
        base: '#2e1018',
        ocean: '#ff4848',
        land: '#732934',
        highlight: '#ffbf69',
        atmo: '#ff6961',
        skyTop: '#1d0710',
        skyHorizon: '#7c242f',
      },
      zone: 'MID RIFT',
      hazard: 'THERMAL',
      textureSeed: blueprint.seed + 37,
    }),
    createPlanet({
      id: `giant-${blueprint.index}`,
      name: isFinal ? 'Velvet Corona' : 'Indigo Vortex',
      subtitle: 'Helium-3 Ringed Giant',
      kind: 'gas',
      biome: 'gas',
      orbitRadius: 1860,
      orbitAngle: -0.98,
      orbitSpeed: 0.0021,
      radius: 132,
      mass: 12600,
      gravityRange: 690,
      scanRadius: 280,
      canSkimFuel: true,
      hasRings: true,
      ringTilt: 0.28,
      ringInner: 170,
      ringOuter: 295,
      ringColor: isFinal ? 'rgba(204, 165, 255, 0.56)' : 'rgba(130, 184, 255, 0.56)',
      orbitalDiscoveryKey: 'indigo-giant',
      colors: {
        base: isFinal ? '#5c418a' : '#314e94',
        ocean: '#1f2d5e',
        land: isFinal ? '#c09bff' : '#7ea8ff',
        highlight: '#eef6ff',
        atmo: isFinal ? '#caa3ff' : '#85b8ff',
      },
      zone: 'DEEP FILAMENT',
      hazard: 'HIGH-G SKIM',
      textureSeed: blueprint.seed + 53,
    }),
    createPlanet({
      id: `astrolabe-${blueprint.index}`,
      name: isFinal ? 'Sextant Vault' : 'Astrolabe Vault',
      subtitle: 'Ancient Cartography Station',
      kind: 'derelict',
      orbitRadius: 2380,
      orbitAngle: 2.55,
      orbitSpeed: 0.0012,
      radius: 40,
      mass: 0,
      gravityRange: 0,
      scanRadius: 185,
      orbitalDiscoveryKey: 'observatory-hulk',
      colors: { primary: '#f5d08a', secondary: '#76baff', glow: '#ffe29a' },
      zone: 'OUTER RIM',
      hazard: 'RADIATION',
      textureSeed: blueprint.seed + 71,
    }),
    createPlanet({
      id: `singularity-${blueprint.index}`,
      name: isFinal ? 'Grand Meridian Spire' : 'Violet Horizon',
      subtitle: isFinal ? 'Ancient Pulsar Beacon' : 'Singularity Nexus',
      kind: 'singularity',
      orbitRadius: 2940,
      orbitAngle: -0.25,
      orbitSpeed: 0.0007,
      radius: 84,
      mass: 16800,
      gravityRange: 760,
      scanRadius: 270,
      isHidden: !isFinal,
      orbitalDiscoveryKey: isFinal ? 'pulsar-spire' : 'umbral-orbital',
      colors: { base: '#080314', atmo: '#c88cff', highlight: '#ffe08a' },
      zone: 'CROWN RIM',
      hazard: 'EXTREME GRAVITY',
      textureSeed: blueprint.seed + 97,
    }),
  ];

  if (!isFinal) {
    bodies.push(
      createPlanet({
        id: `meridian-gate-${blueprint.index}`,
        name: 'Meridian Gate II',
        subtitle: 'Slipstream to Pale Crown',
        kind: 'gate',
        orbitRadius: 3120,
        orbitAngle: 0.62,
        orbitSpeed: 0.0006,
        radius: 56,
        mass: 0,
        gravityRange: 0,
        scanRadius: 210,
        canDock: true,
        orbitalDiscoveryKey: 'relay-orbital',
        colors: { primary: '#76baff', secondary: '#ffe29a', glow: '#b4d6ff' },
        zone: 'OUTER RIM',
        hazard: 'JUMP GATE',
        textureSeed: blueprint.seed + 131,
      }),
    );
  }
  return bodies;
}

export function generateSector(sectorIndex) {
  const blueprint = SECTOR_BLUEPRINTS[sectorIndex % SECTOR_BLUEPRINTS.length];
  const rng = createRng(blueprint.seed);
  const bodies = sectorIndex === 0 ? buildSectorOneBodies() : buildHigherSectorBodies(blueprint);

  // Position all bodies along their initial orbits
  updateBodyOrbits(bodies, 0);

  // Generate parallax background star layers (screen-space wrapping)
  const bgStars = [];
  const spectral = ['#ffffff', '#cfe4ff', '#ffe8be', '#ffd2a1', '#b4d2ff', '#ffdfb8'];
  for (let i = 0; i < 340; i++) {
    const layer = i < 190 ? 0 : i < 295 ? 1 : 2;
    bgStars.push({
      x: rng() * 3200,
      y: rng() * 2200,
      size: layer === 0 ? 0.8 + rng() * 0.9 : layer === 1 ? 1.2 + rng() * 1.2 : 1.7 + rng() * 1.5,
      alpha: 0.32 + rng() * 0.68,
      twinklePhase: rng() * Math.PI * 2,
      twinkleSpeed: 0.9 + rng() * 2.4,
      color: spectral[Math.floor(rng() * spectral.length)],
      parallax: layer === 0 ? 0.08 : layer === 1 ? 0.2 : 0.36,
    });
  }

  // World-space luminous nebula clouds anchored across the sector
  const nebulae = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const dist = 950 + rng() * 2350;
    nebulae.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      radius: 420 + rng() * 580,
      color: blueprint.nebulaColors[i % blueprint.nebulaColors.length],
      rotation: rng() * Math.PI * 2,
      stretch: 1.25 + rng() * 0.75,
    });
  }

  // Asteroid belt with faceted shapes and minable crystal nodes
  const asteroids = [];
  const beltCount = 72;
  for (let i = 0; i < beltCount; i++) {
    const angle = (i / beltCount) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const orbitR = 1660 + (rng() - 0.5) * 440;
    const radius = 10 + rng() * 24;
    const verts = [];
    const sides = 7 + Math.floor(rng() * 4);
    for (let v = 0; v < sides; v++) {
      const va = (v / sides) * Math.PI * 2;
      const vr = radius * (0.72 + rng() * 0.38);
      verts.push({ x: Math.cos(va) * vr, y: Math.sin(va) * vr });
    }
    const rich = rng() < 0.28;
    asteroids.push({
      id: `ast-${sectorIndex}-${i}`,
      orbitRadius: orbitR,
      orbitAngle: angle,
      orbitSpeed: 0.0014 + rng() * 0.0012,
      x: Math.cos(angle) * orbitR,
      y: Math.sin(angle) * orbitR,
      radius,
      rotation: rng() * Math.PI * 2,
      spin: (rng() - 0.5) * 0.5,
      verts,
      rich,
      mined: false,
      oreYield: rich ? 8 + Math.floor(rng() * 7) : 0,
      fuelYield: rich && rng() < 0.45 ? 10 : 0,
    });
  }

  // Drifting micro-dust motes in world space for crisp velocity parallax feel
  const dust = [];
  for (let i = 0; i < 160; i++) {
    const a = rng() * Math.PI * 2;
    const d = 300 + rng() * SIMULATION.sectorRadius;
    dust.push({
      x: Math.cos(a) * d,
      y: Math.sin(a) * d,
      size: 1 + rng() * 1.8,
      alpha: 0.18 + rng() * 0.35,
    });
  }

  return {
    ...blueprint,
    star: {
      name: blueprint.starName,
      starClass: blueprint.starClass,
      x: 0,
      y: 0,
      radius: 175,
      coronaInner: 205,
      coronaOuter: 355,
      mass: 24000,
      gravityRange: 1180,
      color: blueprint.starColor,
      core: blueprint.starCore,
      corona: blueprint.starCorona,
    },
    bodies,
    bgStars,
    nebulae,
    asteroids,
    dust,
    triangulationClues: 0,
    gateKeys: 0,
    triangulationOrigins: [],
  };
}

export function updateBodyOrbits(bodies, dt) {
  const byId = new Map();
  for (const b of bodies) {
    byId.set(b.id, b);
  }
  // Primary orbits around central star
  for (const b of bodies) {
    if (!b.parentId) {
      b.orbitAngle += b.orbitSpeed * dt;
      b.x = Math.cos(b.orbitAngle) * b.orbitRadius;
      b.y = Math.sin(b.orbitAngle) * b.orbitRadius;
    }
  }
  // Moons orbiting parent planets
  for (const b of bodies) {
    if (b.parentId) {
      const parent = byId.get(b.parentId);
      if (parent) {
        b.orbitAngle += b.orbitSpeed * dt;
        b.x = parent.x + Math.cos(b.orbitAngle) * b.orbitRadius;
        b.y = parent.y + Math.sin(b.orbitAngle) * b.orbitRadius;
      }
    }
  }
}

export function updateAsteroids(asteroids, dt) {
  for (const ast of asteroids) {
    ast.orbitAngle += ast.orbitSpeed * dt;
    ast.rotation += ast.spin * dt;
    ast.x = Math.cos(ast.orbitAngle) * ast.orbitRadius;
    ast.y = Math.sin(ast.orbitAngle) * ast.orbitRadius;
  }
}
