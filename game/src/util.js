// VERMILION CANYON GP — util.js
// Small deterministic math / colour helpers shared by every system.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, v) {
    var t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  // Wrap an angle to [-PI, PI].
  function wrapAngle(a) {
    a = (a + Math.PI) % (Math.PI * 2);
    if (a < 0) a += Math.PI * 2;
    return a - Math.PI;
  }
  function angleDiff(a, b) { return wrapAngle(a - b); }
  function dist2(ax, az, bx, bz) {
    var dx = ax - bx, dz = az - bz;
    return dx * dx + dz * dz;
  }
  // Seconds -> "m:ss.t" (race-clock style). Negative input clamps to zero.
  function fmtTime(s) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60);
    var sec = s - m * 60;
    var whole = Math.floor(sec);
    var tenth = Math.floor((sec - whole) * 10);
    return m + ':' + (whole < 10 ? '0' : '') + whole + '.' + tenth;
  }
  // Deterministic PRNG: same seed, same stream, on every machine.
  function mulberry32(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Stable 2D integer hash -> [0,1). Used for terrain noise and scatter.
  function hash2(ix, iz, seed) {
    var h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^
            Math.imul((seed | 0) || 1, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  // "#rrggbb" (or "#rgb") -> [r,g,b] 0..255. Bad input falls back to magenta
  // so a typo'd palette is obvious rather than silently black.
  function hexRgb(hex) {
    if (Array.isArray(hex)) return hex;
    if (typeof hex !== 'string') return [255, 0, 255];
    var s = hex.replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    var n = parseInt(s, 16);
    if (isNaN(n)) return [255, 0, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbStr(c, a) {
    if (a === undefined || a >= 1) {
      return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
    }
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' +
      clamp(a, 0, 1).toFixed(3) + ')';
  }
  function mixRgb(a, b, t) {
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }
  function shade(c, f) { // f<1 darker, f>1 lighter
    return [clamp(c[0] * f, 0, 255), clamp(c[1] * f, 0, 255), clamp(c[2] * f, 0, 255)];
  }

  VC.util = {
    clamp: clamp, lerp: lerp, smoothstep: smoothstep,
    wrapAngle: wrapAngle, angleDiff: angleDiff, dist2: dist2,
    fmtTime: fmtTime, mulberry32: mulberry32, hash2: hash2,
    hexRgb: hexRgb, rgbStr: rgbStr, mixRgb: mixRgb, shade: shade,
    TAU: Math.PI * 2
  };
})();
