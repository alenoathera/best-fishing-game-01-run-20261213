/**
 * Disciplined color palette and time-of-day atmospheric gradients.
 */

export const CANVAS_W = 1280;
export const CANVAS_H = 720;
export const WATERLINE_Y = 278;

export const UI_FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export const COLORS = {
  panelBg: 'rgba(13, 23, 36, 0.86)',
  panelBgSolid: '#111d2d',
  panelBorder: 'rgba(167, 204, 224, 0.28)',
  panelHighlight: 'rgba(244, 198, 114, 0.92)',
  textPrimary: '#f6f1e7',
  textSecondary: '#b8cad8',
  textMuted: '#7f98ab',
  gold: '#f4c672',
  emerald: '#63d297',
  coral: '#f26d5b',
  amber: '#f5a647',
  cyan: '#7ad4e6',
  dockWood: '#63432c',
  dockWoodDark: '#3f2819',
  dockTrim: '#8b6242',
  lineSlack: '#ece6d8',
  lineMid: '#f6b954',
  lineDanger: '#f45844',
  bobberTop: '#f05a46',
  bobberBottom: '#f7f2e8',
};

export const TIME_THEMES = {
  dawn: {
    label: 'Dawn',
    skyTop: '#242d4c',
    skyMid: '#7d5b77',
    skyHorizon: '#f1a678',
    hillFar: '#3d3958',
    hillNear: '#272c42',
    waterSurface: '#34687d',
    waterMid: '#1f495f',
    waterDeep: '#102736',
    sunColor: '#ffd59a',
    sunX: 0.72,
    sunY: 0.31,
    causticAlpha: 0.09,
    starAlpha: 0.15,
    lanternGlow: 0.75,
  },
  day: {
    label: 'Day',
    skyTop: '#275987',
    skyMid: '#5896bd',
    skyHorizon: '#bee0ec',
    hillFar: '#466f87',
    hillNear: '#284a5e',
    waterSurface: '#2f7f98',
    waterMid: '#1b5873',
    waterDeep: '#0d3145',
    sunColor: '#fff5d1',
    sunX: 0.56,
    sunY: 0.14,
    causticAlpha: 0.14,
    starAlpha: 0,
    lanternGlow: 0.05,
  },
  dusk: {
    label: 'Dusk',
    skyTop: '#1d223f',
    skyMid: '#7c3f5f',
    skyHorizon: '#e97952',
    hillFar: '#3a2944',
    hillNear: '#221c33',
    waterSurface: '#2e556b',
    waterMid: '#1b3a50',
    waterDeep: '#0d1f2e',
    sunColor: '#ff9666',
    sunX: 0.78,
    sunY: 0.34,
    causticAlpha: 0.08,
    starAlpha: 0.32,
    lanternGlow: 0.9,
  },
  night: {
    label: 'Night',
    skyTop: '#070e19',
    skyMid: '#102033',
    skyHorizon: '#1d3a4f',
    hillFar: '#0f1e2e',
    hillNear: '#09131f',
    waterSurface: '#15384d',
    waterMid: '#0d2536',
    waterDeep: '#05121d',
    sunColor: '#e4eef7',
    sunX: 0.74,
    sunY: 0.17,
    causticAlpha: 0.05,
    starAlpha: 0.92,
    lanternGlow: 1.0,
  },
};

export function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function lerpColor(hexA, hexB, t) {
  const k = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

export function blendThemes(themeA, themeB, t) {
  return {
    skyTop: lerpColor(themeA.skyTop, themeB.skyTop, t),
    skyMid: lerpColor(themeA.skyMid, themeB.skyMid, t),
    skyHorizon: lerpColor(themeA.skyHorizon, themeB.skyHorizon, t),
    hillFar: lerpColor(themeA.hillFar, themeB.hillFar, t),
    hillNear: lerpColor(themeA.hillNear, themeB.hillNear, t),
    waterSurface: lerpColor(themeA.waterSurface, themeB.waterSurface, t),
    waterMid: lerpColor(themeA.waterMid, themeB.waterMid, t),
    waterDeep: lerpColor(themeA.waterDeep, themeB.waterDeep, t),
    sunColor: lerpColor(themeA.sunColor, themeB.sunColor, t),
    sunX: themeA.sunX + (themeB.sunX - themeA.sunX) * t,
    sunY: themeA.sunY + (themeB.sunY - themeA.sunY) * t,
    causticAlpha: themeA.causticAlpha + (themeB.causticAlpha - themeA.causticAlpha) * t,
    starAlpha: themeA.starAlpha + (themeB.starAlpha - themeA.starAlpha) * t,
    lanternGlow: themeA.lanternGlow + (themeB.lanternGlow - themeA.lanternGlow) * t,
  };
}
