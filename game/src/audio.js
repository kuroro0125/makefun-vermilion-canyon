/* VERMILION CANYON GP — procedural WebAudio: engine hum, gate chimes,
   golden arpeggio, landing thud, crash burst, UI clicks.
   Everything is guarded: no AudioContext (or a blocked one) is a no-op. */
(function () {
  'use strict';
  var VC = window.VC = window.VC || {};

  var ctx = null;
  var master = null;
  var engineNodes = null;   // {osc, osc2, gain, filter}
  var noiseBuffer = null;

  /* Mute (N key, wired in main.js) persists across visits. */
  var MUTE_KEY = 'vermilion-canyon-gp-muted';
  var muted = false;
  try {
    muted = typeof localStorage !== 'undefined' &&
            localStorage.getItem(MUTE_KEY) === '1';
  } catch (e) { muted = false; }
  function applyMute() {
    if (!master || !ctx) return;
    try {
      master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.03);
    } catch (e) { master.gain.value = muted ? 0 : 0.55; }
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended' && ctx.resume) {
        try { ctx.resume(); } catch (e) { /* ignore */ }
      }
      return true;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(ctx.destination);
      // Shared white-noise buffer for crash / wind / prop wash.
      var len = Math.floor(ctx.sampleRate * 1.2);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuffer.getChannelData(0);
      var seed = 22222;
      for (var i = 0; i < len; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        data[i] = (seed / 0x40000000) - 1;
      }
      return true;
    } catch (e) {
      ctx = null;
      return false;
    }
  }

  function tone(freq, t0, dur, type, vol, slideTo) {
    if (!ctx) return;
    try {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    } catch (e) { /* ignore */ }
  }

  function noiseBurst(t0, dur, vol, filterFreq, type) {
    if (!ctx || !noiseBuffer) return;
    try {
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      var f = ctx.createBiquadFilter();
      f.type = type || 'lowpass';
      f.frequency.setValueAtTime(filterFreq, t0);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreq * 0.25), t0 + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f);
      f.connect(g);
      g.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.05);
    } catch (e) { /* ignore */ }
  }

  function startEngine() {
    if (!ctx || engineNodes) return;
    try {
      var osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      var osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 27.5;
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.Q.value = 2.2;
      var gain = ctx.createGain();
      gain.gain.value = 0.0;
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start();
      osc2.start();
      engineNodes = { osc: osc, osc2: osc2, gain: gain, filter: filter };
    } catch (e) {
      engineNodes = null;
    }
  }

  VC.audio = {
    /* Call from a user gesture. Safe to call repeatedly. */
    init: function () {
      if (ensure()) startEngine();
    },

    isMuted: function () { return muted; },

    /* Toggle + persist. Works before the context exists too: the
       stored flag is honoured when ensure() builds the master gain. */
    toggleMute: function () {
      muted = !muted;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        }
      } catch (e) { /* private mode: session-only mute */ }
      if (ensure()) applyMute();
      return muted;
    },

    /* Continuous prop-engine voice. speed in sim units (~stall..cruise+),
       on=false fades it out (menus, after landing/crash). */
    engine: function (speed, on) {
      if (!ctx) return;
      if (!engineNodes) startEngine();
      if (!engineNodes) return;
      try {
        var t = ctx.currentTime;
        var s = Math.max(0, Math.min(160, speed || 0));
        var rpm = 42 + s * 1.15;                    // putter -> scream
        engineNodes.osc.frequency.setTargetAtTime(rpm, t, 0.08);
        engineNodes.osc2.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
        engineNodes.filter.frequency.setTargetAtTime(320 + s * 9, t, 0.1);
        engineNodes.gain.gain.setTargetAtTime(on ? 0.055 + Math.min(0.05, s * 0.0006) : 0.0, t, 0.12);
      } catch (e) { /* ignore */ }
    },

    gate: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      tone(880, t, 0.16, 'sine', 0.20);
      tone(1318.5, t + 0.07, 0.22, 'sine', 0.18);
    },

    golden: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      var notes = [1046.5, 1318.5, 1568, 2093];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], t + i * 0.075, 0.34, 'triangle', 0.22);
      }
      tone(2637, t + 0.32, 0.5, 'sine', 0.12);
    },

    miss: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      tone(392, t, 0.22, 'triangle', 0.14, 311);
    },

    stall: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      tone(1568, t, 0.09, 'square', 0.045);
      tone(1568, t + 0.13, 0.09, 'square', 0.045);
    },

    thermal: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      tone(523.25, t, 0.5, 'sine', 0.10, 1046.5);
      noiseBurst(t, 0.6, 0.035, 1800, 'bandpass');
    },

    land: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      noiseBurst(t, 0.28, 0.20, 300, 'lowpass');          // tyre thud
      tone(98, t, 0.3, 'sine', 0.22, 55);
      tone(659.25, t + 0.16, 0.3, 'triangle', 0.16);      // little fanfare
      tone(987.77, t + 0.30, 0.45, 'triangle', 0.16);
    },

    crash: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      noiseBurst(t, 0.9, 0.5, 2600, 'lowpass');
      noiseBurst(t + 0.05, 0.6, 0.3, 700, 'lowpass');
      tone(160, t, 0.8, 'sawtooth', 0.18, 38);
      if (engineNodes) {
        try { engineNodes.gain.gain.setTargetAtTime(0, t, 0.03); } catch (e) { /* ignore */ }
      }
    },

    click: function () {
      if (!ensure()) return;
      var t = ctx.currentTime;
      tone(1174.7, t, 0.06, 'triangle', 0.10);
    }
  };
})();
