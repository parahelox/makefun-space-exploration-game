// Vela Drift v2 bootstrap: fixed-timestep loop, DPR canvas scaling & module orchestration.

import { resolveAnomalyChoice } from './anomalies.js';
import { AudioEngine } from './audioEngine.js';
import { BackdropCache } from './backdropTextures.js';
import { SIMULATION } from './config.js';
import { stepContractsAndDistress } from './contracts.js';
import {
  applyShowcasePreset,
  createGameState,
  deploySurfaceRover,
  jumpToNextSector,
  launchRoverToOrbit,
  recordDiscovery,
  selectRouteWaypoint,
  stepSolarCycle,
} from './gameState.js';
import { HudRenderer } from './hudRenderer.js';
import { InputController } from './inputController.js';
import { PlanetTextureCache } from './planetTextures.js';
import { clamp } from './prng.js';
import { stepSurfaceExpedition, triggerRoverPing } from './roverSurface.js';
import { stepScanner, triggerScanPulse } from './scanner.js';
import { updateAsteroids, updateBodyOrbits } from './sectors.js';
import { spawnFloater, stepShipPhysics } from './shipPhysics.js';
import { renderSpaceScene } from './spaceRenderer.js';
import { renderSurfaceScene } from './surfaceRenderer.js';
import { purchaseUpgrade } from './upgrades.js';

const canvas = document.getElementById('viewport');
const chartCanvas = document.getElementById('chart-canvas');
const ctx = canvas.getContext('2d');

const audio = new AudioEngine();
const textureCache = new PlanetTextureCache();
const backdropCache = new BackdropCache();
const hud = new HudRenderer(document);

let state = createGameState(0);
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = Math.min(2, window.devicePixelRatio || 1);
let frozenShowcase = false;

function resizeViewport() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
}

function startNewExpedition() {
  audio.unlock();
  state = createGameState(0);
  state.mode = 'space';
  frozenShowcase = false;
  audio.playDockChime();
}

function handleInteractAction() {
  if (state.mode === 'title' || state.mode === 'victory' || state.mode === 'stranded') {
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
    if (state.sector.gateKeys >= state.sector.gateKeysRequired) jumpToNextSector(state, audio);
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
  if (!near.scanned && dist <= near.scanRadius + 40) {
    input.state.autoLock = true;
    setTimeout(() => { input.state.autoLock = false; }, 3000);
  }
}

function handleScanAction() {
  if (state.mode === 'space') triggerScanPulse(state, audio);
  else if (state.mode === 'surface' && state.surface) triggerRoverPing(state.surface, audio);
}

function handleCanvasLeftClick(sx, sy) {
  if (state.mode !== 'space') return;
  const wx = state.camera.x + (sx - viewW * 0.5) / state.camera.zoom;
  const wy = state.camera.y + (sy - viewH * 0.5) / state.camera.zoom;
  for (const b of state.sector.bodies) {
    if (!b.revealed) continue;
    if (Math.hypot(wx - b.x, wy - b.y) <= Math.max(b.radius + 26, 48)) {
      selectRouteWaypoint(state, b.id, false);
      audio.playPickup();
      return;
    }
  }
  triggerScanPulse(state, audio);
}

const input = new InputController(canvas, chartCanvas, {
  onUserGesture: () => audio.unlock(),
  onScanPress: handleScanAction,
  onInteractPress: handleInteractAction,
  onEncounterKey: (idx) => {
    if (state.activeEncounter) {
      resolveAnomalyChoice(state, idx, (x, y, t, c) => spawnFloater(state.ship, x, y, t, c), audio);
    }
  },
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
    if (state.activeEncounter) state.activeEncounter = null;
    else if (state.mode === 'chart' || state.mode === 'upgrades') state.mode = 'space';
    else if (state.mode === 'surface') launchRoverToOrbit(state, audio);
  },
  onZoomDelta: (d) => {
    state.camera.targetZoom = clamp(state.camera.targetZoom + d, 0.52, 1.45);
  },
  onCanvasLeftClick: handleCanvasLeftClick,
  onChartCanvasClick: (x, y, shift) => {
    if (state.mode !== 'chart' || !state._chartHits) return;
    for (const h of state._chartHits) {
      if (Math.hypot(x - h.x, y - h.y) <= h.r) {
        selectRouteWaypoint(state, h.bodyId, shift);
        audio.playPickup();
        return;
      }
    }
  },
});

const bindClick = (id, fn) => document.getElementById(id)?.addEventListener('click', () => { audio.unlock(); fn(); });
bindClick('btn-launch', startNewExpedition);
bindClick('btn-restart', startNewExpedition);
bindClick('btn-scan', handleScanAction);
bindClick('btn-interact', handleInteractAction);
bindClick('btn-chart', () => { state.mode = state.mode === 'chart' ? 'space' : 'chart'; });
bindClick('btn-upgrades', () => { state.mode = state.mode === 'upgrades' ? 'space' : 'upgrades'; });
bindClick('btn-mute', () => { state.muted = !state.muted; audio.setMuted(state.muted); });
bindClick('btn-close-chart', () => { state.mode = 'space'; });
bindClick('btn-open-upgrades-from-chart', () => { state.mode = 'upgrades'; });
bindClick('btn-close-upgrades', () => { state.mode = 'space'; });
bindClick('btn-surface-launch', () => launchRoverToOrbit(state, audio));

const hudCallbacks = {
  onSelectWaypoint: (id, shift) => {
    selectRouteWaypoint(state, id, Boolean(shift));
    audio.playPickup();
  },
  onChooseEncounter: (idx) => {
    resolveAnomalyChoice(state, idx, (x, y, t, c) => spawnFloater(state.ship, x, y, t, c), audio);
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
        summary: 'Propulsion and sensor curves recalibrated for deeper frontier transit.',
        life: 3.6,
        maxLife: 3.6,
      };
    }
  },
};

function stepSimulation(dt) {
  state.elapsed += dt;
  input.updateWorldMouse(state.camera, viewW, viewH);

  if (state.activeToast && !frozenShowcase) {
    state.activeToast.life -= dt;
    if (state.activeToast.life <= 0) state.activeToast = null;
  }
  if (frozenShowcase) {
    state.scanner.oscilloscopePhase += dt * 4;
    return;
  }

  if (state.mode === 'title') {
    updateBodyOrbits(state.sector.bodies, dt * 0.45);
    updateAsteroids(state.sector.asteroids, dt * 0.45);
    const saffron = state.sector.bodies.find((b) => b.id === 'saffron') ?? state.sector.bodies[0];
    state.camera.x = saffron.x - 140 + Math.cos(state.elapsed * 0.14) * 80;
    state.camera.y = saffron.y + 30 + Math.sin(state.elapsed * 0.14) * 45;
    state.camera.zoom = 0.88;
    return;
  }

  if (state.mode === 'space') {
    updateBodyOrbits(state.sector.bodies, dt);
    updateAsteroids(state.sector.asteroids, dt);
    stepShipPhysics(state, input.state, dt, audio);
    stepScanner(state, input.state, dt, (k, b) => recordDiscovery(state, k, b, audio, true), audio);
    stepContractsAndDistress(state, dt, (x, y, t, c) => spawnFloater(state.ship, x, y, t, c), audio);
    stepSolarCycle(state, dt, audio);

    const lx = state.ship.x + state.ship.vx * 0.32;
    const ly = state.ship.y + state.ship.vy * 0.32;
    state.camera.x += (lx - state.camera.x) * Math.min(1, dt * 5.2);
    state.camera.y += (ly - state.camera.y) * Math.min(1, dt * 5.2);
    state.camera.zoom += (state.camera.targetZoom - state.camera.zoom) * Math.min(1, dt * 6);

    const spd = Math.hypot(state.ship.vx, state.ship.vy);
    if (state.ship.hull <= 0 || (state.ship.fuel <= 0.05 && spd < 8 && !state.ship.dockedBody && !state.ship.scoopingSource)) {
      audio.setThrustLevel(0);
      state.mode = 'stranded';
    }
  } else if (state.mode === 'surface') {
    updateBodyOrbits(state.sector.bodies, dt * 0.25);
    stepSurfaceExpedition(state, input.state, dt, (k, p) => recordDiscovery(state, k, p, audio, false), audio);
  }
}

function renderFrame() {
  ctx.save();
  ctx.scale(dpr, dpr);
  if (state.mode === 'surface') renderSurfaceScene(ctx, viewW, viewH, state);
  else renderSpaceScene(ctx, viewW, viewH, state, textureCache, backdropCache);
  ctx.restore();
  hud.sync(state, hudCallbacks, textureCache, backdropCache);
}

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) {
  applyShowcasePreset(state, shotParam);
  frozenShowcase = true;
}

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
    routeLegs: state.routeChain.length,
    hasEncounter: Boolean(state.activeEncounter),
    shipPos: { x: Math.round(state.ship.x), y: Math.round(state.ship.y) },
    roverPos: state.surface ? { x: Math.round(state.surface.rover.x), y: Math.round(state.surface.rover.y) } : null,
  }),
};

resizeViewport();
window.addEventListener('resize', resizeViewport);

let lastTime = performance.now();
let acc = 0;
function frame(now) {
  acc += Math.min(SIMULATION.maxFrameDt, (now - lastTime) / 1000);
  lastTime = now;
  while (acc >= SIMULATION.fixedDt) {
    stepSimulation(SIMULATION.fixedDt);
    acc -= SIMULATION.fixedDt;
  }
  renderFrame();
  requestAnimationFrame(frame);
}

renderFrame();
requestAnimationFrame(frame);
