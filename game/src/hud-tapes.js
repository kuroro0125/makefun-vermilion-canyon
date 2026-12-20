/* VERMILION CANYON GP — HUD instrument primitives: airspeed tape with
   stall band, altitude tape (AGL + MSL), wrap-safe compass tape,
   vertical-speed bar and artificial horizon. Used by hud.js.
   Colours: deep plum glass, amber primary, cream numerals. */
(function () {
  'use strict';
  var VC = window.VC = window.VC || {};
  VC.hud = VC.hud || {};

  var C = {
    glass: 'rgba(24,10,32,0.58)',
    glassEdge: 'rgba(255,179,71,0.55)',
    amber: '#ffb347',
    cream: '#f6e3c8',
    dim: 'rgba(246,227,200,0.62)',
    red: '#ff5347',
    green: '#8fe388',
    cyan: '#7fe3e0'
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function panel(ctx, x, y, w, h, r) {
    r = r == null ? 8 : r;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
    ctx.fillStyle = C.glass;
    ctx.fill();
    ctx.strokeStyle = C.glassEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function label(ctx, text, x, y, align, color, size, weight) {
    ctx.font = (weight || 600) + ' ' + (size || 12) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || C.dim;
    ctx.fillText(text, x, y);
  }

  function readout(ctx, text, x, y, align, color, size) {
    ctx.font = '700 ' + (size || 22) + 'px "Consolas", "SF Mono", monospace';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || C.cream;
    ctx.fillText(text, x, y);
  }

  /* Vertical scrolling tape. opts: {x,y,w,h,value,step,pxPerUnit,
     minLabel, bandBelow (red under this value), bandLabel, title,
     fmt(v)->string, marker (amber tick at value)} */
  function tape(ctx, o) {
    panel(ctx, o.x, o.y, o.w, o.h, 8);
    var cy = o.y + o.h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(o.x + 2, o.y + 2, o.w - 4, o.h - 4);
    ctx.clip();

    // Red band below the limit value (stall band on the speed tape).
    if (o.bandBelow != null) {
      var bandY = cy + (o.value - o.bandBelow) * o.pxPerUnit;
      if (bandY < o.y + o.h) {
        ctx.fillStyle = 'rgba(255,83,71,0.30)';
        ctx.fillRect(o.x + 2, Math.max(o.y + 2, bandY), o.w - 4, o.y + o.h - Math.max(o.y + 2, bandY));
        ctx.fillStyle = C.red;
        ctx.fillRect(o.x + 2, bandY - 1, o.w - 4, 2);
      }
    }

    var half = (o.h / 2) / o.pxPerUnit;
    var lo = Math.floor((o.value - half) / o.step) * o.step;
    var hi = o.value + half + o.step;
    ctx.font = '600 13px "Consolas", monospace';
    ctx.textBaseline = 'middle';
    for (var v = lo; v <= hi; v += o.step) {
      if (v < (o.minLabel != null ? o.minLabel : -Infinity)) continue;
      var ty = cy + (o.value - v) * o.pxPerUnit;
      var major = Math.abs(v % (o.step * 2)) < 0.001;
      ctx.strokeStyle = major ? 'rgba(246,227,200,0.85)' : 'rgba(246,227,200,0.4)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(o.x + o.w - (major ? 16 : 10), ty);
      ctx.lineTo(o.x + o.w - 3, ty);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = (o.bandBelow != null && v < o.bandBelow) ? C.red : C.cream;
        ctx.textAlign = 'left';
        ctx.fillText(o.fmt ? o.fmt(v) : String(Math.round(v)), o.x + 7, ty);
      }
    }

    if (o.marker != null) {
      var my = cy + (o.value - o.marker) * o.pxPerUnit;
      if (my > o.y + 4 && my < o.y + o.h - 4) {
        ctx.fillStyle = C.amber;
        ctx.beginPath();
        ctx.moveTo(o.x + o.w - 3, my);
        ctx.lineTo(o.x + o.w - 13, my - 5);
        ctx.lineTo(o.x + o.w - 13, my + 5);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // Centre caret + boxed current value.
    ctx.fillStyle = C.amber;
    ctx.beginPath();
    ctx.moveTo(o.x + o.w + 1, cy);
    ctx.lineTo(o.x + o.w + 11, cy - 7);
    ctx.lineTo(o.x + o.w + 11, cy + 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = C.amber;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(o.x + 3, cy - 15, o.w - 6, 30);
    readout(ctx, o.fmt ? o.fmt(o.value) : String(Math.round(o.value)),
            o.x + o.w / 2, cy + 1, 'center',
            (o.bandBelow != null && o.value < o.bandBelow) ? C.red : C.cream, 21);
    label(ctx, o.title, o.x + o.w / 2, o.y - 11, 'center', C.amber, 11, 700);
    if (o.sub) label(ctx, o.sub, o.x + o.w / 2, o.y + o.h + 12, 'center', C.dim, 11, 600);
  }

  /* Heading compass tape. headingRad: 0 = north, clockwise positive.
     Wrap-safe: every tick degree is normalised into [0,360). */
  function compass(ctx, cx, y, w, headingRad) {
    var h = 40;
    panel(ctx, cx - w / 2, y, w, h, 8);
    var deg = ((headingRad * 180 / Math.PI) % 360 + 360) % 360;
    var pxPerDeg = w / 120;                    // 120 degrees visible
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - w / 2 + 2, y + 2, w - 4, h - 4);
    ctx.clip();
    var names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    /* Exactly the visible +-60 degrees (120 across the panel), and each
       cardinal/numeric label drawn at most once, clear of the edges —
       no duplicated or half-clipped N at both ends of the tape. */
    var start = Math.ceil((deg - 60) / 5) * 5;
    var seenLabel = {};
    ctx.textBaseline = 'middle';
    for (var d = start; d <= deg + 60; d += 5) {
      var nd = ((d % 360) + 360) % 360;
      var x = cx + (d - deg) * pxPerDeg;
      var major = nd % 30 === 0;
      ctx.strokeStyle = major ? 'rgba(246,227,200,0.9)' : 'rgba(246,227,200,0.4)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, y + h - 4);
      ctx.lineTo(x, y + h - (major ? 15 : 9));
      ctx.stroke();
      var labelClear = x > cx - w / 2 + 16 && x < cx + w / 2 - 16 &&
                       !seenLabel[nd];
      if (nd % 45 === 0) {
        if (labelClear) {
          seenLabel[nd] = true;
          ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = nd === 0 ? C.red : C.cream;
          ctx.textAlign = 'center';
          ctx.fillText(names[nd], x, y + 13);
        }
      } else if (major && labelClear) {
        seenLabel[nd] = true;
        ctx.font = '600 11px "Consolas", monospace';
        ctx.fillStyle = C.dim;
        ctx.textAlign = 'center';
        ctx.fillText(String(nd / 10), x, y + 13);
      }
    }
    ctx.restore();
    // Lubber line + digital heading.
    ctx.fillStyle = C.amber;
    ctx.beginPath();
    ctx.moveTo(cx, y + h + 1);
    ctx.lineTo(cx - 7, y + h + 11);
    ctx.lineTo(cx + 7, y + h + 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 1, y + 3, 2, h - 6);
    readout(ctx, ('00' + Math.round(deg) % 360).slice(-3) + '°', cx, y + h + 24, 'center', C.cream, 16);
    return deg;
  }

  /* Artificial horizon: sky/ground disc rolled by bank, shifted by pitch,
     fixed aircraft symbol in the middle. pitch/roll in radians. */
  function horizon(ctx, cx, cy, r, pitch, roll) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-(roll || 0));
    var shift = clamp((pitch || 0) * r * 1.5, -r * 1.4, r * 1.4);
    ctx.fillStyle = '#3d6f9e';                       // sky
    ctx.fillRect(-r * 1.6, -r * 1.6 + shift, r * 3.2, r * 1.6);
    ctx.fillStyle = '#8a4a2b';                       // canyon floor
    ctx.fillRect(-r * 1.6, shift, r * 3.2, r * 1.6);
    ctx.fillStyle = '#f6e3c8';
    ctx.fillRect(-r * 1.6, shift - 1, r * 3.2, 2);
    // Pitch ladder rungs at +-10/20 degrees.
    ctx.strokeStyle = 'rgba(246,227,200,0.75)';
    ctx.lineWidth = 1.5;
    [-20, -10, 10, 20].forEach(function (pd) {
      var ly = shift + pd * Math.PI / 180 * r * 1.5;
      var lw = (Math.abs(pd) === 10 ? r * 0.34 : r * 0.22);
      ctx.beginPath();
      ctx.moveTo(-lw, ly);
      ctx.lineTo(lw, ly);
      ctx.stroke();
    });
    ctx.restore();

    // Bezel + bank ticks.
    ctx.strokeStyle = C.glassEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(246,227,200,0.7)';
    ctx.lineWidth = 1.5;
    [-60, -30, 0, 30, 60].forEach(function (bd) {
      var a = (bd - 90) * Math.PI / 180;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
    });
    // Bank pointer.
    var ba = (-90 - (roll || 0) * 180 / Math.PI) * Math.PI / 180;
    ctx.fillStyle = C.amber;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ba) * (r - 2), cy + Math.sin(ba) * (r - 2));
    ctx.lineTo(cx + Math.cos(ba + 0.09) * (r - 13), cy + Math.sin(ba + 0.09) * (r - 13));
    ctx.lineTo(cx + Math.cos(ba - 0.09) * (r - 13), cy + Math.sin(ba - 0.09) * (r - 13));
    ctx.closePath();
    ctx.fill();
    // Fixed aircraft symbol.
    ctx.strokeStyle = C.amber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy);
    ctx.lineTo(cx - r * 0.16, cy);
    ctx.lineTo(cx - r * 0.16, cy + 6);
    ctx.moveTo(cx + r * 0.55, cy);
    ctx.lineTo(cx + r * 0.16, cy);
    ctx.lineTo(cx + r * 0.16, cy + 6);
    ctx.stroke();
    ctx.fillStyle = C.amber;
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, 'ATT', cx, cy + r + 12, 'center', C.amber, 11, 700);
  }

  /* Vertical speed bar, m/s, clamped +-12. */
  function vsi(ctx, x, y, w, h, vs) {
    panel(ctx, x, y, w, h, 8);
    var cy = y + h / 2;
    var v = clamp(vs || 0, -12, 12);
    var px = (h / 2 - 14) / 12;
    ctx.strokeStyle = 'rgba(246,227,200,0.45)';
    ctx.lineWidth = 1;
    [-10, -5, 0, 5, 10].forEach(function (t) {
      var ty = cy - t * px;
      ctx.beginPath();
      ctx.moveTo(x + w - 12, ty);
      ctx.lineTo(x + w - 4, ty);
      ctx.stroke();
      label(ctx, (t > 0 ? '+' : '') + t, x + 16, ty, 'center', C.dim, 10, 600);
    });
    ctx.fillStyle = v >= 0 ? C.green : C.red;
    var barH = Math.abs(v) * px;
    ctx.fillRect(x + w / 2 - 4, v >= 0 ? cy - barH : cy, 8, Math.max(2, barH));
    readout(ctx, (v >= 0 ? '+' : '') + v.toFixed(1), x + w / 2, y + h + 13, 'center',
            v >= 0 ? C.green : C.red, 15);
    label(ctx, 'V/S m/s', x + w / 2, y - 11, 'center', C.amber, 11, 700);
  }

  VC.hud.tapes = {
    colors: C,
    clamp: clamp,
    panel: panel,
    label: label,
    readout: readout,
    tape: tape,
    compass: compass,
    horizon: horizon,
    vsi: vsi
  };
})();
