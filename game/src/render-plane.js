// VERMILION CANYON GP — render-plane.js
// The hero plane: chase-view stylised prop aircraft, banked with the roll,
// prop blur, nav lights, landing gear on approach, and a ground shadow
// that sells altitude over the canyon floor.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  var U = VC.util, R = VC.r, T = VC.terrain;

  function aircraftOf(state) {
    var a = (state && state.aircraft) || {};
    // Vary proportions deterministically per aircraft id/name so unlocks
    // look different even before their paint is noticed.
    var key = String(a.id || a.name || 'sparrow');
    var h = 0;
    for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    var rng = U.mulberry32(h || 7);
    return {
      color: U.hexRgb(a.color || '#d94f30'),
      span: 10.6 + rng() * 2.4,        // wingspan, metres
      length: 7.6 + rng() * 1.6,       // nose to tail
      sweep: 0.5 + rng() * 0.9,        // wing sweep-back at the tips
      twinTail: rng() < 0.3
    };
  }

  R.drawPlaneShadow = function (ctx, cam, state, palette) {
    var p = cam.plane;
    var seed = R.seedOf(state);
    var groundH = T.heightAt(p.x, p.z, seed);
    var agl = p.y - groundH;
    if (agl < 1 || agl > 320) return;
    var sunAz = palette.sunAz || 0;
    // Shadow falls away from the sun, longer when the sun is low.
    var stretch = U.clamp(1 / Math.tan((palette.sunEl || 0.4) + 0.12), 0.4, 2.6);
    var sx = p.x - Math.sin(sunAz) * agl * 0.32 * stretch;
    var sz = p.z + Math.cos(sunAz) * agl * 0.32 * stretch;
    var sh = R.proj(cam, sx, T.heightAt(sx, sz, seed) + 0.6, sz);
    if (!sh) return;
    var ac = aircraftOf(state);
    var alpha = U.clamp(0.42 - agl / 700, 0.06, 0.42);
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(-p.roll * 0.25);
    ctx.fillStyle = 'rgba(46,20,16,' + alpha.toFixed(3) + ')';
    // Soft blob: three nested ellipses, wing + fuselage silhouette.
    for (var i = 2; i >= 0; i--) {
      var grow = 1 + i * 0.35;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, ac.span * 0.5 * sh.scale * grow,
        ac.length * 0.3 * sh.scale * grow, 0, 0, U.TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  R.drawPlane = function (ctx, cam, state, palette) {
    var p = cam.plane, t = cam.t;
    var centre = R.proj(cam, p.x, p.y, p.z);
    if (!centre) return;
    var ac = aircraftOf(state);
    var ppm = centre.scale; // pixels per metre at the plane
    var col = ac.color;
    var colDark = U.shade(col, 0.68), colLite = U.shade(col, 1.28);
    var cream = [250, 238, 214];
    var crashed = state && state.mode === 'crash';

    // Screen position: pitch nudges the nose up/down the frame; stall
    // buffet and crash attitude add jitter / extra bank.
    var jitterX = state && state.stall ? Math.sin(t * 47) * 2.2 : 0;
    var jitterY = state && state.stall ? Math.cos(t * 39) * 1.8 : 0;
    ctx.save();
    ctx.translate(centre.x + jitterX,
      centre.y - Math.sin(p.pitch) * ppm * 1.1 + jitterY);
    ctx.rotate(p.roll + (crashed ? 0.55 : 0));
    ctx.scale(ppm, ppm * (1 - Math.abs(Math.sin(p.pitch)) * 0.16));
    ctx.lineJoin = 'round';

    var halfSpan = ac.span / 2, halfLen = ac.length / 2;
    // Local coords in metres: +x right wing, +y toward the tail (down
    // screen), nose at y=-halfLen.

    // Wingtip vortices in hard banks / stall.
    if (Math.abs(p.roll) > 0.45 || (state && state.stall)) {
      ctx.strokeStyle = 'rgba(255,246,230,0.4)';
      ctx.lineWidth = 0.14;
      [-1, 1].forEach(function (side) {
        ctx.beginPath();
        ctx.moveTo(side * halfSpan, 0.55);
        ctx.quadraticCurveTo(side * (halfSpan + 0.7), 2.6,
          side * (halfSpan + 0.2), 5.2);
        ctx.stroke();
      });
    }

    // Prop blur disc behind the nose cowl.
    var propR = 1.62;
    ctx.beginPath();
    ctx.ellipse(0, -halfLen + 0.25, propR, propR * 0.78, 0, 0, U.TAU);
    ctx.fillStyle = crashed ? 'rgba(60,50,50,0.18)' : 'rgba(240,235,225,0.13)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(250,244,230,0.4)';
    ctx.lineWidth = 0.09;
    ctx.stroke();
    if (!crashed) {
      // Two blurred blade arcs spinning with time.
      ctx.strokeStyle = 'rgba(52,38,44,0.5)';
      ctx.lineWidth = 0.3;
      for (var b = 0; b < 2; b++) {
        var ba = t * 34 + b * Math.PI;
        ctx.beginPath();
        ctx.ellipse(0, -halfLen + 0.25, propR * 0.92, propR * 0.72, 0,
          ba, ba + 1.15);
        ctx.stroke();
      }
    }

    // Tailplane.
    [-1, 1].forEach(function (side) {
      R.poly(ctx, [
        { x: side * 0.3, y: halfLen - 1.15 },
        { x: side * 2.15, y: halfLen - 0.72 },
        { x: side * 2.2, y: halfLen - 0.18 },
        { x: side * 0.3, y: halfLen - 0.32 }
      ], U.rgbStr(side < 0 ? colDark : col));
      // Cream tip band.
      R.poly(ctx, [
        { x: side * 1.72, y: halfLen - 0.82 },
        { x: side * 2.15, y: halfLen - 0.72 },
        { x: side * 2.2, y: halfLen - 0.18 },
        { x: side * 1.78, y: halfLen - 0.24 }
      ], U.rgbStr(cream));
    });

    // Main wings with dihedral, sweep, tip bands and roundels.
    [-1, 1].forEach(function (side) {
      var tipY = -0.55 + ac.sweep; // leading edge at tip (swept back)
      var wing = [
        { x: side * 0.55, y: -1.35 },
        { x: side * halfSpan, y: tipY },
        { x: side * halfSpan, y: tipY + 1.05 },
        { x: side * 0.55, y: 0.75 }
      ];
      var wg = ctx.createLinearGradient(side * 0.5, 0, side * halfSpan, 0);
      wg.addColorStop(0, U.rgbStr(colLite));
      wg.addColorStop(1, U.rgbStr(side < 0 ? colDark : col));
      R.poly(ctx, wing, wg);
      // Aileron hinge line.
      ctx.strokeStyle = 'rgba(40,20,26,0.35)';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(side * halfSpan * 0.55, 0.42);
      ctx.lineTo(side * (halfSpan - 0.25), tipY + 0.82);
      ctx.stroke();
      // Cream tip band.
      R.poly(ctx, [
        { x: side * (halfSpan - 0.85), y: tipY - 0.12 },
        { x: side * halfSpan, y: tipY },
        { x: side * halfSpan, y: tipY + 1.05 },
        { x: side * (halfSpan - 0.85), y: tipY + 0.95 }
      ], U.rgbStr(cream));
      // Roundel: plum ring, amber core.
      var rx2 = side * halfSpan * 0.68, ry2 = -0.05 + ac.sweep * 0.4;
      ctx.beginPath(); ctx.arc(rx2, ry2, 0.62, 0, U.TAU);
      ctx.fillStyle = '#3a2440'; ctx.fill();
      ctx.beginPath(); ctx.arc(rx2, ry2, 0.4, 0, U.TAU);
      ctx.fillStyle = '#f5e9d2'; ctx.fill();
      ctx.beginPath(); ctx.arc(rx2, ry2, 0.22, 0, U.TAU);
      ctx.fillStyle = '#ffb03a'; ctx.fill();
    });

    // Landing gear on approach / low and slow.
    var gearDown = state && (state.mode === 'land' ||
      (p.y - T.heightAt(p.x, p.z, R.seedOf(state)) < 55 && p.speed < 46));
    if (gearDown && !crashed) {
      ctx.strokeStyle = '#3a3238';
      ctx.lineWidth = 0.16;
      [-1, 1].forEach(function (side) {
        ctx.beginPath();
        ctx.moveTo(side * 1.5, 0.35);
        ctx.lineTo(side * 1.75, 1.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(side * 1.78, 1.72, 0.3, 0.42, 0, 0, U.TAU);
        ctx.fillStyle = '#241e26'; ctx.fill();
        ctx.beginPath();
        ctx.ellipse(side * 1.78, 1.72, 0.13, 0.18, 0, 0, U.TAU);
        ctx.fillStyle = '#cfc4b2'; ctx.fill();
      });
    }

    // Fuselage: tapered teardrop, lit down the spine.
    var fg = ctx.createLinearGradient(-0.95, 0, 0.95, 0);
    fg.addColorStop(0, U.rgbStr(colDark));
    fg.addColorStop(0.42, U.rgbStr(colLite));
    fg.addColorStop(0.62, U.rgbStr(col));
    fg.addColorStop(1, U.rgbStr(colDark));
    ctx.beginPath();
    ctx.moveTo(0, -halfLen);
    ctx.bezierCurveTo(0.92, -halfLen + 0.7, 1.0, -1.2, 0.82, 0.6);
    ctx.bezierCurveTo(0.62, 2.2, 0.34, halfLen - 0.5, 0, halfLen);
    ctx.bezierCurveTo(-0.34, halfLen - 0.5, -0.62, 2.2, -0.82, 0.6);
    ctx.bezierCurveTo(-1.0, -1.2, -0.92, -halfLen + 0.7, 0, -halfLen);
    ctx.closePath();
    ctx.fillStyle = fg;
    ctx.fill();
    // Cream spine stripe.
    ctx.beginPath();
    ctx.moveTo(0, -halfLen + 0.5);
    ctx.bezierCurveTo(0.3, -1.6, 0.26, 1.4, 0, halfLen - 0.7);
    ctx.bezierCurveTo(-0.26, 1.4, -0.3, -1.6, 0, -halfLen + 0.5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,238,214,0.85)';
    ctx.fill();

    // Vertical fin (edge-on kite over the rear fuselage) or twin fins.
    if (ac.twinTail) {
      [-1, 1].forEach(function (side) {
        R.poly(ctx, [
          { x: side * 2.05, y: halfLen - 0.75 },
          { x: side * 2.2, y: halfLen - 1.7 },
          { x: side * 2.32, y: halfLen - 0.2 }
        ], U.rgbStr(colDark));
      });
    } else {
      R.poly(ctx, [
        { x: 0, y: halfLen - 2.5 },
        { x: 0.34, y: halfLen - 0.55 },
        { x: 0, y: halfLen + 0.05 },
        { x: -0.34, y: halfLen - 0.55 }
      ], U.rgbStr(U.shade(col, 0.8)));
      ctx.beginPath();
      ctx.arc(0, halfLen - 1.15, 0.3, 0, U.TAU);
      ctx.fillStyle = '#ffb03a'; ctx.fill();
    }

    // Canopy with pilot silhouette and glass highlight.
    ctx.beginPath();
    ctx.ellipse(0, -1.55, 0.58, 1.25, 0, 0, U.TAU);
    ctx.fillStyle = '#22384a'; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -1.15, 0.34, 0.5, 0, 0, U.TAU);
    ctx.fillStyle = 'rgba(24,20,30,0.9)'; ctx.fill(); // pilot helmet
    ctx.beginPath();
    ctx.ellipse(-0.2, -1.95, 0.2, 0.62, -0.25, 0, U.TAU);
    ctx.fillStyle = 'rgba(190,230,245,0.65)'; ctx.fill();
    ctx.strokeStyle = 'rgba(250,238,214,0.8)';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.ellipse(0, -1.55, 0.58, 1.25, 0, 0, U.TAU);
    ctx.stroke();

    // Nose cowl + spinner + exhaust stubs.
    ctx.beginPath();
    ctx.ellipse(0, -halfLen + 0.32, 0.62, 0.55, 0, 0, U.TAU);
    ctx.fillStyle = U.rgbStr(colDark); ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -halfLen + 0.18, 0.3, 0.34, 0, 0, U.TAU);
    ctx.fillStyle = '#f5e9d2'; ctx.fill();
    ctx.fillStyle = '#4a3a34';
    ctx.fillRect(-0.98, -halfLen + 0.95, 0.3, 0.5);
    ctx.fillRect(0.68, -halfLen + 0.95, 0.3, 0.5);

    // Nav lights: red left, green right, white tail strobe.
    var blink = (t % 1.4) < 0.12;
    function light(x, y, color, r) {
      ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, U.TAU);
      ctx.fillStyle = color.replace('1)', '0.22)'); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, U.TAU);
      ctx.fillStyle = color; ctx.fill();
    }
    light(-halfSpan, tipLightY(ac), 'rgba(255,60,50,1)', 0.17);
    light(halfSpan, tipLightY(ac), 'rgba(60,255,140,1)', 0.17);
    if (blink) light(0, halfLen, 'rgba(255,255,255,1)', 0.2);

    ctx.restore();
  };
  function tipLightY(ac) { return -0.55 + ac.sweep + 0.5; }
})();
