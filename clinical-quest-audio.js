(() => {
  'use strict';

  /**
   * Peaceful 16-bit / 32-bit Cozy Hospital RPG Ambient Audio Engine
   * Pure Web Audio API — warm electric-piano & music-box clinic theme + subtle RPG SFX.
   */
  const NOTE_FREQ = {
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00
  };

  // 8-bar cozy clinic progression in C / F warm major-7th harmony (16 steps per bar = 128 eighth-note half-beats; we schedule quarter-beats at ~72 BPM)
  const BARS = [
    { bass: 'F3', chord: ['A3', 'C4', 'E4'], melody: ['A4', null, 'C5', 'E5', 'D5', null, 'C5', null] },
    { bass: 'G3', chord: ['B3', 'D4', 'E4'], melody: ['B4', null, 'D5', null, 'C5', 'B4', 'A4', null] },
    { bass: 'E3', chord: ['G3', 'B3', 'D4'], melody: ['G4', null, 'B4', 'D5', 'C5', null, 'B4', null] },
    { bass: 'A3', chord: ['C4', 'E4', 'G4'], melody: ['A4', null, 'E5', null, 'D5', null, 'C5', null] },
    { bass: 'D3', chord: ['F3', 'A3', 'C4'], melody: ['F4', null, 'A4', 'C5', 'E5', null, 'D5', null] },
    { bass: 'G3', chord: ['B3', 'D4', 'F4'], melody: ['D5', null, 'B4', 'G4', 'A4', null, 'B4', null] },
    { bass: 'C3', chord: ['E3', 'G3', 'B3'], melody: ['C5', null, 'E5', 'G5', 'E5', null, 'D5', null] },
    { bass: 'C3', chord: ['F3', 'G3', 'C4'], melody: ['C5', null, 'G4', null, 'A4', null, 'G4', null] }
  ];

  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let sfxGain = null;
  let warmFilter = null;

  let isRunning = false;
  let muted = false;
  let sfxEnabled = true;
  let volume = 0.45;
  let stepIndex = 0;
  let timerId = null;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();

      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : volume;
      masterGain.connect(ctx.destination);

      warmFilter = ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = 1650;
      warmFilter.Q.value = 0.6;
      warmFilter.connect(masterGain);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = 0.65;
      bgmGain.connect(warmFilter);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.7;
      sfxGain.connect(masterGain);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone({ freq, type = 'sine', start, dur, gainPeak = 0.12, attack = 0.03, target = bgmGain }) {
    if (!ctx || !freq || !target) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gainPeak, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(g);
    g.connect(target);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  function tick() {
    if (!isRunning || !ctx || ctx.state !== 'running') return;
    const barIdx = Math.floor(stepIndex / 8) % BARS.length;
    const beatInBar = stepIndex % 8;
    const bar = BARS[barIdx];
    const now = ctx.currentTime + 0.04;
    const stepDur = 0.42; // ~71 BPM peaceful ambient feel

    // Downbeat: warm bass + soft ambient pad chord
    if (beatInBar === 0) {
      playTone({
        freq: NOTE_FREQ[bar.bass],
        type: 'sine',
        start: now,
        dur: stepDur * 7.2,
        gainPeak: 0.11,
        attack: 0.18
      });
      bar.chord.forEach((n, idx) => {
        playTone({
          freq: NOTE_FREQ[n],
          type: 'triangle',
          start: now + idx * 0.03,
          dur: stepDur * 6.8,
          gainPeak: 0.045,
          attack: 0.25
        });
      });
    }

    // Gentle arpeggio shimmer on beats 2, 4, 6
    if (beatInBar === 2 || beatInBar === 4 || beatInBar === 6) {
      const chordNote = bar.chord[(beatInBar / 2) % bar.chord.length];
      playTone({
        freq: NOTE_FREQ[chordNote] * 2,
        type: 'sine',
        start: now,
        dur: stepDur * 2.1,
        gainPeak: 0.035,
        attack: 0.04
      });
    }

    // Delicate cozy music-box melody
    const melNote = bar.melody[beatInBar];
    if (melNote && NOTE_FREQ[melNote]) {
      playTone({
        freq: NOTE_FREQ[melNote],
        type: 'triangle',
        start: now,
        dur: stepDur * 2.4,
        gainPeak: 0.085,
        attack: 0.02
      });
      // Soft bell overtone
      playTone({
        freq: NOTE_FREQ[melNote] * 2,
        type: 'sine',
        start: now,
        dur: stepDur * 1.1,
        gainPeak: 0.022,
        attack: 0.015
      });
    }

    stepIndex = (stepIndex + 1) % (BARS.length * 8);
  }

  function startBgm() {
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    if (isRunning) return;
    isRunning = true;
    tick();
    timerId = setInterval(tick, 420);
  }

  function stopBgm() {
    isRunning = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function setMuted(val) {
    muted = Boolean(val);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.08);
    }
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (masterGain && ctx && !muted) {
      masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.06);
    }
  }

  function setSfx(val) {
    sfxEnabled = Boolean(val);
  }

  function playSfx(kind) {
    if (muted || !sfxEnabled) return;
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    const now = audioCtx.currentTime + 0.01;

    if (kind === 'blip') {
      playTone({ freq: 587.33, type: 'triangle', start: now, dur: 0.06, gainPeak: 0.09, attack: 0.005, target: sfxGain });
    } else if (kind === 'door') {
      playTone({ freq: 440, type: 'triangle', start: now, dur: 0.14, gainPeak: 0.11, attack: 0.01, target: sfxGain });
      playTone({ freq: 587.33, type: 'triangle', start: now + 0.09, dur: 0.18, gainPeak: 0.11, attack: 0.01, target: sfxGain });
    } else if (kind === 'correct') {
      [523.25, 659.25, 783.99].forEach((f, i) => {
        playTone({ freq: f, type: 'triangle', start: now + i * 0.08, dur: 0.24, gainPeak: 0.14, attack: 0.01, target: sfxGain });
      });
    } else if (kind === 'partial') {
      [440, 523.25].forEach((f, i) => {
        playTone({ freq: f, type: 'sine', start: now + i * 0.1, dur: 0.22, gainPeak: 0.12, attack: 0.01, target: sfxGain });
      });
    } else if (kind === 'incorrect') {
      [329.63, 277.18].forEach((f, i) => {
        playTone({ freq: f, type: 'triangle', start: now + i * 0.11, dur: 0.24, gainPeak: 0.11, attack: 0.01, target: sfxGain });
      });
    } else if (kind === 'complete') {
      // Cozy hospital recovery fanfare (original melody)
      const seq = [523.25, 659.25, 783.99, 1046.5];
      seq.forEach((f, i) => {
        playTone({ freq: f, type: 'triangle', start: now + i * 0.11, dur: i === 3 ? 0.55 : 0.22, gainPeak: 0.15, attack: 0.01, target: sfxGain });
      });
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isRunning && ctx && ctx.state === 'running') {
      ctx.suspend().catch(() => {});
    } else if (!document.hidden && isRunning && ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  });

  window.OBGYNQuestAudio = {
    unlock: ensureContext,
    startBgm,
    stopBgm,
    setMuted,
    setVolume,
    setSfx,
    playSfx,
    isRunning: () => isRunning,
    isMuted: () => muted
  };
})();
