/**
 * Deterministic fixed-step simulation (1/60s) for Larkwater Cast.
 */

import { CANVAS_W, WATERLINE_Y } from './palette.js';
import {
  BAITS,
  BAITS_BY_ID,
  SPECIES,
  SPECIES_BY_ID,
  SPOTS,
  SPOTS_BY_ID,
  TIME_PHASES,
  UPGRADE_DEFS,
} from './world.js';
import { createRng } from './rng.js';

export const FIXED_DT = 1 / 60;
export const WATER_LEFT_X = 180;
export const WATER_RIGHT_X = 955;

export function getUpgradeTier(key, level) {
  const def = UPGRADE_DEFS.find((u) => u.key === key);
  if (!def) return null;
  const idx = Math.max(0, Math.min(def.tiers.length - 1, level - 1));
  return def.tiers[idx];
}

export function getNextUpgradeTier(key, level) {
  const def = UPGRADE_DEFS.find((u) => u.key === key);
  if (!def) return null;
  if (level >= def.tiers.length) return null;
  return def.tiers[level];
}

export function getTimeInfo(timeValue) {
  const wrapped = ((timeValue % 4) + 4) % 4;
  const index = Math.floor(wrapped);
  const nextIndex = (index + 1) % 4;
  const frac = wrapped - index;
  return {
    phase: TIME_PHASES[index],
    nextPhase: TIME_PHASES[nextIndex],
    blend: frac,
    wrapped,
  };
}

export function getAnglerAnchor(spotId) {
  const spot = SPOTS_BY_ID[spotId] || SPOTS[0];
  if (spot.platform === 'boat') {
    return { x: 152, y: WATERLINE_Y - 6, rodTipX: 204, rodTipY: WATERLINE_Y - 56 };
  }
  return { x: 112, y: WATERLINE_Y - 24, rodTipX: 174, rodTipY: WATERLINE_Y - 68 };
}

function createInitialLog() {
  const log = {};
  for (const s of SPECIES) {
    log[s.id] = { count: 0, bestKg: 0, totalValue: 0 };
  }
  return log;
}

export function createGameState(seed = 'larkwater-01', sound = null) {
  const rng = createRng(seed);

  const state = {
    seed,
    rng,
    sound,
    mode: 'title', // 'title' | 'playing' | 'paused' | 'day_summary'
    modal: null, // null | 'shop' | 'log' | 'spot'
    simTime: 0,
    day: 1,
    timeValue: 0.25, // 0..4 (0=dawn, 1=day, 2=dusk, 3=night)
    spotId: SPOTS[0].id,
    baitId: 'worm',
    unlockedBaits: { worm: true, spinner: false, glow_jig: false },
    upgrades: { rod: 1, line: 1, reel: 1 },

    balance: 20,
    totalCatches: 0,
    dayCatches: [],
    dayEarnings: 0,
    lifetimeEarnings: 0,
    lifetimeLog: createInitialLog(),

    // Aiming & casting state
    castPhase: 'idle', // 'idle' | 'charging' | 'flying' | 'waiting' | 'biting' | 'fighting' | 'landing' | 'result'
    aimAngle: -0.44, // radians (-0.75 steep high .. -0.15 flat)
    aimTargetX: 580,
    chargePower: 0,
    chargeDir: 1,
    rodBend: 0,

    bobber: {
      x: 174,
      y: 210,
      vx: 0,
      vy: 0,
      depthY: WATERLINE_Y + 12,
      targetDepthY: WATERLINE_Y + 90,
      dipOffset: 0,
      bobPhase: 0,
      inWater: false,
    },

    // Ambient underwater fish
    fishPool: [],
    waitTimer: 0,
    nextBiteCooldown: 1.8,

    // Active bite / fight
    biteFish: null,
    biteTimer: 0,
    biteMaxWindow: 1.15,

    fight: null,
    landingFish: null,
    lastCatchCard: null,

    // Visual feedback
    particles: [],
    ripples: [],
    wakeBubbles: [],
    toast: null, // { text, tone, timer }
  };

  populateFishPool(state);
  return state;
}

function pickSpeciesForEnvironment(state) {
  const spot = SPOTS_BY_ID[state.spotId] || SPOTS[0];
  const bait = BAITS_BY_ID[state.baitId] || BAITS[0];
  const { phase } = getTimeInfo(state.timeValue);
  const candidates = spot.speciesIds.map((id) => SPECIES_BY_ID[id]).filter(Boolean);

  return state.rng.weightedPick(candidates, (sp) => {
    let w = sp.rarity;
    if (sp.activeTimes.includes(phase)) w *= 2.15;
    else w *= 0.45;
    if (bait.preferredSpecies.includes(sp.id)) w *= 1.85;
    if (bait.glow && (phase === 'dusk' || phase === 'night')) w *= 1.35;
    return w;
  });
}

function spawnAmbientFish(state, anywhereX = true) {
  const spot = SPOTS_BY_ID[state.spotId] || SPOTS[0];
  const sp = pickSpeciesForEnvironment(state);
  const waterDepth = spot.bedY - WATERLINE_Y;
  const minY = WATERLINE_Y + 34 + sp.depthBand[0] * (waterDepth - 54);
  const maxY = WATERLINE_Y + 34 + sp.depthBand[1] * (waterDepth - 54);
  const y = state.rng.range(minY, Math.max(minY + 12, maxY));
  const dir = state.rng.next() < 0.5 ? 1 : -1;
  const x = anywhereX
    ? state.rng.range(WATER_LEFT_X + 70, WATER_RIGHT_X - 50)
    : dir > 0
      ? WATER_LEFT_X + 35
      : WATER_RIGHT_X - 35;

  const weight = Number(state.rng.range(sp.minKg, sp.maxKg).toFixed(2));
  const sizeNorm = (weight - sp.minKg) / Math.max(0.1, sp.maxKg - sp.minKg);
  const scale = 0.78 + sizeNorm * 0.42 + Math.min(0.45, sp.maxKg / 26);

  return {
    uid: Math.floor(state.rng.next() * 1e9),
    speciesId: sp.id,
    weight,
    x,
    y,
    homeY: y,
    dir,
    speed: state.rng.range(24, 46),
    scale,
    swimPhase: state.rng.range(0, Math.PI * 2),
    interest: 0, // 0 cruising, 1 approaching bait, 2 nibbling
    spookedTimer: 0,
  };
}

export function populateFishPool(state) {
  state.fishPool = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    state.fishPool.push(spawnAmbientFish(state, true));
  }
}

export function setToast(state, text, tone = 'info', duration = 2.4) {
  state.toast = { text, tone, timer: duration, maxTimer: duration };
}

function spawnSplash(state, x, y, count = 12, power = 1.0) {
  for (let i = 0; i < count; i++) {
    const angle = state.rng.range(-Math.PI * 0.92, -Math.PI * 0.08);
    const speed = state.rng.range(55, 190) * power;
    state.particles.push({
      x: x + state.rng.range(-8, 8),
      y: y + state.rng.range(-3, 3),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: state.rng.range(2.2, 4.8) * Math.min(1.4, power),
      life: 0,
      maxLife: state.rng.range(0.32, 0.65),
      color: state.rng.next() < 0.65 ? '#e7f4f8' : '#9ed4e3',
    });
  }
  state.ripples.push({
    x,
    y: WATERLINE_Y,
    rx: 8,
    maxRx: 38 * power,
    life: 0,
    maxLife: 0.75 * Math.min(1.4, power),
  });
}

function spawnBiteRipple(state, x) {
  state.ripples.push({
    x,
    y: WATERLINE_Y,
    rx: 6,
    maxRx: 52,
    life: 0,
    maxLife: 0.72,
    isBite: true,
  });
}

export function startPlaying(state) {
  state.mode = 'playing';
  state.modal = null;
}

export function togglePause(state) {
  if (state.mode === 'playing') {
    state.mode = 'paused';
  } else if (state.mode === 'paused') {
    state.mode = 'playing';
  }
}

export function restartRun(state) {
  const fresh = createGameState(state.seed, state.sound);
  Object.assign(state, fresh);
  state.mode = 'playing';
}

export function selectSpot(state, spotId) {
  if (!SPOTS_BY_ID[spotId]) return false;
  if (state.castPhase !== 'idle' && state.castPhase !== 'result') {
    setToast(state, 'Reel in before moving spots', 'warn', 1.8);
    return false;
  }
  state.spotId = spotId;
  state.castPhase = 'idle';
  state.lastCatchCard = null;
  state.modal = null;
  populateFishPool(state);
  setToast(state, `Moved to ${SPOTS_BY_ID[spotId].name}`, 'info', 2.0);
  return true;
}

export function selectOrBuyBait(state, baitId) {
  const bait = BAITS_BY_ID[baitId];
  if (!bait) return false;
  if (state.unlockedBaits[baitId]) {
    if (state.castPhase !== 'idle' && state.castPhase !== 'result') {
      setToast(state, 'Reel in to swap bait', 'warn', 1.6);
      return false;
    }
    state.baitId = baitId;
    setToast(state, `Equipped ${bait.name}`, 'info', 1.8);
    return true;
  }
  if (state.balance < bait.cost) {
    setToast(state, `Need $${bait.cost} for ${bait.name}`, 'warn', 2.0);
    return false;
  }
  state.balance -= bait.cost;
  state.unlockedBaits[baitId] = true;
  state.baitId = baitId;
  state.sound?.buy();
  setToast(state, `Bought ${bait.name}!`, 'good', 2.2);
  return true;
}

export function buyUpgrade(state, key) {
  const current = state.upgrades[key] || 1;
  const next = getNextUpgradeTier(key, current);
  if (!next) {
    setToast(state, 'Already at max tier', 'info', 1.6);
    return false;
  }
  if (state.balance < next.cost) {
    setToast(state, `Need $${next.cost} for ${next.label}`, 'warn', 2.0);
    return false;
  }
  state.balance -= next.cost;
  state.upgrades[key] = next.level;
  state.sound?.buy();
  setToast(state, `Upgraded to ${next.label}!`, 'good', 2.2);
  return true;
}

export function advanceTimePhase(state) {
  if (state.castPhase !== 'idle' && state.castPhase !== 'result') {
    setToast(state, 'Finish the current cast first', 'warn', 1.6);
    return false;
  }
  const currentIdx = Math.floor(((state.timeValue % 4) + 4) % 4);
  if (currentIdx === 3) {
    endCurrentDay(state);
    return true;
  }
  state.timeValue = currentIdx + 1 + 0.12;
  populateFishPool(state);
  const { phase } = getTimeInfo(state.timeValue);
  setToast(state, `Time shifted to ${phase.toUpperCase()}`, 'info', 2.0);
  return true;
}

export function endCurrentDay(state) {
  state.castPhase = 'idle';
  state.biteFish = null;
  state.fight = null;
  state.landingFish = null;
  state.lastCatchCard = null;
  state.modal = null;
  state.mode = 'day_summary';
}

export function startNextDay(state) {
  state.day += 1;
  state.timeValue = 0.2;
  state.dayCatches = [];
  state.dayEarnings = 0;
  state.castPhase = 'idle';
  state.mode = 'playing';
  state.modal = null;
  populateFishPool(state);
  setToast(state, `Day ${state.day} · Dawn breaks over Larkwater`, 'info', 2.4);
}

export function setAimFromCanvas(state, canvasX, canvasY) {
  if (state.castPhase !== 'idle' && state.castPhase !== 'charging') return;
  const anchor = getAnglerAnchor(state.spotId);
  const dx = Math.max(90, Math.min(WATER_RIGHT_X - anchor.rodTipX, canvasX - anchor.rodTipX));
  const dy = canvasY - anchor.rodTipY;
  const rawAngle = Math.atan2(dy * 0.45 - 115, dx);
  state.aimAngle = Math.max(-0.78, Math.min(-0.18, rawAngle));
  state.aimTargetX = Math.max(255, Math.min(WATER_RIGHT_X - 28, canvasX));
}

export function beginCastCharge(state) {
  if (state.mode !== 'playing' || state.modal) return;
  if (state.castPhase === 'result') {
    state.lastCatchCard = null;
    state.castPhase = 'idle';
  }
  if (state.castPhase !== 'idle') return;
  state.castPhase = 'charging';
  state.chargePower = 0.14;
  state.chargeDir = 1;
}

export function releaseCast(state) {
  if (state.castPhase !== 'charging') return;
  const anchor = getAnglerAnchor(state.spotId);
  const rod = getUpgradeTier('rod', state.upgrades.rod);
  const bait = BAITS_BY_ID[state.baitId] || BAITS[0];
  const spot = SPOTS_BY_ID[state.spotId] || SPOTS[0];

  const power = Math.max(0.22, Math.min(1, state.chargePower));
  const maxReach = Math.min(WATER_RIGHT_X - anchor.rodTipX - 25, rod.maxCastDist * 0.88);
  const dist = 120 + power * maxReach;
  const targetX = Math.min(WATER_RIGHT_X - 25, anchor.rodTipX + dist);

  const flightTime = 0.46 + power * 0.34;
  const vx = (targetX - anchor.rodTipX) / flightTime;
  const g = 940;
  const vy = (WATERLINE_Y - anchor.rodTipY - 0.5 * g * flightTime * flightTime) / flightTime;

  state.bobber.x = anchor.rodTipX;
  state.bobber.y = anchor.rodTipY;
  state.bobber.vx = vx;
  state.bobber.vy = vy;
  state.bobber.inWater = false;
  state.bobber.depthY = WATERLINE_Y + 6;
  const maxBaitDepth = spot.bedY - 26;
  state.bobber.targetDepthY = Math.min(
    maxBaitDepth,
    WATERLINE_Y + 55 + bait.sinkSpeed * 2.2 + power * 95
  );
  state.bobber.dipOffset = 0;

  state.castPhase = 'flying';
  state.waitTimer = 0;
  state.nextBiteCooldown = 1.1;
  state.sound?.cast();
}

export function handleActionPress(state) {
  if (state.mode === 'title') {
    startPlaying(state);
    return;
  }
  if (state.mode !== 'playing' || state.modal) return;

  if (state.castPhase === 'result') {
    state.lastCatchCard = null;
    state.castPhase = 'idle';
    return;
  }

  if (state.castPhase === 'idle') {
    beginCastCharge(state);
    return;
  }

  if (state.castPhase === 'waiting') {
    // Reeling in early before a bite resets to idle
    state.castPhase = 'idle';
    state.bobber.inWater = false;
    for (const f of state.fishPool) f.interest = 0;
    setToast(state, 'Line retrieved', 'info', 1.4);
    return;
  }

  if (state.castPhase === 'biting') {
    hookBiteFish(state);
  }
}

export function hookBiteFish(state) {
  const fish = state.biteFish;
  if (!fish) return;
  const sp = SPECIES_BY_ID[fish.speciesId];
  const anchor = getAnglerAnchor(state.spotId);
  const startDist = Math.max(120, Math.hypot(fish.x - anchor.rodTipX, fish.y - WATERLINE_Y));
  const sizeFactor = 0.8 + (fish.weight / Math.max(1, sp.maxKg)) * 0.55;

  state.castPhase = 'fighting';
  state.biteFish = null;
  state.fight = {
    fish,
    species: sp,
    x: fish.x,
    y: Math.max(WATERLINE_Y + 46, fish.y),
    distance: startDist,
    maxDistance: Math.min(WATER_RIGHT_X - anchor.rodTipX + 85, startDist + 175),
    tension: 28,
    phase: 'rest', // 'run' | 'rest'
    phaseTimer: 0,
    phaseDuration: 1.75,
    stamina: sp.stamina * sizeFactor,
    maxStamina: sp.stamina * sizeFactor,
    runStrength: sp.strength * sizeFactor,
    swimPhase: 0,
    facing: 1,
    leapOffset: 0,
  };

  spawnSplash(state, fish.x, WATERLINE_Y, 14, 1.15);
  state.sound?.hook();
  setToast(state, `Hooked a ${sp.name}! Read its runs`, 'good', 2.0);
}

function resolveCatch(state) {
  const f = state.fight;
  if (!f) return;
  const sp = f.species;
  const weight = f.fish.weight;
  const value = Math.max(5, Math.round(sp.baseValue + weight * sp.valuePerKg));

  const logEntry = state.lifetimeLog[sp.id];
  const isPersonalBest = weight > logEntry.bestKg;
  logEntry.count += 1;
  if (isPersonalBest) logEntry.bestKg = weight;
  logEntry.totalValue += value;

  state.balance += value;
  state.dayEarnings += value;
  state.lifetimeEarnings += value;
  state.totalCatches += 1;

  const record = {
    speciesId: sp.id,
    name: sp.name,
    weight,
    value,
    isPersonalBest,
    timeLabel: getTimeInfo(state.timeValue).phase,
    spotName: SPOTS_BY_ID[state.spotId]?.name ?? 'Willow Pier',
  };
  state.dayCatches.unshift(record);
  state.lastCatchCard = record;

  // Replace caught fish in pool
  state.fishPool = state.fishPool.filter((item) => item.uid !== f.fish.uid);
  state.fishPool.push(spawnAmbientFish(state, false));

  // Advance clock gently after a catch (4 catches ~ 1.4 phases)
  state.timeValue = Math.min(3.92, state.timeValue + 0.34);

  const anchor = getAnglerAnchor(state.spotId);
  state.landingFish = {
    species: sp,
    scale: f.fish.scale,
    startX: Math.max(anchor.rodTipX + 45, f.x),
    startY: WATERLINE_Y + 12,
    targetX: anchor.x + 28,
    targetY: anchor.y - 16,
    timer: 0,
    duration: 0.58,
  };

  state.fight = null;
  state.castPhase = 'landing';
  spawnSplash(state, state.landingFish.startX, WATERLINE_Y, 18, 1.35);
  state.sound?.splash(true);
  state.sound?.land();
}

export function stepSimulation(state, dt, inputState = {}) {
  if (state.mode !== 'playing') return;

  state.simTime += dt;

  // Update toast timer
  if (state.toast) {
    state.toast.timer -= dt;
    if (state.toast.timer <= 0) state.toast = null;
  }

  // Update particles & ripples
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life += dt;
    p.vy += 420 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life >= p.maxLife) state.particles.splice(i, 1);
  }
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const r = state.ripples[i];
    r.life += dt;
    if (r.life >= r.maxLife) state.ripples.splice(i, 1);
  }
  for (let i = state.wakeBubbles.length - 1; i >= 0; i--) {
    const b = state.wakeBubbles[i];
    b.life += dt;
    b.y -= 32 * dt;
    b.x += Math.sin(b.life * 8) * 12 * dt;
    if (b.life >= b.maxLife) state.wakeBubbles.splice(i, 1);
  }

  // Very gentle ambient clock progression while playing
  if (state.timeValue < 3.92) {
    state.timeValue = Math.min(3.92, state.timeValue + dt * 0.0085);
  }

  const spot = SPOTS_BY_ID[state.spotId] || SPOTS[0];
  const bait = BAITS_BY_ID[state.baitId] || BAITS[0];
  const rod = getUpgradeTier('rod', state.upgrades.rod);
  const line = getUpgradeTier('line', state.upgrades.line);
  const reel = getUpgradeTier('reel', state.upgrades.reel);

  // Update ambient underwater fish
  const lureX = state.bobber.x;
  const lureY = state.bobber.depthY;
  const lureActive = state.castPhase === 'waiting';

  for (const fish of state.fishPool) {
    if (fish.spookedTimer > 0) fish.spookedTimer = Math.max(0, fish.spookedTimer - dt);

    const isHooked = state.fight && state.fight.fish.uid === fish.uid;
    const isBiting = state.biteFish && state.biteFish.uid === fish.uid;
    if (isHooked || isBiting) continue;

    if (lureActive && fish.spookedTimer <= 0 && !state.biteFish) {
      const distToLure = Math.hypot(fish.x - lureX, fish.y - lureY);
      const detectRadius = bait.biteRadius * (bait.preferredSpecies.includes(fish.speciesId) ? 1.25 : 0.92);
      if (distToLure < detectRadius) {
        fish.interest = 1;
      } else if (distToLure > detectRadius * 1.45) {
        fish.interest = 0;
      }
    } else {
      fish.interest = 0;
    }

    if (fish.interest === 1 && lureActive) {
      const dx = lureX - fish.x;
      const dy = lureY - fish.y;
      const dist = Math.hypot(dx, dy);
      fish.dir = dx >= 0 ? 1 : -1;
      const approachSpeed = fish.speed * 1.38 * bait.attractBonus;
      if (dist > 14) {
        fish.x += (dx / dist) * approachSpeed * dt;
        fish.y += (dy / dist) * approachSpeed * dt;
        fish.swimPhase += dt * 7.5;
      } else if (state.nextBiteCooldown <= 0) {
        // Trigger bite!
        fish.interest = 2;
        state.biteFish = fish;
        state.castPhase = 'biting';
        state.biteTimer = 0;
        state.biteMaxWindow = rod.hookWindow;
        spawnBiteRipple(state, state.bobber.x);
        state.sound?.bite();
      }
    } else {
      const spBoost = fish.spookedTimer > 0 ? 2.1 : 1.0;
      fish.x += fish.dir * fish.speed * spBoost * dt;
      fish.y += (fish.homeY - fish.y) * 1.1 * dt + Math.sin(state.simTime * 1.6 + fish.uid) * 4 * dt;
      fish.swimPhase += dt * (4.2 * spBoost);
      if (fish.x < WATER_LEFT_X + 35) {
        fish.x = WATER_LEFT_X + 35;
        fish.dir = 1;
      } else if (fish.x > WATER_RIGHT_X - 35) {
        fish.x = WATER_RIGHT_X - 35;
        fish.dir = -1;
      }
      fish.y = Math.max(WATERLINE_Y + 32, Math.min(spot.bedY - 22, fish.y));
    }
  }

  // Phase-specific updates
  if (state.castPhase === 'idle') {
    state.rodBend *= 0.86;
  } else if (state.castPhase === 'charging') {
    state.chargePower += state.chargeDir * dt * 1.18;
    if (state.chargePower >= 1) {
      state.chargePower = 1;
      state.chargeDir = -1;
    } else if (state.chargePower <= 0.14) {
      state.chargePower = 0.14;
      state.chargeDir = 1;
    }
    state.rodBend = -state.chargePower * 0.45;
  } else if (state.castPhase === 'flying') {
    state.bobber.vy += 940 * dt;
    state.bobber.x += state.bobber.vx * dt;
    state.bobber.y += state.bobber.vy * dt;
    state.rodBend *= 0.9;
    if (state.bobber.y >= WATERLINE_Y) {
      state.bobber.y = WATERLINE_Y;
      state.bobber.inWater = true;
      state.bobber.depthY = WATERLINE_Y + 12;
      state.castPhase = 'waiting';
      spawnSplash(state, state.bobber.x, WATERLINE_Y, 10, 0.85);
      state.sound?.splash(false);
    }
  } else if (state.castPhase === 'waiting') {
    state.waitTimer += dt;
    state.nextBiteCooldown = Math.max(0, state.nextBiteCooldown - dt);
    state.bobber.bobPhase += dt * 3.1;
    state.bobber.dipOffset = Math.sin(state.bobber.bobPhase) * 2.4;
    if (state.bobber.depthY < state.bobber.targetDepthY) {
      state.bobber.depthY = Math.min(
        state.bobber.targetDepthY,
        state.bobber.depthY + bait.sinkSpeed * dt
      );
    }
    // Guarantee an approach if player waits > 4s
    if (state.waitTimer > 3.6 && state.fishPool.length > 0) {
      const anyApproaching = state.fishPool.some((f) => f.interest > 0);
      if (!anyApproaching) {
        let closest = state.fishPool[0];
        let bestDist = Infinity;
        for (const f of state.fishPool) {
          if (f.spookedTimer > 0) continue;
          const d = Math.hypot(f.x - state.bobber.x, f.y - state.bobber.depthY);
          if (d < bestDist) {
            bestDist = d;
            closest = f;
          }
        }
        if (closest) {
          closest.interest = 1;
          closest.spookedTimer = 0;
        }
      }
    }
  } else if (state.castPhase === 'biting') {
    state.biteTimer += dt;
    state.bobber.dipOffset = 10 + Math.sin(state.biteTimer * 28) * 3.5;
    if (Math.floor((state.biteTimer - dt) * 3.2) < Math.floor(state.biteTimer * 3.2)) {
      spawnBiteRipple(state, state.bobber.x);
    }
    if (state.biteTimer >= state.biteMaxWindow) {
      // Missed bite!
      if (state.biteFish) {
        state.biteFish.interest = 0;
        state.biteFish.spookedTimer = 3.5;
      }
      state.biteFish = null;
      state.castPhase = 'waiting';
      state.nextBiteCooldown = 1.6;
      state.bobber.dipOffset = 0;
      setToast(state, 'Missed the bite — watch the bobber dip!', 'warn', 2.0);
    }
  } else if (state.castPhase === 'fighting') {
    const f = state.fight;
    if (!f) return;

    const isReeling = Boolean(inputState.holdingAction);
    f.phaseTimer += dt;

    if (f.phaseTimer >= f.phaseDuration) {
      f.phaseTimer = 0;
      if (f.phase === 'run') {
        f.phase = 'rest';
        f.phaseDuration = state.rng.range(1.5, 2.35);
      } else {
        f.phase = 'run';
        const staminaFactor = 0.55 + 0.45 * (f.stamina / f.maxStamina);
        f.phaseDuration = state.rng.range(1.1, 1.85) * staminaFactor / Math.sqrt(f.species.runFreq);
      }
    }

    const anchor = getAnglerAnchor(state.spotId);

    if (f.phase === 'run') {
      f.stamina = Math.max(0.25 * f.maxStamina, f.stamina - dt * 0.6);
      f.swimPhase += dt * 19;
      f.facing = 1;
      // Fish surges outward
      const pullOut = 32 * f.runStrength;
      if (isReeling) {
        // Fighting directly against a running fish spikes tension sharply!
        const tensionRise = (58 * f.runStrength) / line.tensionResist;
        f.tension += tensionRise * dt;
        f.distance += pullOut * 0.25 * dt;
        state.sound?.reelTick(state.simTime, f.tension / 100);
      } else {
        // Letting drag slip bleeds tension smoothly while losing a little line
        f.tension = Math.max(12, f.tension - reel.tensionBleed * 0.85 * dt);
        f.distance += pullOut * 0.65 * dt;
      }
      if (state.rng.next() < 0.35) {
        state.wakeBubbles.push({
          x: f.x + state.rng.range(-8, 8),
          y: f.y + state.rng.range(-6, 6),
          r: state.rng.range(2, 4.5),
          life: 0,
          maxLife: 0.65,
        });
      }
    } else {
      // REST phase: safe to reel in
      f.swimPhase += dt * 7.5;
      if (isReeling) {
        f.facing = -1;
        const gain = (reel.reelSpeed / Math.pow(f.runStrength, 0.42)) * dt;
        f.distance -= gain;
        const steadyTension = (17 * f.runStrength) / line.tensionResist;
        f.tension += steadyTension * dt;
        state.sound?.reelTick(state.simTime, f.tension / 100);
      } else {
        f.facing = 1;
        f.tension = Math.max(8, f.tension - reel.tensionBleed * 1.15 * dt);
        f.distance += 12 * dt;
      }
    }

    // Update hooked fish visual position based on distance from rod tip
    const ratio = Math.max(0, Math.min(1, f.distance / f.maxDistance));
    const targetX = anchor.rodTipX + 24 + ratio * (WATER_RIGHT_X - anchor.rodTipX - 48);
    const desiredDepth = Math.min(
      spot.bedY - 26,
      WATERLINE_Y + 56 + ratio * (spot.bedY - WATERLINE_Y - 110) + Math.sin(state.simTime * 2.6) * 14
    );
    f.x += (targetX - f.x) * Math.min(1, dt * 8);
    f.y += (desiredDepth - f.y) * Math.min(1, dt * 5);
    state.bobber.x = f.x - 14 * f.facing;
    state.bobber.y = Math.max(WATERLINE_Y + 6, f.y - 16);
    state.bobber.depthY = state.bobber.y;
    state.rodBend = 0.22 + (f.tension / 100) * 0.68;

    // Check failure / landing conditions
    if (f.tension >= 100) {
      state.fight = null;
      state.castPhase = 'idle';
      state.rodBend = 0;
      state.sound?.snap();
      setToast(state, 'Line snapped! Ease off when the fish runs.', 'danger', 2.6);
      return;
    }
    if (f.distance >= f.maxDistance + 24) {
      state.fight = null;
      state.castPhase = 'idle';
      state.rodBend = 0;
      setToast(state, 'Too much slack — fish slipped the hook!', 'warn', 2.4);
      return;
    }
    if (f.distance <= 16) {
      resolveCatch(state);
    }
  } else if (state.castPhase === 'landing') {
    state.rodBend *= 0.85;
    if (state.landingFish) {
      state.landingFish.timer += dt;
      if (state.landingFish.timer >= state.landingFish.duration) {
        state.landingFish = null;
        state.castPhase = 'result';
      }
    } else {
      state.castPhase = 'result';
    }
  }
}
