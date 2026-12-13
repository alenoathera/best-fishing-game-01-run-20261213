/**
 * Unified mouse and keyboard input mapped to logical 1280x720 canvas coordinates.
 */

import { CANVAS_H, CANVAS_W } from './palette.js';
import {
  advanceTimePhase,
  beginCastCharge,
  handleActionPress,
  releaseCast,
  restartRun,
  selectOrBuyBait,
  setAimFromCanvas,
  startNextDay,
  startPlaying,
  togglePause,
} from './rules.js';

export function createInputController(canvas, state) {
  const inputState = {
    holdingAction: false,
    pointerX: 600,
    pointerY: 360,
    uiRegions: [],
  };

  function toCanvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  }

  function findRegion(x, y) {
    for (let i = inputState.uiRegions.length - 1; i >= 0; i--) {
      const r = inputState.uiRegions[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  function onPointerMove(e) {
    const pt = toCanvasPoint(e.clientX, e.clientY);
    inputState.pointerX = pt.x;
    inputState.pointerY = pt.y;
    if (state.mode === 'playing' && !state.modal) {
      setAimFromCanvas(state, pt.x, pt.y);
    }
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    state.sound?.unlock();
    const pt = toCanvasPoint(e.clientX, e.clientY);
    inputState.pointerX = pt.x;
    inputState.pointerY = pt.y;

    const hit = findRegion(pt.x, pt.y);
    if (hit) {
      hit.onClick();
      return;
    }

    if (state.mode === 'title') {
      startPlaying(state);
      return;
    }

    if (state.mode === 'day_summary') {
      startNextDay(state);
      return;
    }

    if (state.mode === 'paused') {
      togglePause(state);
      return;
    }

    if (state.modal) {
      // Clicking outside a modal backdrop closes it
      state.modal = null;
      return;
    }

    setAimFromCanvas(state, pt.x, pt.y);
    inputState.holdingAction = true;
    handleActionPress(state);
  }

  function onPointerUp(e) {
    if (e.button !== 0) return;
    if (inputState.holdingAction) {
      inputState.holdingAction = false;
      if (state.castPhase === 'charging') {
        releaseCast(state);
      }
    }
  }

  function onKeyDown(e) {
    state.sound?.unlock();
    const key = e.key.toLowerCase();

    if (key === 'm') {
      state.sound?.toggleMute();
      return;
    }

    if (key === 'p' || key === 'escape') {
      if (state.modal) {
        state.modal = null;
      } else if (state.mode === 'playing' || state.mode === 'paused') {
        togglePause(state);
      }
      return;
    }

    if (state.mode === 'title' && (key === ' ' || key === 'enter')) {
      e.preventDefault();
      startPlaying(state);
      return;
    }

    if (state.mode === 'day_summary') {
      if (key === ' ' || key === 'enter') {
        e.preventDefault();
        startNextDay(state);
      } else if (key === 'r') {
        restartRun(state);
      }
      return;
    }

    if (state.mode === 'paused') {
      if (key === 'r') restartRun(state);
      return;
    }

    if (state.mode !== 'playing') return;

    if (key === 's') {
      state.modal = state.modal === 'shop' ? null : 'shop';
      return;
    }
    if (key === 'l') {
      state.modal = state.modal === 'log' ? null : 'log';
      return;
    }
    if (key === 'q') {
      state.modal = state.modal === 'spot' ? null : 'spot';
      return;
    }
    if (key === 't' && !state.modal) {
      advanceTimePhase(state);
      return;
    }

    if (key === '1') {
      selectOrBuyBait(state, 'worm');
      return;
    }
    if (key === '2') {
      selectOrBuyBait(state, 'spinner');
      return;
    }
    if (key === '3') {
      selectOrBuyBait(state, 'glow_jig');
      return;
    }

    if (key === 'arrowleft' || key === 'a') {
      state.aimTargetX = Math.max(260, state.aimTargetX - 28);
      setAimFromCanvas(state, state.aimTargetX, 340);
      return;
    }
    if (key === 'arrowright' || key === 'd') {
      state.aimTargetX = Math.min(925, state.aimTargetX + 28);
      setAimFromCanvas(state, state.aimTargetX, 340);
      return;
    }

    if (key === ' ' || key === 'enter') {
      e.preventDefault();
      if (e.repeat) return;
      inputState.holdingAction = true;
      if (state.castPhase === 'idle' || state.castPhase === 'result') {
        beginCastCharge(state);
      } else {
        handleActionPress(state);
      }
    }
  }

  function onKeyUp(e) {
    const key = e.key.toLowerCase();
    if (key === ' ' || key === 'enter') {
      inputState.holdingAction = false;
      if (state.castPhase === 'charging') {
        releaseCast(state);
      }
    }
  }

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    inputState,
    destroy: () => {
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    },
  };
}
