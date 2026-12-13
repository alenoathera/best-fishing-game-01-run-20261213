/**
 * Original WebAudio procedural sound effects with safe mute support.
 */

export function createSoundEngine() {
  let ctx = null;
  let muted = false;
  let lastReelTick = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          ctx = new AudioCtx();
        } catch {
          ctx = null;
        }
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.08) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playNoiseBurst(duration, filterFreq, gainPeak = 0.07) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    const frames = Math.max(1, Math.floor(audio.sampleRate * duration));
    const buffer = audio.createBuffer(1, frames, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    const src = audio.createBufferSource();
    src.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(1.6, now);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start(now);
  }

  return {
    isMuted: () => muted,
    setMuted: (val) => {
      muted = Boolean(val);
    },
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
    unlock: () => ensureContext(),
    cast: () => {
      playNoiseBurst(0.18, 900, 0.05);
      playTone(320, 170, 0.14, 'triangle', 0.04);
    },
    splash: (heavy = false) => {
      playNoiseBurst(heavy ? 0.34 : 0.22, heavy ? 520 : 780, heavy ? 0.09 : 0.06);
      playTone(heavy ? 180 : 260, 75, heavy ? 0.22 : 0.14, 'sine', 0.05);
    },
    bite: () => {
      playTone(540, 760, 0.09, 'sine', 0.08);
      setTimeout(() => playTone(720, 920, 0.11, 'sine', 0.07), 70);
    },
    hook: () => {
      playTone(260, 520, 0.11, 'triangle', 0.08);
    },
    reelTick: (simTime, tensionRatio) => {
      if (simTime - lastReelTick < 0.085) return;
      lastReelTick = simTime;
      const base = 360 + tensionRatio * 280;
      playTone(base, base * 0.82, 0.035, 'triangle', 0.028);
    },
    snap: () => {
      playNoiseBurst(0.15, 1600, 0.08);
      playTone(460, 110, 0.18, 'sawtooth', 0.06);
    },
    land: () => {
      playTone(440, 554, 0.12, 'triangle', 0.07);
      setTimeout(() => playTone(554, 659, 0.14, 'triangle', 0.07), 85);
      setTimeout(() => playTone(659, 880, 0.22, 'triangle', 0.08), 175);
    },
    buy: () => {
      playTone(620, 880, 0.09, 'sine', 0.06);
      setTimeout(() => playTone(880, 1180, 0.13, 'sine', 0.06), 75);
    },
  };
}
