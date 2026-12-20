/* VERMILION CANYON GP — input: keyboard (arrows/WASD, up = climb),
   Shift boost, R/F throttle (R is never restart — that is Backspace),
   N mute, mouse-drag steering, touch steering.
   Exposes VC.input.state {pitch, turn, boost, throttleDelta} which the
   main loop samples every fixed step, and reports discrete keys and
   taps through callbacks.onKey(code) / callbacks.onTap(x, y). */
(function () {
  'use strict';
  var VC = window.VC = window.VC || {};

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  var state = { pitch: 0, turn: 0, boost: false, throttleDelta: 0 };
  var keys = {};                 // code -> true while held
  var pointer = null;            // {id, startX, startY, x, y, moved, t0, touch}
  var callbacks = {};

  function recompute() {
    var pitch = 0;
    var turn = 0;
    if (keys.ArrowUp || keys.KeyW) pitch += 1;       // up = climb
    if (keys.ArrowDown || keys.KeyS) pitch -= 1;
    if (keys.ArrowLeft || keys.KeyA) turn -= 1;
    if (keys.ArrowRight || keys.KeyD) turn += 1;

    if (pointer && pointer.moved) {
      // Drag steering: offset from grab point, ~140 logical px = full throw.
      var dx = (pointer.x - pointer.startX) / 140;
      var dy = (pointer.startY - pointer.y) / 140;   // drag up = climb
      turn = clamp(dx, -1, 1);
      pitch = clamp(dy, -1, 1);
    }

    state.pitch = clamp(pitch, -1, 1);
    state.turn = clamp(turn, -1, 1);
    state.boost = !!(keys.ShiftLeft || keys.ShiftRight);
    state.throttleDelta = (keys.KeyR || keys.PageUp ? 0.6 : 0) -
                          (keys.KeyF || keys.PageDown ? 0.6 : 0);
  }

  function logicalPos(canvas, clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    var sx = r.width > 0 ? 1280 / r.width : 1;
    var sy = r.height > 0 ? 720 / r.height : 1;
    return { x: (clientX - r.left) * sx, y: (clientY - r.top) * sy };
  }

  VC.input = {
    state: state,

    attach: function (canvas, cbs) {
      callbacks = cbs || {};
      if (!canvas || canvas.__vcInputAttached) return;
      canvas.__vcInputAttached = true;

      window.addEventListener('keydown', function (ev) {
        var code = ev.code || '';
        if (code === 'ArrowUp' || code === 'ArrowDown' ||
            code === 'ArrowLeft' || code === 'ArrowRight' ||
            code === 'Space' || code === 'PageUp' || code === 'PageDown' ||
            code === 'Backspace') {
          ev.preventDefault();
        }
        var repeat = !!keys[code];
        keys[code] = true;
        recompute();
        if (callbacks.onKey) callbacks.onKey(code, repeat);
      });

      window.addEventListener('keyup', function (ev) {
        keys[ev.code || ''] = false;
        recompute();
      });

      window.addEventListener('blur', function () {
        keys = {};
        pointer = null;
        recompute();
      });

      function down(clientX, clientY, id, touch) {
        var p = logicalPos(canvas, clientX, clientY);
        pointer = {
          id: id, startX: p.x, startY: p.y, x: p.x, y: p.y,
          moved: false, t0: Date.now(), touch: !!touch
        };
        if (callbacks.onGesture) callbacks.onGesture();
      }
      function move(clientX, clientY) {
        if (!pointer) return;
        var p = logicalPos(canvas, clientX, clientY);
        pointer.x = p.x;
        pointer.y = p.y;
        if (Math.abs(p.x - pointer.startX) > 14 ||
            Math.abs(p.y - pointer.startY) > 14) {
          pointer.moved = true;
        }
        recompute();
      }
      function up(clientX, clientY) {
        if (!pointer) return;
        var wasDrag = pointer.moved;
        var p = logicalPos(canvas, clientX, clientY);
        var quick = Date.now() - pointer.t0 < 450;
        pointer = null;
        recompute();
        if (!wasDrag && quick && callbacks.onTap) callbacks.onTap(p.x, p.y);
      }

      canvas.addEventListener('mousedown', function (ev) {
        down(ev.clientX, ev.clientY, 'mouse', false);
      });
      window.addEventListener('mousemove', function (ev) {
        if (pointer && pointer.id === 'mouse') move(ev.clientX, ev.clientY);
      });
      window.addEventListener('mouseup', function (ev) {
        if (pointer && pointer.id === 'mouse') up(ev.clientX, ev.clientY);
      });

      canvas.addEventListener('touchstart', function (ev) {
        ev.preventDefault();
        var t = ev.changedTouches[0];
        if (t) down(t.clientX, t.clientY, t.identifier, true);
      }, { passive: false });
      canvas.addEventListener('touchmove', function (ev) {
        ev.preventDefault();
        for (var i = 0; i < ev.changedTouches.length; i++) {
          var t = ev.changedTouches[i];
          if (pointer && t.identifier === pointer.id) move(t.clientX, t.clientY);
        }
      }, { passive: false });
      function touchEnd(ev) {
        ev.preventDefault();
        for (var i = 0; i < ev.changedTouches.length; i++) {
          var t = ev.changedTouches[i];
          if (pointer && t.identifier === pointer.id) up(t.clientX, t.clientY);
        }
      }
      canvas.addEventListener('touchend', touchEnd, { passive: false });
      canvas.addEventListener('touchcancel', touchEnd, { passive: false });

      recompute();
    },

    /* Fresh input object for one sim step (sim may retain/mutate it). */
    sample: function () {
      return {
        pitch: state.pitch,
        turn: state.turn,
        boost: state.boost,
        throttleDelta: state.throttleDelta
      };
    }
  };
})();
