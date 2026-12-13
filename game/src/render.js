/**
 * Canvas 2D renderer for Larkwater Cast (1280x720 logical resolution).
 */

import {
  blendThemes,
  CANVAS_H,
  CANVAS_W,
  COLORS,
  TIME_THEMES,
  UI_FONT,
  WATERLINE_Y,
} from './palette.js';
import {
  advanceTimePhase,
  buyUpgrade,
  endCurrentDay,
  getAnglerAnchor,
  getNextUpgradeTier,
  getTimeInfo,
  getUpgradeTier,
  restartRun,
  selectOrBuyBait,
  selectSpot,
  startNextDay,
  startPlaying,
  togglePause,
  WATER_LEFT_X,
  WATER_RIGHT_X,
} from './rules.js';
import { BAITS, BAITS_BY_ID, SPECIES, SPECIES_BY_ID, SPOTS, SPOTS_BY_ID, UPGRADE_DEFS } from './world.js';

const STARS = Array.from({ length: 42 }, (_, i) => ({
  x: ((i * 197 + 43) % 1240) + 20,
  y: ((i * 89 + 19) % 165) + 12,
  r: (i % 3) * 0.55 + 0.85,
  twinkleOffset: i * 0.7,
}));

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawPanel(ctx, x, y, w, h, radius = 12, fill = COLORS.panelBg, border = COLORS.panelBorder) {
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = border;
  ctx.stroke();
}

function addButton(ctx, uiRegions, rect, label, opts = {}) {
  const {
    fill = 'rgba(22, 39, 59, 0.92)',
    border = COLORS.panelBorder,
    textColor = COLORS.textPrimary,
    fontSize = 15,
    fontWeight = '700',
    radius = 9,
    onClick,
  } = opts;
  ctx.save();
  drawPanel(ctx, rect.x, rect.y, rect.w, rect.h, radius, fill, border);
  ctx.fillStyle = textColor;
  ctx.font = `${fontWeight} ${fontSize}px ${UI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
  ctx.restore();
  if (onClick) {
    uiRegions.push({ ...rect, onClick });
  }
}

function getBlendedTheme(timeValue) {
  const info = getTimeInfo(timeValue);
  const a = TIME_THEMES[info.phase];
  const b = TIME_THEMES[info.nextPhase];
  return { theme: blendThemes(a, b, info.blend), info };
}

function drawSkyAndShore(ctx, state, theme) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, WATERLINE_Y);
  skyGrad.addColorStop(0, theme.skyTop);
  skyGrad.addColorStop(0.55, theme.skyMid);
  skyGrad.addColorStop(1, theme.skyHorizon);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, CANVAS_W, WATERLINE_Y);

  // Stars at dusk/night/dawn
  if (theme.starAlpha > 0.03) {
    for (const st of STARS) {
      const tw = 0.65 + 0.35 * Math.sin(state.simTime * 2.2 + st.twinkleOffset);
      ctx.fillStyle = `rgba(244, 248, 255, ${(theme.starAlpha * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sun / Moon
  const sunPx = theme.sunX * CANVAS_W;
  const sunPy = theme.sunY * CANVAS_H;
  const halo = ctx.createRadialGradient(sunPx, sunPy, 6, sunPx, sunPy, 92);
  halo.addColorStop(0, theme.sunColor);
  halo.addColorStop(0.35, 'rgba(255, 224, 175, 0.32)');
  halo.addColorStop(1, 'rgba(255, 224, 175, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunPx, sunPy, 92, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = theme.sunColor;
  ctx.beginPath();
  ctx.arc(sunPx, sunPy, 23, 0, Math.PI * 2);
  ctx.fill();

  // Far ridge
  ctx.fillStyle = theme.hillFar;
  ctx.beginPath();
  ctx.moveTo(0, WATERLINE_Y);
  const farPts = [
    [0, 212],
    [140, 186],
    [290, 206],
    [470, 172],
    [660, 198],
    [830, 166],
    [1010, 196],
    [1170, 178],
    [1280, 194],
  ];
  for (const [px, py] of farPts) ctx.lineTo(px, py);
  ctx.lineTo(CANVAS_W, WATERLINE_Y);
  ctx.closePath();
  ctx.fill();

  // Near pine treeline
  ctx.fillStyle = theme.hillNear;
  ctx.beginPath();
  ctx.moveTo(0, WATERLINE_Y);
  for (let x = 0; x <= CANVAS_W; x += 32) {
    const base = 242 + Math.sin(x * 0.008) * 14;
    const spire = (x % 64 === 0 ? 22 : 12) + ((x * 13) % 9);
    ctx.lineTo(x + 12, base - spire);
    ctx.lineTo(x + 26, base);
  }
  ctx.lineTo(CANVAS_W, WATERLINE_Y);
  ctx.closePath();
  ctx.fill();
}

function drawWaterAndCover(ctx, state, theme) {
  const spot = SPOTS_BY_ID[state.spotId] || SPOTS[0];
  const waterGrad = ctx.createLinearGradient(0, WATERLINE_Y, 0, CANVAS_H);
  waterGrad.addColorStop(0, theme.waterSurface);
  waterGrad.addColorStop(0.42, theme.waterMid);
  waterGrad.addColorStop(1, theme.waterDeep);
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, WATERLINE_Y, CANVAS_W, CANVAS_H - WATERLINE_Y);

  // Sun/moon shimmer column on water
  const sunPx = theme.sunX * CANVAS_W;
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const y = WATERLINE_Y + 8 + i * 11;
    const w = 78 - i * 3.5 + Math.sin(state.simTime * 2.4 + i) * 14;
    const offset = Math.sin(state.simTime * 1.9 + i * 0.9) * 10;
    ctx.fillStyle = `rgba(255, 240, 205, ${(0.24 - i * 0.014).toFixed(3)})`;
    ctx.fillRect(sunPx - w / 2 + offset, y, Math.max(8, w), 3);
  }
  ctx.restore();

  // Underwater light shafts (caustics)
  ctx.save();
  ctx.fillStyle = `rgba(210, 244, 255, ${theme.causticAlpha.toFixed(3)})`;
  for (let i = 0; i < 5; i++) {
    const topX = 250 + i * 165 + Math.sin(state.simTime * 0.6 + i) * 18;
    ctx.beginPath();
    ctx.moveTo(topX, WATERLINE_Y);
    ctx.lineTo(topX + 46, WATERLINE_Y);
    ctx.lineTo(topX + 125, spot.bedY);
    ctx.lineTo(topX + 35, spot.bedY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Lakebed contour
  ctx.fillStyle = '#091823';
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_H);
  ctx.lineTo(0, spot.bedY - 12);
  for (let x = 0; x <= CANVAS_W; x += 64) {
    const undulate = Math.sin(x * 0.011 + (spot.id === 'sunken_shelf' ? 2 : 0)) * 10;
    ctx.lineTo(x, spot.bedY + undulate);
  }
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.closePath();
  ctx.fill();

  // Spot-specific underwater cover
  ctx.save();
  if (spot.coverType === 'reeds') {
    // Swaying reed stalks & lily stems
    ctx.strokeStyle = 'rgba(42, 92, 74, 0.72)';
    ctx.lineWidth = 3;
    const reedXs = [210, 224, 236, 360, 374, 620, 634, 835, 848];
    for (let i = 0; i < reedXs.length; i++) {
      const rx = reedXs[i];
      const sway = Math.sin(state.simTime * 1.4 + i) * 9;
      ctx.beginPath();
      ctx.moveTo(rx, spot.bedY + 4);
      ctx.quadraticCurveTo(rx + sway * 0.5, spot.bedY - 70, rx + sway, spot.bedY - 138 - (i % 3) * 18);
      ctx.stroke();
    }
    // Floating lily pads
    for (const lx of [358, 628, 842]) {
      ctx.fillStyle = '#2d684c';
      ctx.beginPath();
      ctx.ellipse(lx, WATERLINE_Y + 3, 22, 5, 0, 0.25, Math.PI * 1.9);
      ctx.fill();
    }
  } else if (spot.coverType === 'timber') {
    // Sunken driftwood log & weeds
    ctx.fillStyle = '#252f36';
    ctx.beginPath();
    ctx.moveTo(310, spot.bedY + 6);
    ctx.lineTo(525, spot.bedY - 38);
    ctx.lineTo(542, spot.bedY - 22);
    ctx.lineTo(340, spot.bedY + 12);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(690, spot.bedY + 8);
    ctx.lineTo(845, spot.bedY - 48);
    ctx.lineTo(858, spot.bedY - 36);
    ctx.lineTo(720, spot.bedY + 14);
    ctx.closePath();
    ctx.fill();
  } else {
    // Deep shelf rocks & sunken hull ribs
    ctx.fillStyle = '#152532';
    for (const [rx, rw, rh] of [
      [270, 95, 42],
      [480, 120, 56],
      [740, 140, 64],
    ]) {
      ctx.beginPath();
      ctx.moveTo(rx, spot.bedY + 14);
      ctx.lineTo(rx + rw * 0.28, spot.bedY - rh);
      ctx.lineTo(rx + rw * 0.72, spot.bedY - rh * 0.78);
      ctx.lineTo(rx + rw, spot.bedY + 14);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // Animated surface shimmer line
  ctx.strokeStyle = 'rgba(218, 243, 250, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= CANVAS_W; x += 24) {
    const wy = WATERLINE_Y + Math.sin(x * 0.03 + state.simTime * 2.4) * 1.6;
    if (x === 0) ctx.moveTo(x, wy);
    else ctx.lineTo(x, wy);
  }
  ctx.stroke();
}

export function drawFishShape(ctx, sp, x, y, scale, facing, swimPhase, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);
  ctx.globalAlpha = alpha;

  const wag = Math.sin(swimPhase) * 4.5;
  const len = sp.shape === 'pike' || sp.shape === 'sturgeon' ? 38 : sp.shape === 'darter' ? 22 : 29;
  const h = sp.shape === 'broad' || sp.shape === 'carp' ? 13 : sp.shape === 'pike' || sp.shape === 'darter' ? 7.5 : 10.5;

  // Tail fin
  ctx.fillStyle = sp.finColor;
  ctx.beginPath();
  ctx.moveTo(-len * 0.72, 0);
  if (sp.shape === 'sturgeon') {
    ctx.lineTo(-len * 1.18, -11 + wag * 0.7);
    ctx.lineTo(-len * 0.96, wag * 0.4);
    ctx.lineTo(-len * 1.12, 7 + wag * 0.7);
  } else {
    ctx.lineTo(-len * 1.08, -h * 0.85 + wag);
    ctx.lineTo(-len * 0.9, wag * 0.4);
    ctx.lineTo(-len * 1.08, h * 0.85 + wag);
  }
  ctx.closePath();
  ctx.fill();

  // Dorsal fin
  ctx.fillStyle = sp.finColor;
  ctx.beginPath();
  if (sp.shape === 'pike') {
    ctx.moveTo(-len * 0.45, -h * 0.7);
    ctx.lineTo(-len * 0.62, -h * 1.45);
    ctx.lineTo(-len * 0.25, -h * 0.8);
  } else if (sp.shape === 'sturgeon') {
    ctx.moveTo(-len * 0.25, -h * 0.75);
    ctx.lineTo(-len * 0.45, -h * 1.55);
    ctx.lineTo(-len * 0.56, -h * 0.72);
  } else {
    ctx.moveTo(-len * 0.16, -h * 0.82);
    ctx.lineTo(len * 0.05, -h * 1.52);
    ctx.lineTo(len * 0.25, -h * 0.78);
  }
  ctx.closePath();
  ctx.fill();

  // Main body
  ctx.fillStyle = sp.baseColor;
  ctx.beginPath();
  ctx.moveTo(len * 0.82, 0);
  ctx.quadraticCurveTo(len * 0.3, -h * 1.08, -len * 0.75, -h * 0.25);
  ctx.lineTo(-len * 0.75, h * 0.25);
  ctx.quadraticCurveTo(len * 0.3, h * 1.08, len * 0.82, 0);
  ctx.closePath();
  ctx.fill();

  // Belly shading
  ctx.fillStyle = sp.bellyColor;
  ctx.beginPath();
  ctx.moveTo(len * 0.72, 1.5);
  ctx.quadraticCurveTo(len * 0.2, h * 0.92, -len * 0.65, h * 0.22);
  ctx.lineTo(-len * 0.65, 1.5);
  ctx.closePath();
  ctx.fill();

  // Species markings
  ctx.fillStyle = sp.accentColor;
  if (sp.shape === 'perch') {
    for (let i = -2; i <= 2; i++) {
      ctx.fillRect(i * 6 - 1.5, -h * 0.68, 2.5, h * 0.88);
    }
  } else if (sp.shape === 'trout' || sp.shape === 'broad') {
    ctx.globalAlpha = alpha * 0.72;
    ctx.fillRect(-len * 0.48, -1.2, len * 0.95, 2.6);
    ctx.globalAlpha = alpha;
  } else if (sp.shape === 'darter' || sp.shape === 'pike') {
    for (let i = -2; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(i * 7 + 2, -h * 0.22, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (sp.shape === 'sturgeon') {
    for (let i = -3; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 7, -h * 0.65);
      ctx.lineTo(i * 7 + 3, -h * 0.98);
      ctx.lineTo(i * 7 + 6, -h * 0.65);
      ctx.fill();
    }
  }

  // Gill arc & eye
  ctx.strokeStyle = 'rgba(10, 18, 28, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(len * 0.34, 0, h * 0.45, -0.8, 0.9);
  ctx.stroke();

  ctx.fillStyle = '#0f1620';
  ctx.beginPath();
  ctx.arc(len * 0.56, -h * 0.22, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8f8f8';
  ctx.beginPath();
  ctx.arc(len * 0.58, -h * 0.25, 0.75, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPlatformAndAngler(ctx, state, theme) {
  const spot = SPOTS_BY_ID[state.spotId] || SPOTS[0];
  const anchor = getAnglerAnchor(state.spotId);

  if (spot.platform === 'dock') {
    // Pilings into water
    ctx.fillStyle = COLORS.dockWoodDark;
    for (const px of [38, 108, 168]) {
      ctx.fillRect(px - 6, WATERLINE_Y - 26, 12, 145);
    }
    // Dock deck
    ctx.fillStyle = COLORS.dockWood;
    ctx.fillRect(0, WATERLINE_Y - 26, 186, 14);
    ctx.fillStyle = COLORS.dockTrim;
    ctx.fillRect(0, WATERLINE_Y - 26, 186, 4);

    // Mooring post + lantern
    ctx.fillStyle = COLORS.dockWoodDark;
    ctx.fillRect(156, WATERLINE_Y - 58, 9, 34);
    if (theme.lanternGlow > 0.08) {
      const glow = ctx.createRadialGradient(160, WATERLINE_Y - 58, 2, 160, WATERLINE_Y - 58, 52);
      glow.addColorStop(0, `rgba(255, 206, 118, ${(theme.lanternGlow * 0.85).toFixed(2)})`);
      glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(160, WATERLINE_Y - 58, 52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f8ca6b';
    ctx.fillRect(157, WATERLINE_Y - 64, 7, 8);
  } else {
    // Anchored flat-bottom skiff
    const bob = Math.sin(state.simTime * 1.9) * 2.2;
    ctx.save();
    ctx.translate(0, bob);
    // Anchor line
    ctx.strokeStyle = 'rgba(180, 195, 205, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(192, WATERLINE_Y + 4);
    ctx.lineTo(208, spot.bedY);
    ctx.stroke();

    // Hull
    ctx.fillStyle = COLORS.dockWood;
    ctx.beginPath();
    ctx.moveTo(56, WATERLINE_Y - 12);
    ctx.lineTo(206, WATERLINE_Y - 15);
    ctx.lineTo(188, WATERLINE_Y + 12);
    ctx.lineTo(74, WATERLINE_Y + 12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = COLORS.dockTrim;
    ctx.fillRect(58, WATERLINE_Y - 16, 146, 5);

    if (theme.lanternGlow > 0.08) {
      const glow = ctx.createRadialGradient(196, WATERLINE_Y - 24, 2, 196, WATERLINE_Y - 24, 46);
      glow.addColorStop(0, `rgba(255, 206, 118, ${(theme.lanternGlow * 0.8).toFixed(2)})`);
      glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(196, WATERLINE_Y - 24, 46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f8ca6b';
    ctx.fillRect(193, WATERLINE_Y - 28, 6, 7);
    ctx.restore();
  }

  // Angler silhouette + vest
  const lean = state.castPhase === 'fighting' ? -6 - state.rodBend * 8 : 0;
  const ax = anchor.x;
  const ay = anchor.y;

  // Legs
  ctx.fillStyle = '#1f2b38';
  ctx.fillRect(ax - 7, ay - 22, 6, 22);
  ctx.fillRect(ax + 1, ay - 22, 6, 22);

  // Torso / vest
  ctx.fillStyle = '#8b6a3e';
  ctx.beginPath();
  ctx.moveTo(ax - 10, ay - 20);
  ctx.lineTo(ax - 9 + lean * 0.5, ay - 46);
  ctx.lineTo(ax + 10 + lean * 0.5, ay - 46);
  ctx.lineTo(ax + 9, ay - 20);
  ctx.closePath();
  ctx.fill();

  // Head & rain hat
  ctx.fillStyle = '#dfc3a3';
  ctx.beginPath();
  ctx.arc(ax + lean * 0.7, ay - 54, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2d443a';
  ctx.beginPath();
  ctx.ellipse(ax + lean * 0.7, ay - 58, 13, 3.5, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ax + lean * 0.7, ay - 59, 7.5, Math.PI, 0);
  ctx.fill();

  // Fishing rod (flexed by rodBend)
  const handX = ax + 11 + lean * 0.4;
  const handY = ay - 34;
  const tipX = anchor.rodTipX + lean * 0.6;
  const tipY = anchor.rodTipY + state.rodBend * 26;
  const ctrlX = (handX + tipX) * 0.5 + 10;
  const ctrlY = (handY + tipY) * 0.5 - 18 + state.rodBend * 8;

  ctx.strokeStyle = '#c89b62';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
  ctx.stroke();

  return { tipX, tipY };
}

function drawLineAndBobber(ctx, state, rodTip) {
  const bait = BAITS_BY_ID[state.baitId] || BAITS[0];

  // Aim arc preview when idle / charging
  if ((state.castPhase === 'idle' || state.castPhase === 'charging') && state.mode === 'playing' && !state.modal) {
    const rod = getUpgradeTier('rod', state.upgrades.rod);
    const maxReach = Math.min(WATER_RIGHT_X - rodTip.tipX - 25, rod.maxCastDist * 0.88);
    const previewPower = state.castPhase === 'charging' ? state.chargePower : 0.45;
    const targetX = Math.min(WATER_RIGHT_X - 25, rodTip.tipX + 120 + previewPower * maxReach);

    ctx.save();
    ctx.setLineDash([5, 7]);
    ctx.strokeStyle =
      state.castPhase === 'charging' ? 'rgba(244, 198, 114, 0.78)' : 'rgba(230, 240, 248, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rodTip.tipX, rodTip.tipY);
    const midX = (rodTip.tipX + targetX) * 0.5;
    const peakY = Math.min(rodTip.tipY - 40, WATERLINE_Y - 75 - previewPower * 70);
    ctx.quadraticCurveTo(midX, peakY, targetX, WATERLINE_Y);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle =
      state.castPhase === 'charging' ? 'rgba(244, 198, 114, 0.9)' : 'rgba(230, 240, 248, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(targetX, WATERLINE_Y, 13, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const showLine = ['flying', 'waiting', 'biting', 'fighting'].includes(state.castPhase);
  if (!showLine) return;

  const bx = state.bobber.x;
  const by =
    state.castPhase === 'flying'
      ? state.bobber.y
      : state.castPhase === 'fighting'
        ? state.bobber.y
        : WATERLINE_Y + state.bobber.dipOffset;

  let lineColor = COLORS.lineSlack;
  let lineWidth = 1.7;
  if (state.castPhase === 'fighting' && state.fight) {
    const t = state.fight.tension / 100;
    lineColor = t > 0.78 ? COLORS.lineDanger : t > 0.52 ? COLORS.lineMid : COLORS.lineSlack;
    lineWidth = 2.0 + t * 1.1;
  }

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(rodTip.tipX, rodTip.tipY);
  if (state.castPhase === 'fighting' && state.fight) {
    const f = state.fight;
    const t = f.tension / 100;
    const sag = Math.max(0, (1 - t) * 16);
    const jitter = t > 0.72 ? Math.sin(state.simTime * 55) * 1.8 : 0;
    const mouthX = f.x + 22 * f.fish.scale * f.facing;
    const mouthY = f.y - 2;
    const ctrlX = (rodTip.tipX + mouthX) * 0.5;
    const ctrlY = (rodTip.tipY + mouthY) * 0.5 + sag + jitter;
    ctx.quadraticCurveTo(ctrlX, ctrlY, mouthX, mouthY);
    ctx.stroke();

    // Draw the bobber riding the line between rod tip and hooked fish
    const u = 0.62;
    const bobX = (1 - u) * (1 - u) * rodTip.tipX + 2 * (1 - u) * u * ctrlX + u * u * mouthX;
    const bobY = (1 - u) * (1 - u) * rodTip.tipY + 2 * (1 - u) * u * ctrlY + u * u * mouthY;
    ctx.save();
    ctx.translate(bobX, bobY);
    ctx.fillStyle = COLORS.bobberBottom;
    ctx.beginPath();
    ctx.arc(0, 1, 5.5, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = COLORS.bobberTop;
    ctx.beginPath();
    ctx.arc(0, 1, 5.5, Math.PI, 0);
    ctx.fill();
    ctx.restore();
  } else {
    const sag = state.castPhase === 'waiting' ? 24 : 8;
    ctx.quadraticCurveTo((rodTip.tipX + bx) * 0.5, Math.max(rodTip.tipY, by) + sag, bx, by);
    ctx.stroke();
  }

  // Submerged leader + bait when waiting/biting
  if (state.castPhase === 'waiting' || state.castPhase === 'biting') {
    ctx.strokeStyle = 'rgba(220, 238, 245, 0.52)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx, by + 5);
    ctx.lineTo(bx, state.bobber.depthY);
    ctx.stroke();

    // Lure visual
    if (bait.glow) {
      const g = ctx.createRadialGradient(bx, state.bobber.depthY, 1, bx, state.bobber.depthY, 22);
      g.addColorStop(0, 'rgba(130, 242, 228, 0.7)');
      g.addColorStop(1, 'rgba(130, 242, 228, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, state.bobber.depthY, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = bait.id === 'worm' ? '#d47c6a' : bait.id === 'spinner' ? '#e6a650' : '#96f2e2';
    ctx.beginPath();
    ctx.arc(bx, state.bobber.depthY, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bobber float
  if (state.castPhase !== 'fighting') {
    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = COLORS.bobberBottom;
    ctx.beginPath();
    ctx.arc(0, 1, 6.5, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = COLORS.bobberTop;
    ctx.beginPath();
    ctx.arc(0, 1, 6.5, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-1.2, -9, 2.4, 5);
    ctx.restore();
  }
}

function drawWorldEntities(ctx, state) {
  // Underwater ambient fish
  for (const fish of state.fishPool) {
    if (state.fight && state.fight.fish.uid === fish.uid) continue;
    const sp = SPECIES_BY_ID[fish.speciesId];
    if (!sp) continue;
    const depthRatio = Math.max(0, Math.min(1, (fish.y - WATERLINE_Y) / 380));
    const alpha = 0.88 - depthRatio * 0.25;
    drawFishShape(ctx, sp, fish.x, fish.y, fish.scale, fish.dir, fish.swimPhase, alpha);
  }

  // Hooked fighting fish
  if (state.castPhase === 'fighting' && state.fight) {
    const f = state.fight;
    drawFishShape(ctx, f.species, f.x, f.y, f.fish.scale * 1.12, f.facing, f.swimPhase, 0.98);
    // Subtle wake ring around hooked fish
    ctx.strokeStyle =
      f.phase === 'run' ? 'rgba(242, 109, 91, 0.65)' : 'rgba(122, 212, 230, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(f.x, f.y, 34, 16, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Landing leaping fish arc
  if (state.castPhase === 'landing' && state.landingFish) {
    const lf = state.landingFish;
    const p = Math.min(1, lf.timer / lf.duration);
    const x = lf.startX + (lf.targetX - lf.startX) * p;
    const baseLineY = lf.startY + (lf.targetY - lf.startY) * p;
    const arcY = baseLineY - Math.sin(p * Math.PI) * 145;
    drawFishShape(ctx, lf.species, x, arcY, lf.scale * 1.15, -1, p * 18, 1);
  }

  // Wake bubbles
  for (const b of state.wakeBubbles) {
    const alpha = 1 - b.life / b.maxLife;
    ctx.fillStyle = `rgba(216, 245, 255, ${(alpha * 0.65).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Surface ripples
  for (const r of state.ripples) {
    const t = r.life / r.maxLife;
    const rx = r.rx + (r.maxRx - r.rx) * t;
    const ry = rx * 0.28;
    ctx.strokeStyle = r.isBite
      ? `rgba(244, 198, 114, ${(1 - t).toFixed(2)})`
      : `rgba(225, 245, 252, ${((1 - t) * 0.72).toFixed(2)})`;
    ctx.lineWidth = r.isBite ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Splash particles
  for (const p of state.particles) {
    const alpha = 1 - p.life / p.maxLife;
    ctx.fillStyle = p.color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlayingHud(ctx, state, uiRegions) {
  const { info } = getBlendedTheme(state.timeValue);
  const spot = SPOTS_BY_ID[state.spotId] || SPOTS[0];
  const rod = getUpgradeTier('rod', state.upgrades.rod);
  const line = getUpgradeTier('line', state.upgrades.line);
  const reel = getUpgradeTier('reel', state.upgrades.reel);

  // Top-left status bar (large readable figures at contact-sheet scale)
  drawPanel(ctx, 16, 14, 520, 56, 12);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 24px ${UI_FONT}`;
  ctx.fillText(`$${state.balance}`, 32, 42);

  ctx.fillStyle = COLORS.emerald;
  ctx.font = `800 18px ${UI_FONT}`;
  ctx.fillText(`${state.totalCatches} Caught`, 132, 42);

  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `700 16px ${UI_FONT}`;
  const timeTitle = info.phase.charAt(0).toUpperCase() + info.phase.slice(1);
  ctx.fillText(`Day ${state.day} · ${timeTitle}`, 254, 42);

  ctx.fillStyle = COLORS.cyan;
  ctx.font = `700 15px ${UI_FONT}`;
  ctx.fillText(spot.name, 405, 42);

  // Top-center action buttons (stay cleanly in sky above water)
  addButton(
    ctx,
    uiRegions,
    { x: 548, y: 18, w: 80, h: 46 },
    'Spots',
    {
      fill: state.modal === 'spot' ? 'rgba(62, 98, 128, 0.95)' : undefined,
      onClick: () => {
        state.modal = state.modal === 'spot' ? null : 'spot';
      },
    }
  );
  addButton(
    ctx,
    uiRegions,
    { x: 636, y: 18, w: 82, h: 46 },
    'Shop',
    {
      fill: state.modal === 'shop' ? 'rgba(62, 98, 128, 0.95)' : undefined,
      border: COLORS.gold,
      textColor: COLORS.gold,
      onClick: () => {
        state.modal = state.modal === 'shop' ? null : 'shop';
      },
    }
  );
  addButton(
    ctx,
    uiRegions,
    { x: 726, y: 18, w: 78, h: 46 },
    'Guide',
    {
      fill: state.modal === 'log' ? 'rgba(62, 98, 128, 0.95)' : undefined,
      onClick: () => {
        state.modal = state.modal === 'log' ? null : 'log';
      },
    }
  );
  addButton(
    ctx,
    uiRegions,
    { x: 812, y: 18, w: 78, h: 46 },
    info.phase === 'night' ? 'End Day' : 'Next Time',
    {
      fontSize: 13,
      onClick: () => advanceTimePhase(state),
    }
  );
  addButton(
    ctx,
    uiRegions,
    { x: 898, y: 18, w: 74, h: 46 },
    state.sound?.isMuted() ? 'Muted' : 'Sound',
    {
      fontSize: 13,
      textColor: state.sound?.isMuted() ? COLORS.textMuted : COLORS.textPrimary,
      onClick: () => state.sound?.toggleMute(),
    }
  );

  // Right-side Day Catch Ledger panel (always visible, completely clear of the fight water!)
  const rx = 986;
  const ry = 14;
  const rw = 278;
  const rh = 692;
  drawPanel(ctx, rx, ry, rw, rh, 14);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 18px ${UI_FONT}`;
  ctx.fillText('DAY CATCH LOG', rx + 18, ry + 16);

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `600 13px ${UI_FONT}`;
  ctx.fillText(`${spot.subtitle}`, rx + 18, ry + 41);

  // Day totals box
  drawPanel(ctx, rx + 14, ry + 66, rw - 28, 72, 10, 'rgba(22, 39, 58, 0.85)');
  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `700 13px ${UI_FONT}`;
  ctx.fillText('DAY WORTH', rx + 28, ry + 78);
  ctx.fillText('LANDED', rx + 166, ry + 78);

  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 28px ${UI_FONT}`;
  ctx.fillText(`$${state.dayEarnings}`, rx + 28, ry + 98);

  ctx.fillStyle = COLORS.emerald;
  ctx.font = `800 28px ${UI_FONT}`;
  ctx.fillText(`${state.dayCatches.length}`, rx + 166, ry + 98);

  // Gear summary strip
  ctx.fillStyle = COLORS.textMuted;
  ctx.font = `600 12px ${UI_FONT}`;
  ctx.fillText(`Rod: ${rod.label}`, rx + 18, ry + 150);
  ctx.fillText(`Line: ${line.label} · Reel: ${reel.label}`, rx + 18, ry + 168);

  ctx.strokeStyle = 'rgba(167, 204, 224, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rx + 16, ry + 190);
  ctx.lineTo(rx + rw - 16, ry + 190);
  ctx.stroke();

  // Catch rows
  if (state.dayCatches.length === 0) {
    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = `600 15px ${UI_FONT}`;
    ctx.fillText('No fish landed yet today.', rx + 18, ry + 208);
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = `500 13px ${UI_FONT}`;
    ctx.fillText('Aim over water, hold Click or', rx + 18, ry + 236);
    ctx.fillText('Space to charge, release to cast.', rx + 18, ry + 256);
  } else {
    const visible = state.dayCatches.slice(0, 7);
    visible.forEach((c, idx) => {
      const cy = ry + 202 + idx * 62;
      drawPanel(ctx, rx + 14, cy, rw - 28, 54, 9, 'rgba(19, 34, 52, 0.78)');
      ctx.fillStyle = COLORS.textPrimary;
      ctx.font = `700 15px ${UI_FONT}`;
      ctx.fillText(c.name, rx + 24, cy + 9);

      ctx.fillStyle = COLORS.textSecondary;
      ctx.font = `600 13px ${UI_FONT}`;
      ctx.fillText(`${c.weight.toFixed(2)} kg${c.isPersonalBest ? ' · BEST!' : ''}`, rx + 24, cy + 30);

      ctx.textAlign = 'right';
      ctx.fillStyle = COLORS.gold;
      ctx.font = `800 17px ${UI_FONT}`;
      ctx.fillText(`+$${c.value}`, rx + rw - 24, cy + 18);
      ctx.textAlign = 'left';
    });
  }

  addButton(
    ctx,
    uiRegions,
    { x: rx + 14, y: ry + rh - 54, w: rw - 28, h: 40 },
    'Wrap Up Day Summary',
    {
      fontSize: 14,
      onClick: () => endCurrentDay(state),
    }
  );

  // Bottom-left Bait selector strip
  BAITS.forEach((b, idx) => {
    const bx = 16 + idx * 144;
    const by = 660;
    const bw = 136;
    const bh = 46;
    const active = state.baitId === b.id;
    const unlocked = Boolean(state.unlockedBaits[b.id]);
    const label = unlocked ? `${idx + 1}. ${b.shortName}` : `${b.shortName} ($${b.cost})`;
    addButton(ctx, uiRegions, { x: bx, y: by, w: bw, h: bh }, label, {
      fontSize: 14,
      fill: active ? 'rgba(42, 92, 118, 0.96)' : 'rgba(13, 23, 36, 0.86)',
      border: active ? COLORS.gold : COLORS.panelBorder,
      textColor: active ? COLORS.gold : unlocked ? COLORS.textPrimary : COLORS.textSecondary,
      onClick: () => selectOrBuyBait(state, b.id),
    });
  });

  // Pause pill bottom-center-right (before ledger)
  addButton(
    ctx,
    uiRegions,
    { x: 892, y: 660, w: 80, h: 46 },
    'Pause',
    {
      fontSize: 14,
      onClick: () => togglePause(state),
    }
  );

  // Active phase prompts / Tension meter (always in sky/edge, never hiding fish!)
  if (state.castPhase === 'charging') {
    drawPanel(ctx, 310, 80, 340, 52, 11);
    ctx.fillStyle = COLORS.textPrimary;
    ctx.font = `700 15px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CAST POWER — RELEASE TO THROW', 480, 92);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(334, 112, 292, 10);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(334, 112, 292 * state.chargePower, 10);
    ctx.textAlign = 'left';
  } else if (state.castPhase === 'biting') {
    const pulse = 0.78 + 0.22 * Math.sin(state.simTime * 22);
    drawPanel(ctx, 310, 80, 360, 54, 12, 'rgba(65, 24, 22, 0.94)', COLORS.gold);
    ctx.fillStyle = `rgba(244, 198, 114, ${pulse.toFixed(2)})`;
    ctx.font = `800 20px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BITE! CLICK OR SPACE TO HOOK!', 490, 107);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  } else if (state.castPhase === 'fighting' && state.fight) {
    const f = state.fight;
    const isRun = f.phase === 'run';
    drawPanel(
      ctx,
      200,
      78,
      580,
      68,
      12,
      'rgba(12, 22, 35, 0.92)',
      isRun ? COLORS.coral : COLORS.cyan
    );

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = isRun ? COLORS.coral : COLORS.cyan;
    ctx.font = `800 18px ${UI_FONT}`;
    ctx.fillText(
      isRun ? 'FISH RUNNING — EASE REEL!' : 'FISH TIRED — HOLD TO REEL!',
      220,
      88
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.textPrimary;
    ctx.font = `700 16px ${UI_FONT}`;
    ctx.fillText(`${f.species.name} · ${Math.round(f.distance / 14)} m out`, 762, 89);

    // Tension bar
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = `700 13px ${UI_FONT}`;
    ctx.fillText('LINE TENSION', 220, 118);

    const barX = 326;
    const barY = 117;
    const barW = 360;
    const barH = 14;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(barX, barY, barW, barH);
    const tRatio = Math.max(0, Math.min(1, f.tension / 100));
    ctx.fillStyle =
      tRatio > 0.78 ? COLORS.coral : tRatio > 0.52 ? COLORS.amber : COLORS.emerald;
    ctx.fillRect(barX, barY, barW * tRatio, barH);

    ctx.fillStyle = COLORS.textPrimary;
    ctx.font = `800 14px ${UI_FONT}`;
    ctx.fillText(`${Math.round(f.tension)}%`, barX + barW + 14, 116);
  } else if (state.castPhase === 'idle' && !state.modal) {
    drawPanel(ctx, 450, 662, 424, 42, 10, 'rgba(13, 23, 36, 0.78)');
    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = `600 14px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Hold Click or Space to cast · Wait for the bobber dip', 662, 683);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  // Toast notification
  if (state.toast && !state.modal && state.castPhase !== 'fighting' && state.castPhase !== 'biting') {
    const tAlpha = Math.min(1, state.toast.timer / 0.45);
    ctx.save();
    ctx.globalAlpha = tAlpha;
    const borderCol =
      state.toast.tone === 'danger'
        ? COLORS.coral
        : state.toast.tone === 'good'
          ? COLORS.emerald
          : state.toast.tone === 'warn'
            ? COLORS.amber
            : COLORS.panelBorder;
    drawPanel(ctx, 290, 82, 410, 42, 10, 'rgba(13, 23, 36, 0.92)', borderCol);
    ctx.fillStyle = COLORS.textPrimary;
    ctx.font = `700 15px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.toast.text, 495, 103);
    ctx.restore();
  }
}

function drawCatchCard(ctx, state, uiRegions) {
  const card = state.lastCatchCard;
  if (!card || state.castPhase !== 'result') return;
  const sp = SPECIES_BY_ID[card.speciesId];

  const cx = 290;
  const cy = 152;
  const cw = 420;
  const ch = 264;
  drawPanel(ctx, cx, cy, cw, ch, 16, 'rgba(12, 22, 35, 0.95)', COLORS.gold);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = card.isPersonalBest ? COLORS.gold : COLORS.emerald;
  ctx.font = `800 15px ${UI_FONT}`;
  ctx.fillText(
    card.isPersonalBest ? 'NEW PERSONAL BEST CATCH!' : 'FISH LANDED!',
    cx + cw / 2,
    cy + 18
  );

  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `800 28px ${UI_FONT}`;
  ctx.fillText(card.name, cx + cw / 2, cy + 42);

  if (sp) {
    drawFishShape(ctx, sp, cx + cw / 2, cy + 114, 2.0, 1, state.simTime * 3.5, 1);
  }

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `700 20px ${UI_FONT}`;
  ctx.fillText(`${card.weight.toFixed(2)} kg`, cx + cw * 0.34, cy + 160);

  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 24px ${UI_FONT}`;
  ctx.fillText(`+$${card.value}`, cx + cw * 0.68, cy + 158);

  addButton(
    ctx,
    uiRegions,
    { x: cx + 80, y: cy + 202, w: cw - 160, h: 42 },
    'Cast Again (Click / Space)',
    {
      fill: 'rgba(38, 86, 112, 0.96)',
      border: COLORS.gold,
      textColor: COLORS.gold,
      onClick: () => {
        state.lastCatchCard = null;
        state.castPhase = 'idle';
      },
    }
  );
  ctx.textAlign = 'left';
}

function drawShopModal(ctx, state, uiRegions) {
  const mx = 160;
  const my = 92;
  const mw = 790;
  const mh = 540;
  drawPanel(ctx, mx, my, mw, mh, 16, 'rgba(11, 20, 32, 0.96)', COLORS.gold);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 24px ${UI_FONT}`;
  ctx.fillText('TACKLE & BAIT SHOP', mx + 28, my + 24);

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `700 18px ${UI_FONT}`;
  ctx.fillText(`Balance: $${state.balance}`, mx + 460, my + 28);

  addButton(ctx, uiRegions, { x: mx + mw - 102, y: my + 20, w: 76, h: 36 }, 'Close', {
    onClick: () => {
      state.modal = null;
    },
  });

  // Upgrades column
  UPGRADE_DEFS.forEach((def, idx) => {
    const uy = my + 78 + idx * 104;
    const level = state.upgrades[def.key] || 1;
    const cur = getUpgradeTier(def.key, level);
    const next = getNextUpgradeTier(def.key, level);

    drawPanel(ctx, mx + 28, uy, 734, 90, 12, 'rgba(20, 36, 54, 0.9)');
    ctx.fillStyle = COLORS.textPrimary;
    ctx.font = `800 18px ${UI_FONT}`;
    ctx.fillText(`${def.name} · ${cur.label} (Lv ${level}/4)`, mx + 46, uy + 14);

    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = `500 14px ${UI_FONT}`;
    ctx.fillText(def.desc, mx + 46, uy + 42);

    // Tier pips
    for (let p = 1; p <= 4; p++) {
      ctx.fillStyle = p <= level ? COLORS.gold : 'rgba(255,255,255,0.14)';
      ctx.fillRect(mx + 46 + (p - 1) * 24, uy + 66, 18, 6);
    }

    if (next) {
      const canBuy = state.balance >= next.cost;
      addButton(
        ctx,
        uiRegions,
        { x: mx + 548, y: uy + 20, w: 196, h: 50 },
        `Upgrade $${next.cost}`,
        {
          fill: canBuy ? 'rgba(34, 92, 68, 0.95)' : 'rgba(34, 42, 52, 0.85)',
          border: canBuy ? COLORS.emerald : COLORS.panelBorder,
          textColor: canBuy ? COLORS.textPrimary : COLORS.textMuted,
          onClick: () => buyUpgrade(state, def.key),
        }
      );
    } else {
      addButton(ctx, uiRegions, { x: mx + 548, y: uy + 20, w: 196, h: 50 }, 'MAXED', {
        textColor: COLORS.gold,
      });
    }
  });

  // Lures row
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `800 17px ${UI_FONT}`;
  ctx.fillText('LURES & BAIT', mx + 28, my + 398);

  BAITS.forEach((b, idx) => {
    const bx = mx + 28 + idx * 248;
    const by = my + 426;
    const unlocked = Boolean(state.unlockedBaits[b.id]);
    const equipped = state.baitId === b.id;
    drawPanel(
      ctx,
      bx,
      by,
      236,
      92,
      10,
      'rgba(20, 36, 54, 0.9)',
      equipped ? COLORS.gold : COLORS.panelBorder
    );
    ctx.fillStyle = COLORS.textPrimary;
    ctx.font = `700 16px ${UI_FONT}`;
    ctx.fillText(b.name, bx + 14, by + 12);
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = `500 12px ${UI_FONT}`;
    ctx.fillText(b.tag, bx + 14, by + 35);

    const btnLabel = equipped ? 'Equipped' : unlocked ? 'Equip' : `Buy $${b.cost}`;
    const canBuy = unlocked || state.balance >= b.cost;
    addButton(ctx, uiRegions, { x: bx + 14, y: by + 54, w: 208, h: 30 }, btnLabel, {
      fontSize: 13,
      fill: equipped
        ? 'rgba(54, 92, 118, 0.9)'
        : canBuy
          ? 'rgba(34, 92, 68, 0.9)'
          : 'rgba(34, 42, 52, 0.85)',
      textColor: canBuy ? COLORS.textPrimary : COLORS.textMuted,
      onClick: () => selectOrBuyBait(state, b.id),
    });
  });
}

function drawSpotModal(ctx, state, uiRegions) {
  const mx = 190;
  const my = 128;
  const mw = 730;
  const mh = 438;
  drawPanel(ctx, mx, my, mw, mh, 16, 'rgba(11, 20, 32, 0.96)', COLORS.cyan);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.cyan;
  ctx.font = `800 22px ${UI_FONT}`;
  ctx.fillText('CHOOSE FISHING SPOT', mx + 28, my + 24);

  addButton(ctx, uiRegions, { x: mx + mw - 102, y: my + 20, w: 76, h: 36 }, 'Close', {
    onClick: () => {
      state.modal = null;
    },
  });

  SPOTS.forEach((spot, idx) => {
    const sy = my + 78 + idx * 112;
    const active = state.spotId === spot.id;
    drawPanel(
      ctx,
      mx + 28,
      sy,
      mw - 56,
      96,
      12,
      'rgba(20, 36, 54, 0.9)',
      active ? COLORS.gold : COLORS.panelBorder
    );

    ctx.fillStyle = active ? COLORS.gold : COLORS.textPrimary;
    ctx.font = `800 18px ${UI_FONT}`;
    ctx.fillText(spot.name, mx + 46, sy + 14);

    ctx.fillStyle = COLORS.cyan;
    ctx.font = `600 14px ${UI_FONT}`;
    ctx.fillText(spot.subtitle, mx + 46, sy + 40);

    const names = spot.speciesIds.map((id) => SPECIES_BY_ID[id]?.name).filter(Boolean).join(', ');
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = `500 13px ${UI_FONT}`;
    ctx.fillText(`Species: ${names}`, mx + 46, sy + 64);

    addButton(
      ctx,
      uiRegions,
      { x: mx + mw - 186, y: sy + 24, w: 140, h: 46 },
      active ? 'Current Spot' : 'Move Here',
      {
        fill: active ? 'rgba(54, 92, 118, 0.9)' : 'rgba(34, 92, 68, 0.9)',
        onClick: () => selectSpot(state, spot.id),
      }
    );
  });
}

function drawLogModal(ctx, state, uiRegions) {
  const mx = 140;
  const my = 86;
  const mw = 830;
  const mh = 548;
  drawPanel(ctx, mx, my, mw, mh, 16, 'rgba(11, 20, 32, 0.96)', COLORS.panelBorder);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 22px ${UI_FONT}`;
  ctx.fillText('SPECIES FIELD GUIDE & LIFETIME RECORDS', mx + 28, my + 22);

  addButton(ctx, uiRegions, { x: mx + mw - 102, y: my + 18, w: 76, h: 36 }, 'Close', {
    onClick: () => {
      state.modal = null;
    },
  });

  SPECIES.forEach((sp, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = mx + 28 + col * 392;
    const sy = my + 74 + row * 112;
    const rec = state.lifetimeLog[sp.id];

    drawPanel(ctx, sx, sy, 378, 100, 11, 'rgba(20, 36, 54, 0.9)');
    drawFishShape(ctx, sp, sx + 56, sy + 48, 1.05, 1, state.simTime * 2.5 + idx, 1);

    ctx.fillStyle = COLORS.textPrimary;
    ctx.font = `800 16px ${UI_FONT}`;
    ctx.fillText(sp.name, sx + 118, sy + 12);

    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = `600 13px ${UI_FONT}`;
    ctx.fillText(`Active: ${sp.activeTimes.join(' / ')}`, sx + 118, sy + 36);

    ctx.fillStyle = rec.count > 0 ? COLORS.emerald : COLORS.textMuted;
    ctx.font = `700 13px ${UI_FONT}`;
    const bestLabel = rec.count > 0 ? `Caught: ${rec.count} · Best: ${rec.bestKg.toFixed(2)} kg` : 'Not landed yet';
    ctx.fillText(bestLabel, sx + 118, sy + 62);
  });
}

function drawTitleOverlay(ctx, state, uiRegions) {
  drawPanel(ctx, 260, 120, 760, 446, 20, 'rgba(11, 20, 32, 0.88)', COLORS.gold);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 52px ${UI_FONT}`;
  ctx.fillText('LARKWATER CAST', 640, 158);

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `600 19px ${UI_FONT}`;
  ctx.fillText('Read the water · Time the bite · Respect the tension', 640, 224);

  // Decorative species preview row
  drawFishShape(ctx, SPECIES_BY_ID.moss_pike, 470, 286, 1.35, 1, state.simTime * 3, 1);
  drawFishShape(ctx, SPECIES_BY_ID.gilded_perch, 640, 286, 1.35, -1, state.simTime * 3.4, 1);
  drawFishShape(ctx, SPECIES_BY_ID.basalt_trout, 810, 286, 1.35, 1, state.simTime * 2.8, 1);

  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `600 16px ${UI_FONT}`;
  ctx.fillText('Hold Click or Space to cast · Hook on the bobber dip', 640, 344);
  ctx.fillText('Reel while the fish rests · Ease off when it runs!', 640, 372);
  ctx.fillStyle = COLORS.textMuted;
  ctx.font = `500 14px ${UI_FONT}`;
  ctx.fillText('3 Spots · 8 Species · Dawn-to-Night Cycle · Tackle Shop', 640, 408);

  addButton(ctx, uiRegions, { x: 500, y: 462, w: 280, h: 58 }, 'CAST OFF', {
    fontSize: 22,
    fontWeight: '800',
    fill: 'rgba(34, 96, 72, 0.96)',
    border: COLORS.gold,
    textColor: COLORS.gold,
    onClick: () => startPlaying(state),
  });
  ctx.textAlign = 'left';
}

function drawDaySummaryOverlay(ctx, state, uiRegions) {
  drawPanel(ctx, 290, 118, 700, 472, 18, 'rgba(11, 20, 32, 0.95)', COLORS.gold);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 34px ${UI_FONT}`;
  ctx.fillText(`DAY ${state.day} SUMMARY`, 640, 152);

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `600 17px ${UI_FONT}`;
  ctx.fillText(`Wallet Balance: $${state.balance} · Lifetime Catches: ${state.totalCatches}`, 640, 202);

  drawPanel(ctx, 346, 244, 280, 110, 12, 'rgba(20, 36, 54, 0.9)');
  drawPanel(ctx, 654, 244, 280, 110, 12, 'rgba(20, 36, 54, 0.9)');

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `700 14px ${UI_FONT}`;
  ctx.fillText('TODAY EARNED', 486, 262);
  ctx.fillText('FISH LANDED TODAY', 794, 262);

  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 38px ${UI_FONT}`;
  ctx.fillText(`$${state.dayEarnings}`, 486, 292);

  ctx.fillStyle = COLORS.emerald;
  ctx.font = `800 38px ${UI_FONT}`;
  ctx.fillText(`${state.dayCatches.length}`, 794, 292);

  let bestText = 'No fish landed today — try a different spot or bait!';
  if (state.dayCatches.length > 0) {
    const best = state.dayCatches.reduce((a, b) => (b.weight > a.weight ? b : a));
    bestText = `Best Catch: ${best.name} · ${best.weight.toFixed(2)} kg ($${best.value})`;
  }
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `700 18px ${UI_FONT}`;
  ctx.fillText(bestText, 640, 392);

  addButton(ctx, uiRegions, { x: 380, y: 472, w: 240, h: 54 }, `Start Day ${state.day + 1}`, {
    fontSize: 18,
    fill: 'rgba(34, 96, 72, 0.95)',
    border: COLORS.gold,
    textColor: COLORS.gold,
    onClick: () => startNextDay(state),
  });
  addButton(ctx, uiRegions, { x: 660, y: 472, w: 240, h: 54 }, 'New Run (Reset)', {
    fontSize: 18,
    onClick: () => restartRun(state),
  });
  ctx.textAlign = 'left';
}

function drawPausedOverlay(ctx, state, uiRegions) {
  drawPanel(ctx, 430, 220, 420, 240, 16, 'rgba(11, 20, 32, 0.94)', COLORS.cyan);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `800 30px ${UI_FONT}`;
  ctx.fillText('PAUSED', 640, 254);

  addButton(ctx, uiRegions, { x: 500, y: 318, w: 280, h: 48 }, 'Resume', {
    fontSize: 18,
    fill: 'rgba(34, 96, 72, 0.95)',
    border: COLORS.gold,
    onClick: () => togglePause(state),
  });
  addButton(ctx, uiRegions, { x: 500, y: 382, w: 280, h: 44 }, 'Restart Run', {
    fontSize: 16,
    onClick: () => restartRun(state),
  });
  ctx.textAlign = 'left';
}

export function renderGame(ctx, state, inputState) {
  const uiRegions = [];
  const { theme } = getBlendedTheme(state.timeValue);

  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  drawSkyAndShore(ctx, state, theme);
  drawWaterAndCover(ctx, state, theme);
  drawWorldEntities(ctx, state);
  const rodTip = drawPlatformAndAngler(ctx, state, theme);
  drawLineAndBobber(ctx, state, rodTip);

  if (state.mode === 'title') {
    drawTitleOverlay(ctx, state, uiRegions);
  } else if (state.mode === 'day_summary') {
    drawDaySummaryOverlay(ctx, state, uiRegions);
  } else {
    drawPlayingHud(ctx, state, uiRegions);
    drawCatchCard(ctx, state, uiRegions);
    if (state.modal === 'shop') drawShopModal(ctx, state, uiRegions);
    else if (state.modal === 'spot') drawSpotModal(ctx, state, uiRegions);
    else if (state.modal === 'log') drawLogModal(ctx, state, uiRegions);
    if (state.mode === 'paused') drawPausedOverlay(ctx, state, uiRegions);
  }

  inputState.uiRegions = uiRegions;
}
