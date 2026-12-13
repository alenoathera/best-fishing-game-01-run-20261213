/**
 * Entrypoint: fixed-step loop (1/60s), visibility auto-pause, URL seed/shot staging.
 */

import { createInputController } from './input.js';
import { renderGame } from './render.js';
import { createGameState, FIXED_DT, stepSimulation } from './rules.js';
import { runShotAutopilot, signalShotReady } from './shots.js';
import { createSoundEngine } from './sound.js';

function init() {
  const canvas = document.getElementById('gameCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const params = new URLSearchParams(window.location.search);
  const seedParam = params.get('seed') || 'larkwater-01';
  const shotParam = params.get('shot');

  const sound = createSoundEngine();
  const state = createGameState(seedParam, sound);
  const { inputState } = createInputController(canvas, state);

  // Expose read-only inspection helper for verification
  window.__gameState = state;

  if (shotParam) {
    sound.setMuted(true);
    runShotAutopilot(state, shotParam);
    renderGame(ctx, state, inputState);
    signalShotReady();
    return;
  }

  // Auto-pause when tab hides
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'playing') {
      state.mode = 'paused';
      inputState.holdingAction = false;
    }
  });

  let lastTime = performance.now();
  let accumulator = 0;

  function frame(now) {
    const elapsed = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    accumulator += elapsed;

    while (accumulator >= FIXED_DT) {
      if (state.mode === 'playing') {
        stepSimulation(state, FIXED_DT, inputState);
      } else if (state.mode === 'title') {
        state.simTime += FIXED_DT;
      }
      accumulator -= FIXED_DT;
    }

    renderGame(ctx, state, inputState);
    window.requestAnimationFrame(frame);
  }

  window.requestAnimationFrame(frame);
}

init();
