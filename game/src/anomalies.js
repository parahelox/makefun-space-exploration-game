// Branching field anomaly encounters: discoveries offer risk-reward choices that reshape the next move.

export const ANOMALY_ENCOUNTERS = Object.freeze({
  'bramwell-orbital': {
    id: 'enc-bramwell',
    badge: 'DERELICT ENCOUNTER · CHOICE',
    title: 'Hulk Bramwell-2 Auxiliary Core',
    prompt: 'The drifting barge reactor holds one unstable charge cycle. Choose one extraction before venting:',
    options: [
      { key: '1', label: 'Decode Full Nav Tape', delta: '+65 DATA · +20 HEAT', data: 65, ore: 0, fuel: 0, hull: 0, heat: 20, revealAll: true },
      { key: '2', label: 'Siphon Cryo-Propellant', delta: '+52 FUEL · +15 DATA', data: 15, ore: 0, fuel: 52, hull: 0, heat: 0 },
      { key: '3', label: 'Strip Titanium Plating', delta: '+34 ORE · +25 HULL', data: 0, ore: 34, fuel: 0, hull: 25, heat: 0 },
    ],
  },
  'saffron-orbital': {
    id: 'enc-saffron',
    badge: 'ATMOSPHERIC ENCOUNTER · CHOICE',
    title: 'Saffron Anticyclone Plume',
    prompt: 'Deep pressure currents lift rare metallic deuterium toward your magnetic scoop aperture:',
    options: [
      { key: '1', label: 'Dive For Deep Plume', delta: '+60 FUEL · +26 HEAT', data: 15, ore: 0, fuel: 60, hull: 0, heat: 26 },
      { key: '2', label: 'Drop Barometric Buoy', delta: '+55 DATA · SAFE', data: 55, ore: 8, fuel: 15, hull: 0, heat: 0 },
    ],
  },
  'umbral-orbital': {
    id: 'enc-umbral',
    badge: 'SINGULARITY ENCOUNTER · CHOICE',
    title: 'Einstein Ring Echo Harmonics',
    prompt: 'Gravitational lensing folds starlight into a repeating cartographic cipher around the horizon:',
    options: [
      { key: '1', label: 'Phase-Lock Harmonic Key', delta: '+80 DATA · +1 GATE KEY', data: 80, ore: 10, fuel: 15, hull: 0, heat: 16, extraKey: true },
      { key: '2', label: 'Harvest Accretion Shards', delta: '+42 ORE · +40 FUEL', data: 20, ore: 42, fuel: 40, hull: 0, heat: 12 },
      { key: '3', label: 'Stabilize Hull Field', delta: '+45 HULL · COOLDOWN', data: 25, ore: 0, fuel: 25, hull: 45, heat: -40 },
    ],
  },
  'observatory-hulk': {
    id: 'enc-observatory',
    badge: 'VAULT ENCOUNTER · CHOICE',
    title: 'Astrolabe Orrery Chamber',
    prompt: 'Brass celestial rings hum inside the unpressurized vault as solar dust drifts across the lens:',
    options: [
      { key: '1', label: 'Copy Crown Coordinates', delta: '+90 DATA · REVEAL ALL', data: 90, ore: 0, fuel: 15, hull: 0, heat: 0, revealAll: true },
      { key: '2', label: 'Recover Capacitor Cells', delta: '+65 FUEL · +30 ORE', data: 20, ore: 30, fuel: 65, hull: 0, heat: 0 },
    ],
  },
});

export function getAnomalyEncounter(discoveryKey) {
  return ANOMALY_ENCOUNTERS[discoveryKey] || null;
}

export function resolveAnomalyChoice(state, optionIndex, onPopup, audio) {
  const enc = state.activeEncounter;
  if (!enc) return false;
  const opt = enc.options[optionIndex];
  if (!opt) return false;

  state.resources.data += opt.data || 0;
  state.resources.ore += opt.ore || 0;
  state.ship.fuel = Math.min(state.specs.maxFuel, state.ship.fuel + (opt.fuel || 0));
  state.ship.hull = Math.min(state.specs.maxHull, state.ship.hull + (opt.hull || 0));
  state.ship.heat = Math.max(0, Math.min(state.specs.maxHeat, state.ship.heat + (opt.heat || 0)));

  if (opt.extraKey) {
    state.sector.gateKeys += 1;
  }
  if (opt.revealAll) {
    for (const b of state.sector.bodies) b.revealed = true;
  }

  state.activeEncounter = null;
  state.announcement = `Encounter resolved: ${opt.label} (${opt.delta}).`;
  if (onPopup) onPopup(state.ship.x, state.ship.y - 34, opt.delta, '#ffe29a');
  if (audio) audio.playDiscoveryChord();
  return true;
}
