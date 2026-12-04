// Vela Drift application bootstrap: fixed-timestep loop, mode orchestration, and viewport scaling.

import { AudioEngine } from './audioEngine.js';
import { SIMULATION } from './config.js';
import {
  applyShowcasePreset,
  createGameState,
  deploySurfaceRover,
  jumpToNextSector,
  launchRoverToOrbit,
  recordDiscovery,
  stepSolarCycle,
} from './gameState.js';
import { HudRenderer } from './hudRenderer.js';
import { InputController } from './inputController.js';
import { PlanetTextureCache } from './planetTextures.js';
import { clamp } from './prng.js';
import { stepSurfaceExpedition, triggerRoverPing } from './roverSurface.js';
import { stepScanner, triggerScanPulse } from './scanner.js';
import { updateAsteroids, updateBodyOrbits } from './sectors.js';
import { stepShipPhysics } from './shipPhysics.js';
import { renderSpaceScene } from './spaceRenderer.js';
import { renderSurfaceScene } from './surfaceRenderer.js';
import { purchaseUpgrade } from './upgrades.js';

const canvas = document.getElementById('viewport');
const chartCanvas = document.getElementById('chart-canvas');
const ctx = canvas.getContext('2d');

const audio = new AudioEngine();
const textureCache = new PlanetTextureCache();
const hud = new HudRenderer(document);

let state = createGameState(0);
let viewWidth = window.innerWidth;
let viewHeight = window.innerHeight;
let dpr = Math.min(2, window.devicePixelRatio || 1);
let frozenShowcase = false;

function resizeViewport() {
  viewWidth = window.innerWidth;
  viewHeight = window.innerHeight;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(viewWidth * dpr);
  canvas.height = Math.round(viewHeight * dpr);
  canvas.style.width = `${viewWidth}px`;
  canvas.style.height = `${viewHeight}px`;
}

function startNewExpedition() {
  audio.unlock();
  state = createGameState(0);
  state.mode = 'space';
  frozenShowcase = false;
  audio.playDockChime();
}

function handleInteractAction() {
  if (state.mode === 'title') {
    startNewExpedition();
    return;
  }
  if (state.mode === 'victory' || state.mode === 'stranded') {
    startNewExpedition();
    return;
  }
  if (state.mode === 'surface') {
    launchRoverToOrbit(state, audio);
    return;
  }
  if (state.mode !== 'space') return;

  const near = state.ship.nearestBody;
  if (!near) return;
  const dist = Math.hypot(near.x - state.ship.x, near.y - state.ship.y);

  if (near.kind === 'gate' && dist < near.scanRadius) {
    if (state.sector.gateKeys >= state.sector.gateKeysRequired) {
      jumpToNextSector(state, audio);
    }
    return;
  }
  if (near.kind === 'station' && dist < near.radius + 115) {
    state.mode = 'upgrades';
    return;
  }
  if (near.scanned && near.landable && dist <= near.scanRadius + 24) {
    deploySurfaceRover(state, near, audio);
    return;
  }
  // Clicking LAND / DOCK or tapping E near an unscanned body also begins a brief auto-lock scan
  if (!near.scanned && dist <= near.scanRadius + 40) {
    input.state.autoLock = true;
    setTimeout(() => {
      input.state.autoLock = false;
    }, 3000);
  }
}

function handleScanAction() {
  if (state.mode === 'space') {
    triggerScanPulse(state, audio);
  } else if (state.mode === 'surface' && state.surface) {
    triggerRoverPing(state.surface, audio);
  }
}

function handleCanvasLeftClick(sx, sy) {
  if (state.mode !== 'space') return;
  const wx = state.camera.x + (sx - viewWidth * 0.5) / state.camera.zoom;
  const wy = state.camera.y + (sy - viewHeight * 0.5) / state.camera.zoom;

  for (const body of state.sector.bodies) {
    if (!body.revealed) continue;
    if (Math.hypot(wx - body.x, wy - body.y) <= Math.max(body.radius + 26, 48)) {
      state.waypointBodyId = body.id;
      audio.playPickup();
      return;
    }
  }
  triggerScanPulse(state, audio);
}

function handleChartCanvasClick(x, y) {
  if (state.mode !== 'chart' || !state._chartHits) return;
  for (const hit of state._chartHits) {
    if (Math.hypot(x - hit.x, y - hit.y) <= hit.r) {
      state.waypointBodyId = hit.bodyId;
      audio.playPickup();
      return;
    }
  }
}

const input = new InputController(canvas, chartCanvas, {
  onUserGesture: () => audio.unlock(),
  onScanPress: handleScanAction,
  onInteractPress: handleInteractAction,
  onToggleChart: () => {
    if (state.mode === 'space') state.mode = 'chart';
    else if (state.mode === 'chart') state.mode = 'space';
  },
  onToggleUpgrades: () => {
    if (state.mode === 'space' || state.mode === 'chart') state.mode = 'upgrades';
    else if (state.mode === 'upgrades') state.mode = 'space';
  },
  onToggleMute: () => {
    state.muted = !state.muted;
    audio.setMuted(state.muted);
  },
  onEscape: () => {
    if (state.mode === 'chart' || state.mode === 'upgrades') {
      state.mode = 'space';
    } else if (state.mode === 'surface') {
      launchRoverToOrbit(state, audio);
    }
  },
  onZoomDelta: (delta) => {
    state.camera.targetZoom = clamp(state.camera.targetZoom + delta, 0.55, 1.45);
  },
  onCanvasLeftClick: handleCanvasLeftClick,
  onChartCanvasClick: handleChartCanvasClick,
});

// Wire HUD action buttons
document.getElementById('btn-launch').addEventListener('click', startNewExpedition);
document.getElementById('btn-restart').addEventListener('click', startNewExpedition);
document.getElementById('btn-scan').addEventListener('click', () => {
  audio.unlock();
  handleScanAction();
});
document.getElementById('btn-interact').addEventListener('click', () => {
  audio.unlock();
  handleInteractAction();
});
document.getElementById('btn-chart').addEventListener('click', () => {
  audio.unlock();
  if (state.mode === 'space') state.mode = 'chart';
  else if (state.mode === 'chart') state.mode = 'space';
});
document.getElementById('btn-upgrades').addEventListener('click', () => {
  audio.unlock();
  if (state.mode === 'space' || state.mode === 'chart') state.mode = 'upgrades';
  else if (state.mode === 'upgrades') state.mode = 'space';
});
document.getElementById('btn-mute').addEventListener('click', () => {
  audio.unlock();
  state.muted = !state.muted;
  audio.setMuted(state.muted);
});
document.getElementById('btn-close-chart').addEventListener('click', () => {
  state.mode = 'space';
});
document.getElementById('btn-open-upgrades-from-chart').addEventListener('click', () => {
  state.mode = 'upgrades';
});
document.getElementById('btn-close-upgrades').addEventListener('click', () => {
  state.mode = 'space';
});
document.getElementById('btn-surface-launch').addEventListener('click', () => {
  launchRoverToOrbit(state, audio);
});

const hudCallbacks = {
  onSelectWaypoint: (bodyId) => {
    state.waypointBodyId = bodyId;
    audio.playPickup();
  },
  onBuyUpgrade: (upgradeId) => {
    const res = purchaseUpgrade(state, upgradeId);
    if (res.ok) {
      audio.playDiscoveryChord();
      state.activeToast = {
        title: `${res.name} · Tier ${res.newLevel}`,
        category: 'ENGINEERING BAY',
        siteName: 'MSV Calyx-3',
        color: '#4ee69a',
        effectTag: 'SUBSYSTEM FABRICATED',
        summary: 'Ship performance curves recalculated for extended frontier transit.',
        life: 3.6,
        maxLife: 3.6,
      };
    }
  },
};

function stepSimulation(dt) {
  state.elapsed += dt;
  input.updateWorldMouse(state.camera, viewWidth, viewHeight);

  if (state.activeToast && !frozenShowcase) {
    state.activeToast.life -= dt;
    if (state.activeToast.life <= 0) state.activeToast = null;
  }

  if (frozenShowcase) {
    // Keep gentle starlight twinkle & oscilloscope pulse while holding deterministic composition
    state.scanner.oscilloscopePhase += dt * 4;
    return;
  }

  if (state.mode === 'title') {
    updateBodyOrbits(state.sector.bodies, dt * 0.45);
    updateAsteroids(state.sector.asteroids, dt * 0.45);
    const saffron = state.sector.bodies.find((b) => b.id === 'saffron') ?? state.sector.bodies[0];
    state.camera.x = saffron.x - 160 + Math.cos(state.elapsed * 0.14) * 90;
    state.camera.y = saffron.y + 40 + Math.sin(state.elapsed * 0.14) * 50;
    state.camera.zoom = 0.88;
    return;
  }

  if (state.mode === 'space') {
    updateBodyOrbits(state.sector.bodies, dt);
    updateAsteroids(state.sector.asteroids, dt);
    stepShipPhysics(state, input.state, dt, audio);
    stepScanner(state, input.state, dt, (key, body) => recordDiscovery(state, key, body, audio), audio);
    stepSolarCycle(state, dt, audio);

    // Smooth camera tracking with slight velocity look-ahead
    const lookX = state.ship.x + state.ship.vx * 0.32;
    const lookY = state.ship.y + state.ship.vy * 0.32;
    state.camera.x += (lookX - state.camera.x) * Math.min(1, dt * 5.2);
    state.camera.y += (lookY - state.camera.y) * Math.min(1, dt * 5.2);
    state.camera.zoom += (state.camera.targetZoom - state.camera.zoom) * Math.min(1, dt * 6);

    // Check stranded / hull loss condition
    const speed = Math.hypot(state.ship.vx, state.ship.vy);
    const strandedOutOfFuel = state.ship.fuel <= 0.05 && speed < 8 && !state.ship.dockedBody && !state.ship.scoopingSource;
    if (state.ship.hull <= 0 || strandedOutOfFuel) {
      audio.setThrustLevel(0);
      state.mode = 'stranded';
    }
  } else if (state.mode === 'surface') {
    updateBodyOrbits(state.sector.bodies, dt * 0.25);
    stepSurfaceExpedition(
      state,
      input.state,
      dt,
      (key, planet) => recordDiscovery(state, key, planet, audio),
      audio,
    );
  }
}

function renderFrame() {
  ctx.save();
  ctx.scale(dpr, dpr);
  if (state.mode === 'surface') {
    renderSurfaceScene(ctx, viewWidth, viewHeight, state);
  } else {
    renderSpaceScene(ctx, viewWidth, viewHeight, state, textureCache);
  }
  ctx.restore();

  hud.sync(state, hudCallbacks);
}

// Check URL showcase parameter for deterministic live-engine inspection scenes
const urlParams = new URLSearchParams(window.location.search);
const shotParam = urlParams.get('shot');
if (shotParam) {
  applyShowcasePreset(state, shotParam);
  frozenShowcase = true;
}

// Expose read-only debug telemetry handle on window for automated Playwright verification
window.__VELA_DRIFT__ = {
  getState: () => ({
    mode: state.mode,
    sector: state.sector.name,
    fuel: Math.round(state.ship.fuel),
    hull: Math.round(state.ship.hull),
    data: state.resources.data,
    ore: state.resources.ore,
    discoveries: state.resources.totalDiscoveries,
    logCount: state.expeditionLog.length,
    shipPos: { x: Math.round(state.ship.x), y: Math.round(state.ship.y) },
    roverPos: state.surface ? { x: Math.round(state.surface.rover.x), y: Math.round(state.surface.rover.y) } : null,
  }),
};

resizeViewport();
window.addEventListener('resize', resizeViewport);

let lastTime = performance.now();
let accumulator = 0;

function frame(now) {
  const rawDt = Math.min(SIMULATION.maxFrameDt, (now - lastTime) / 1000);
  lastTime = now;
  accumulator += rawDt;

  while (accumulator >= SIMULATION.fixedDt) {
    stepSimulation(SIMULATION.fixedDt);
    accumulator -= SIMULATION.fixedDt;
  }

  renderFrame();
  requestAnimationFrame(frame);
}

renderFrame();
requestAnimationFrame(frame);
