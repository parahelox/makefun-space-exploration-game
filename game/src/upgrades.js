// Engineering Bay upgrade matrix, derived ship performance stats, and fabrication costs.

import { ROVER_CONFIG, SHIP_BASE, UPGRADE_CATALOG } from './config.js';

export function createInitialUpgrades() {
  return {
    ionDrive: 0,
    fuelTanks: 0,
    spectrometer: 0,
    coronaScoop: 0,
    ablativeHull: 0,
    roverChassis: 0,
  };
}

export function getUpgradeCost(upgradeId, currentLevel) {
  const def = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
  if (!def || currentLevel >= def.maxLevel) return null;
  return {
    data: def.baseCostData + currentLevel * def.stepData,
    ore: def.baseCostOre + currentLevel * def.stepOre,
  };
}

export function computeShipSpecs(upgrades, discoveryBonuses) {
  const b = discoveryBonuses || {};
  const thrustMult = 1 + upgrades.ionDrive * 0.18 + (b.thrustBoost || 0);
  const fuelBurnMult = Math.max(0.45, 1 - upgrades.ionDrive * 0.16);
  const scanSpeedMult = 1 + upgrades.spectrometer * 0.3 + (b.scanSpeed || 0);
  const scoopMult = 1 + upgrades.coronaScoop * 0.5 + (b.scoopBoost || 0);
  const coolingMult = 1 + upgrades.coronaScoop * 0.25 + upgrades.ablativeHull * 0.2 + (b.cooling || 0);

  return {
    maxFuel: SHIP_BASE.maxFuel + upgrades.fuelTanks * 35,
    maxHull: SHIP_BASE.maxHull + upgrades.ablativeHull * 30,
    maxHeat: SHIP_BASE.maxHeat,
    thrustAccel: SHIP_BASE.thrustAccel * thrustMult,
    boostMultiplier: SHIP_BASE.boostMultiplier,
    turnRate: SHIP_BASE.turnRate * (1 + upgrades.ionDrive * 0.08),
    fuelBurnPerSec: SHIP_BASE.fuelBurnPerSec * fuelBurnMult,
    boostBurnMultiplier: SHIP_BASE.boostBurnMultiplier,
    scanRange: SHIP_BASE.scanRange + upgrades.spectrometer * 340 + (b.scanRange || 0),
    scanCooldown: Math.max(0.75, SHIP_BASE.scanCooldown - upgrades.spectrometer * 0.18),
    orbitalLockTime: SHIP_BASE.orbitalLockTime / scanSpeedMult,
    scoopRate: SHIP_BASE.scoopRate * scoopMult,
    heatCoolRate: SHIP_BASE.heatCoolRate * coolingMult,
    coronaHeatRate: SHIP_BASE.coronaHeatRate * Math.max(0.42, 1 - upgrades.coronaScoop * 0.18 - upgrades.ablativeHull * 0.12),
    flareDamageScale: Math.max(0.32, 1 - upgrades.ablativeHull * 0.24),
    roverMaxBattery: ROVER_CONFIG.maxBattery + upgrades.roverChassis * 35,
    roverDrillTime: ROVER_CONFIG.drillTime / (1 + upgrades.roverChassis * 0.32),
    roverJumpThrust: ROVER_CONFIG.jumpThrust * (1 + upgrades.roverChassis * 0.14),
  };
}

export function purchaseUpgrade(state, upgradeId) {
  const def = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
  if (!def) return { ok: false, reason: 'Unknown subsystem' };

  const currentLevel = state.upgrades[upgradeId] ?? 0;
  if (currentLevel >= def.maxLevel) {
    return { ok: false, reason: 'Subsystem at maximum tier' };
  }

  const cost = getUpgradeCost(upgradeId, currentLevel);
  if (state.resources.data < cost.data || state.resources.ore < cost.ore) {
    return { ok: false, reason: `Needs ${cost.data} DATA and ${cost.ore} ORE` };
  }

  state.resources.data -= cost.data;
  state.resources.ore -= cost.ore;
  state.upgrades[upgradeId] = currentLevel + 1;
  state.specs = computeShipSpecs(state.upgrades, state.discoveryBonuses);

  if (upgradeId === 'fuelTanks') {
    state.ship.fuel = state.specs.maxFuel;
  } else if (upgradeId === 'ablativeHull') {
    state.ship.hull = Math.min(state.specs.maxHull, state.ship.hull + 35);
  }

  return {
    ok: true,
    name: def.name,
    newLevel: state.upgrades[upgradeId],
  };
}

export function estimateFuelRange(ship, specs) {
  // Approximate strategic one-way cruise envelope (accounting for drift & deceleration burn)
  const cruiseSpeed = 240 * (specs.thrustAccel / SHIP_BASE.thrustAccel);
  const effectiveBurn = specs.fuelBurnPerSec * 0.42;
  const burnSeconds = ship.fuel / Math.max(0.5, effectiveBurn);
  return Math.min(3400, burnSeconds * cruiseSpeed * 0.68);
}

export function estimateSafeReturnRange(ship, specs) {
  // Conservative round-trip envelope reserving 15% maneuvering margin
  return estimateFuelRange(ship, specs) * 0.44;
}

export function estimateRouteFuelCost(origin, target, specs) {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dist = Math.hypot(dx, dy);
  const rangePerUnitFuel = estimateFuelRange({ fuel: 1 }, specs);
  return Math.max(1, Math.round(dist / Math.max(1, rangePerUnitFuel)));
}
