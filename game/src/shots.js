/**
 * Deterministic ?shot= staging driven by a real-rules autopilot.
 */

import {
  beginCastCharge,
  FIXED_DT,
  handleActionPress,
  releaseCast,
  selectSpot,
  startPlaying,
  stepSimulation,
} from './rules.js';

export function runShotAutopilot(state, shotName) {
  const simInput = { holdingAction: false };
  const maxSteps = 60 * 65; // up to 65 simulated seconds safety cap

  if (shotName === 'title') {
    for (let i = 0; i < 30; i++) {
      state.simTime += FIXED_DT;
    }
    return;
  }

  startPlaying(state);

  if (shotName === 'cover') {
    // Move to Driftwood Reach or keep Willow Pier at golden hour; Driftwood Reach has boat + deeper midwater
    selectSpot(state, 'driftwood_reach');
    state.toast = null;
  }

  let fightHoldFrames = 0;

  for (let step = 0; step < maxSteps; step++) {
    // Check target frame states
    if (shotName === 'catch' && state.totalCatches >= 2 && state.castPhase === 'result') {
      break;
    }
    if (shotName === 'shop' && state.totalCatches >= 2 && state.castPhase === 'result') {
      state.lastCatchCard = null;
      state.castPhase = 'idle';
      state.toast = null;
      state.modal = 'shop';
      break;
    }
    if (
      shotName === 'cover' &&
      state.totalCatches >= 2 &&
      state.castPhase === 'fighting' &&
      state.fight
    ) {
      fightHoldFrames++;
      if (
        fightHoldFrames >= 38 &&
        state.fight.tension >= 44 &&
        state.fight.distance >= 120 &&
        state.fight.x >= 380 &&
        state.fight.x <= 840
      ) {
        state.toast = null;
        break;
      }
    } else {
      fightHoldFrames = 0;
    }

    // Autopilot decisions playing the real rules
    simInput.holdingAction = false;

    if (state.castPhase === 'idle' || state.castPhase === 'result') {
      state.lastCatchCard = null;
      state.castPhase = 'idle';
      beginCastCharge(state);
    } else if (state.castPhase === 'charging') {
      if (state.chargePower >= 0.64) {
        releaseCast(state);
      }
    } else if (state.castPhase === 'biting') {
      if (state.biteTimer >= 0.16) {
        handleActionPress(state);
      }
    } else if (state.castPhase === 'fighting' && state.fight) {
      const f = state.fight;
      if (shotName === 'cover' && state.totalCatches >= 2) {
        // Keep tension vivid and readable for the cover frame
        simInput.holdingAction = f.tension < 68;
      } else {
        simInput.holdingAction = f.phase === 'rest' && f.tension < 74;
      }
    }

    stepSimulation(state, FIXED_DT, simInput);
  }
}

export function signalShotReady() {
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      window.__shotReady = true;
    });
  });
}
