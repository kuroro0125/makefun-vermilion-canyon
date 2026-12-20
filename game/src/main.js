/* VERMILION CANYON GP — main: fixed-timestep loop, screen state machine,
   live autopilot attract title, progression recording (stars / best /
   log / achievements / unlocks), daily-seed + free-flight modes,
   ?shot= engineered scenes and ?selftest=1 results screen. */
(function () {
  'use strict';
  var VC = window.VC = window.VC || {};

  var W = 1280, H = 720;
  var DT = 1 / 60;
  var params = new URLSearchParams(window.location.search);
  var shotName = params.get('shot');
  var selftestMode = params.get('selftest') === '1';
  var frozen = !!shotName || selftestMode;   // deterministic screenshots

  var canvas = document.getElementById('cv');
  var ctx = canvas.getContext('2d');

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function contracts() { return (VC.data && VC.data.CONTRACTS) || []; }
  function aircraftList() { return (VC.data && VC.data.AIRCRAFT) || []; }

  /* ---- save ------------------------------------------------------------ */
  function blankSave() {
    return { stars: {}, best: {}, unlocked: [], ach: [], log: [], totals: {} };
  }
  var save = blankSave();
  try {
    if (VC.save && VC.save.load) save = VC.save.load() || blankSave();
  } catch (e) { save = blankSave(); }
  ['stars', 'best', 'totals'].forEach(function (k) {
    if (!save[k] || typeof save[k] !== 'object') save[k] = {};
  });
  ['unlocked', 'ach', 'log'].forEach(function (k) {
    if (!Array.isArray(save[k])) save[k] = [];
  });
  function storeSave() {
    if (frozen) return;                       // shots never persist fixtures
    try { if (VC.save && VC.save.store) VC.save.store(save); } catch (e) { /* ignore */ }
  }
  function totalStars() {
    var n = 0;
    for (var k in save.stars) {
      if (Object.prototype.hasOwnProperty.call(save.stars, k)) n += num(save.stars[k], 0);
    }
    return n;
  }
  function aircraftUnlocked(a) {
    if (!a) return false;
    return num(a.unlockStars, 0) <= totalStars() || save.unlocked.indexOf(a.id) >= 0;
  }
  function contractUnlocked(i) {
    if (VC.screens && VC.screens.contractUnlocked) {
      return VC.screens.contractUnlocked(save, i);
    }
    return i <= 0;
  }

  /* ---- selection + flight state ---------------------------------------- */
  var selContract = 0;
  var selAircraft = 0;
  var mapSel = 0;
  var screen = 'title';        // title|map|play|land|done|crash|log|help|selftest
  var returnScreen = 'title';
  var state = null;
  var flightKind = 'contract'; // contract|daily|free|attract
  var recorded = true;
  var paused = false;
  var viewT = 0;
  var lastStallCue = -10;

  function pickAircraft() {
    var list = aircraftList();
    if (!list.length) return { id: 'trainer', name: 'Trainer', cruise: 62, stall: 26 };
    if (!aircraftUnlocked(list[selAircraft])) selAircraft = 0;
    return list[selAircraft] || list[0];
  }

  function makeFlight(contract, kind) {
    flightKind = kind;
    recorded = kind === 'attract';
    paused = false;
    var aircraft = pickAircraft();
    var seed = contract && contract.seed != null ? contract.seed : 1;
    if (VC.sim && VC.sim.newFlight) {
      state = VC.sim.newFlight(contract, aircraft, seed);
    } else {
      state = {
        mode: 'play', contract: contract, aircraft: aircraft,
        course: { gates: [], runway: null, landmarks: [], seed: seed },
        plane: { x: 0, y: 220, z: 0, heading: 0, pitch: 0, roll: 0,
                 speed: 60, throttle: 0.8, fuel: 1 },
        gateIdx: 0, score: 0, time: 0, combo: 0, stall: false,
        msg: '', msgT: 0, events: [], stats: { gatesHit: 0, golden: false, maxCombo: 0 }
      };
    }
    return state;
  }

  function attractContract() {
    var list = contracts();
    return list[clamp(selContract, 0, Math.max(0, list.length - 1))] ||
           { id: 0, name: 'First Light', seed: 1, gates: 8, par: 120, fuel: 100 };
  }
  function newAttract() {
    makeFlight(attractContract(), 'attract');
    screen = 'title';
    if (state) state.mode = 'title';
  }
  function startFlight(contract, kind) {
    makeFlight(contract, kind);
    screen = 'play';
    if (state) state.mode = 'play';
    if (VC.audio) VC.audio.init();
  }
  function startSelected() {
    if (!contractUnlocked(selContract)) {
      if (VC.audio) VC.audio.click();
      return;
    }
    startFlight(contracts()[selContract], 'contract');
  }
  function startDaily() {
    var now = new Date();
    var seed = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    var list = contracts();
    if (!list.length) return;
    var base = list[seed % list.length];
    var daily = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) daily[k] = base[k];
    daily.id = 'daily-' + seed;
    daily.name = 'Daily · ' + base.name;
    daily.seed = seed;
    daily.brief = 'Today’s seed — same canyon for every pilot, all day.';
    startFlight(daily, 'daily');
  }
  function startFree() {
    var base = attractContract();
    var free = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) free[k] = base[k];
    free.id = 'free';
    free.name = 'Free Flight · ' + base.name;
    free.seed = (Date.now() % 90000) + 1000;
    free.par = 0;
    free.fuel = Math.max(num(base.fuel, 100) * 4, 400);
    free.brief = 'No clock, deep tanks — just the canyon.';
    startFlight(free, 'free');
  }

  /* ---- progression recording -------------------------------------------
     Single source of truth: VC.save.recordResult (save.js) owns stars,
     best scores, aircraft unlocks, per-id achievements, the flight log
     (newest first) and career totals, and persists the save itself.
     main only normalises the state it hands over, keeps daily/free
     flights from polluting the contract star table, and translates the
     returned ids into display names for the results screen. */
  function nameOf(list, id) {
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i].name || id;
    }
    return id;
  }

  function recordResult(finished) {
    if (recorded || !state) return;
    recorded = true;
    if (frozen) return;                    // shots never persist fixtures
    var contract = state.contract || {};
    state.stats = state.stats || {};
    var stats = state.stats;
    /* Normalise everything save.js arithmetic touches, so a partial
       state can never NaN the career totals. */
    stats.gatesHit = num(stats.gatesHit, num(state.gateIdx, 0));
    stats.golden = stats.golden === true ? 1 : num(stats.golden, 0);
    stats.maxCombo = num(stats.maxCombo, num(state.combo, 0));
    stats.misses = num(stats.misses, 0);
    stats.thermals = num(stats.thermals, 0);
    state.score = Math.round(num(state.score, 0));
    state.time = num(state.time, 0);
    if (!state.course) state.course = { gates: [] };
    if (!Array.isArray(state.course.gates)) state.course.gates = [];
    if (!state.aircraft) state.aircraft = pickAircraft();
    if (!state.plane) state.plane = { fuel: 0 };
    state.plane.fuel = num(state.plane.fuel, 0);
    contract.par = num(contract.par, 0);
    contract.parScore = num(contract.parScore, 0);
    contract.fuel = num(contract.fuel, 0);
    ['flights', 'gates', 'score', 'landings', 'crashes', 'golden',
     'time', 'thermals', 'bestCombo'].forEach(function (k) {
      save.totals[k] = num(save.totals[k], 0);
    });
    if (save.unlocked.indexOf('sparrow') < 0) save.unlocked.unshift('sparrow');

    var isContract = flightKind === 'contract' && contract.id != null;
    var prevUnlocked = save.unlocked.slice();
    var prevStarsEntry = isContract ? null : save.stars[contract.id];
    var prevBestEntry = isContract ? null : save.best[contract.id];

    var result = null;
    if (VC.save && VC.save.recordResult) {
      try { result = VC.save.recordResult(save, state); } catch (e) { result = null; }
    }
    if (!result) {
      result = { stars: 0, newStars: 0, totalStars: totalStars(),
                 unlockedNow: [], achievementsNow: [] };
    }

    if (!isContract) {
      /* Daily/free flights still earn log entries, totals and
         achievements, but their stars/best must not enter the contract
         table (they would inflate the 48-star total and unlock
         aircraft early). Roll those two entries back, then revoke any
         unlock that only the phantom stars could have bought. */
      if (prevStarsEntry == null) delete save.stars[contract.id];
      else save.stars[contract.id] = prevStarsEntry;
      if (prevBestEntry == null) delete save.best[contract.id];
      else save.best[contract.id] = prevBestEntry;
      var legitTotal = totalStars();
      result.unlockedNow = result.unlockedNow.filter(function (id) {
        var ac = null;
        aircraftList().forEach(function (a) { if (a && a.id === id) ac = a; });
        var legit = !ac || num(ac.unlockStars, 0) <= legitTotal ||
                    prevUnlocked.indexOf(id) >= 0;
        if (!legit) {
          var at = save.unlocked.indexOf(id);
          if (at >= 0) save.unlocked.splice(at, 1);
          if (id === 'vermilion-ace') {
            var ai = result.achievementsNow.indexOf('ace');
            if (ai >= 0) result.achievementsNow.splice(ai, 1);
            var si = save.ach.indexOf('ace');
            if (si >= 0) save.ach.splice(si, 1);
          }
        }
        return legit;
      });
      result.totalStars = legitTotal;
      storeSave();                         // persist the rollback
    }

    /* bestCombo is not in save.js's persisted totals schema; keep it in
       memory here and let the log screen also derive it from log rows. */
    save.totals.bestCombo = Math.max(num(save.totals.bestCombo, 0),
                                     num(stats.maxCombo, 0));

    state.starsEarned = finished ? num(result.stars, 0) : 0;
    state.recordResult = result;
    state.newUnlocks = result.unlockedNow
      .filter(function (id) { return prevUnlocked.indexOf(id) < 0; })
      .map(function (id) { return nameOf(aircraftList(), id); });
    state.newAchievements = result.achievementsNow.map(function (id) {
      return nameOf((VC.data && VC.data.ACHIEVEMENTS) || [], id);
    });

    /* Next-contract hint for the results screen. */
    state.nextHint = '';
    if (finished && flightKind === 'contract') {
      var list = contracts();
      if (selContract + 1 < list.length) {
        state.nextHint = 'Next contract open: ' +
          String(list[selContract + 1].name || '').toUpperCase() +
          '  ·  M map to fly it';
      } else if (list.length) {
        state.nextHint = 'Final contract cleared — the whole canyon is open. Chase 3 stars everywhere.';
      }
    } else if (finished && flightKind === 'daily') {
      state.nextHint = 'Daily seed banked — a fresh canyon lands tomorrow.';
    } else if (finished && flightKind === 'free') {
      state.nextHint = 'Free flight logged — contracts are waiting on the map (M).';
    }
  }

  /* ---- stepping ---------------------------------------------------------- */
  function handleEvents(events) {
    if (!events || !events.length || !VC.audio) return;
    events.forEach(function (ev) {
      var type = typeof ev === 'string' ? ev : (ev && ev.type);
      if (type === 'gate') VC.audio.gate();
      else if (type === 'golden') VC.audio.golden();
      else if (type === 'miss' && VC.audio.miss) VC.audio.miss();
      else if (type === 'thermal' && VC.audio.thermal) VC.audio.thermal();
      else if (type === 'stall' && VC.audio.stall) {
        if (num(state.time, 0) - lastStallCue > 2.5) {
          lastStallCue = num(state.time, 0);
          VC.audio.stall();
        }
      }
      /* 'landed' / 'crash' audio fires on the screen transition. */
    });
  }

  function stepSim(input) {
    if (!state || !VC.sim || !VC.sim.step) return;
    var events = VC.sim.step(state, input, DT);
    if (Array.isArray(events) && events.length) handleEvents(events);
    else if (Array.isArray(state.events) && state.events.length) {
      handleEvents(state.events.slice());
      state.events.length = 0;
    }
  }
  function autoInput() {
    if (VC.autopilot && VC.autopilot.inputFor) {
      try { return VC.autopilot.inputFor(state); } catch (e) { /* fall through */ }
    }
    return { pitch: 0, turn: 0, throttleDelta: 0, boost: false };
  }

  function fixedStep() {
    if (!state) return;
    if (screen === 'title' || screen === 'map' || screen === 'log' || screen === 'help') {
      /* Attract flight: sim runs in play/land, title overlays on top. */
      if (state.mode !== 'play' && state.mode !== 'land') state.mode = 'play';
      stepSim(autoInput());
      if (state.mode === 'done' || state.mode === 'crash' || num(state.time, 0) > 240) {
        var keep = screen;
        newAttract();
        screen = keep;
      }
      if (screen === 'title') state.mode = 'title';
      return;
    }
    if ((screen === 'play' || screen === 'land') && !paused) {
      state.mode = screen;
      var input = VC.input && VC.input.sample
        ? VC.input.sample()
        : { pitch: 0, turn: 0, throttleDelta: 0, boost: false };
      stepSim(input);
      var next = state.mode;
      if (next === 'land' || next === 'play') {
        screen = next;
      } else if (next === 'done' || next === 'crash') {
        screen = next;
        recordResult(next === 'done');
        if (VC.audio) {
          if (next === 'done') VC.audio.land();
          else VC.audio.crash();
        }
      }
    }
  }

  /* ---- drawing ----------------------------------------------------------- */
  var selftestResult = null;
  function draw() {
    ctx.fillStyle = '#2a1030';
    ctx.fillRect(0, 0, W, H);
    var view = {
      w: W, h: H, width: W, height: H,
      t: frozen ? 12.34 : viewT,
      shot: shotName, screen: screen
    };
    if (screen === 'selftest') {
      drawSelftest();
      return;
    }
    if (VC.render && VC.render.draw && state) {
      try { VC.render.draw(ctx, state, view); } catch (e) { /* keep UI alive */ }
    }
    var S = VC.screens || {};
    if (screen === 'title' && S.drawTitle) S.drawTitle(ctx, state, save);
    else if (screen === 'map' && S.drawMap) S.drawMap(ctx, save, mapSel);
    else if ((screen === 'play' || screen === 'land') && VC.hud && VC.hud.draw) {
      VC.hud.draw(ctx, state);
      if (paused) drawPaused();
    } else if (screen === 'done') {
      if (VC.hud && VC.hud.draw) VC.hud.draw(ctx, state);
      if (S.drawDone) S.drawDone(ctx, state, save);
    } else if (screen === 'crash') {
      if (S.drawCrash) S.drawCrash(ctx, state);
    } else if (screen === 'log' && S.drawLog) S.drawLog(ctx, save);
    else if (screen === 'help' && S.drawHelp) S.drawHelp(ctx);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(24,10,32,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.font = '800 44px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffb347';
    ctx.fillText('PAUSED', W / 2, H / 2 - 24);
    ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f6e3c8';
    ctx.fillText('P resume · ⌫ restart · N ' +
                 (VC.audio && VC.audio.isMuted && VC.audio.isMuted() ? 'unmute' : 'mute') +
                 ' · ESC quit to title', W / 2, H / 2 + 24);
  }

  function drawSelftest() {
    ctx.fillStyle = '#1d0b26';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffb347';
    ctx.fillText('VERMILION CANYON GP — SELFTEST', 64, 56);
    var r = selftestResult || { pass: 0, fail: 0, lines: ['(no result)'] };
    ctx.font = '700 20px "Consolas", monospace';
    ctx.fillStyle = r.fail ? '#ff5347' : '#8fe388';
    ctx.fillText('PASS ' + r.pass + '   FAIL ' + r.fail, 64, 96);
    ctx.font = '600 15px "Consolas", monospace';
    (r.lines || []).slice(0, 34).forEach(function (line, i) {
      var s = String(line);
      ctx.fillStyle = /fail|✗|error/i.test(s) ? '#ff8a7a'
                    : (/pass|✓|ok/i.test(s) ? '#b8e6b0' : '#f6e3c8');
      ctx.fillText(s.slice(0, 118), 64, 132 + i * 17);
    });
  }

  /* ---- input routing ----------------------------------------------------- */
  function cycleContract(dir) {
    var list = contracts();
    if (!list.length) return;
    for (var n = 0; n < list.length; n++) {
      selContract = (selContract + dir + list.length) % list.length;
      if (contractUnlocked(selContract)) break;
    }
    mapSel = selContract;
    newAttract();
  }
  function cycleAircraft(dir) {
    var list = aircraftList();
    if (!list.length) return;
    for (var n = 0; n < list.length; n++) {
      selAircraft = (selAircraft + dir + list.length) % list.length;
      if (aircraftUnlocked(list[selAircraft])) break;
    }
    if (screen === 'title') newAttract();
    if (VC.audio) VC.audio.click();
  }

  function onKey(code, repeat) {
    if (VC.audio) VC.audio.init();
    if (repeat || frozen) return;
    if (code === 'KeyN') {                 // mute toggle, any screen
      if (VC.audio && VC.audio.toggleMute) VC.audio.toggleMute();
      return;
    }
    if (screen === 'title') {
      if (code === 'Enter' || code === 'Space') startSelected();
      else if (code === 'KeyM') { mapSel = selContract; screen = 'map'; }
      else if (code === 'KeyL') { returnScreen = 'title'; screen = 'log'; }
      else if (code === 'KeyH') { returnScreen = 'title'; screen = 'help'; }
      else if (code === 'ArrowLeft') cycleContract(-1);
      else if (code === 'ArrowRight') cycleContract(1);
      else if (code === 'ArrowUp') cycleAircraft(1);
      else if (code === 'ArrowDown') cycleAircraft(-1);
      else if (code === 'KeyD') startDaily();
      else if (code === 'KeyF') startFree();
    } else if (screen === 'map') {
      if (code === 'ArrowLeft') mapSel = clamp(mapSel - 1, 0, 15);
      else if (code === 'ArrowRight') mapSel = clamp(mapSel + 1, 0, 15);
      else if (code === 'ArrowUp') mapSel = clamp(mapSel - 4, 0, 15);
      else if (code === 'ArrowDown') mapSel = clamp(mapSel + 4, 0, 15);
      else if (code === 'KeyA') cycleAircraft(1);
      else if (code === 'Enter' || code === 'Space') {
        if (contractUnlocked(mapSel)) {
          selContract = mapSel;
          startSelected();
        } else if (VC.audio) VC.audio.click();
      } else if (code === 'Escape' || code === 'KeyM') {
        screen = 'title';
        if (state) state.mode = 'title';
      }
    } else if (screen === 'play' || screen === 'land') {
      if (code === 'KeyP') paused = !paused;
      else if (code === 'Escape') newAttract();
      else if (code === 'Backspace') {     // R is throttle-up, never restart
        if (flightKind === 'daily') startDaily();
        else if (flightKind === 'free') startFree();
        else startSelected();
      }
    } else if (screen === 'done' || screen === 'crash') {
      if (code === 'Enter' || code === 'Space' || code === 'Backspace') {
        if (flightKind === 'daily') startDaily();
        else if (flightKind === 'free') startFree();
        else startSelected();
      } else if (code === 'KeyM') { mapSel = selContract; screen = 'map'; }
      else if (code === 'Escape') newAttract();
    } else if (screen === 'log' || screen === 'help') {
      if (code === 'Escape' || code === 'Enter' || code === 'Space') {
        screen = returnScreen;
        if (screen === 'title' && state) state.mode = 'title';
      }
    }
  }

  var lastMapTap = -1;
  function onTap(x, y) {
    if (VC.audio) VC.audio.init();
    if (frozen) return;
    if (screen === 'title') {
      if (y > 300 && y < 430 && x < W / 2 - 40) cycleContract(1);
      else if (y > 300 && y < 430 && x > W / 2 + 40) cycleAircraft(1);
      else startSelected();
    } else if (screen === 'map') {
      var cell = VC.screens && VC.screens.mapCellAt
        ? VC.screens.mapCellAt(x, y) : null;
      if (cell == null) { screen = 'title'; if (state) state.mode = 'title'; return; }
      if (cell === lastMapTap && cell === mapSel && contractUnlocked(cell)) {
        selContract = cell;
        startSelected();
      } else {
        mapSel = cell;
        lastMapTap = cell;
        if (VC.audio) VC.audio.click();
      }
    } else if (screen === 'done' || screen === 'crash') {
      mapSel = selContract;
      screen = 'map';
    } else if (screen === 'log' || screen === 'help') {
      screen = returnScreen;
      if (screen === 'title' && state) state.mode = 'title';
    }
  }

  if (VC.input && VC.input.attach) {
    VC.input.attach(canvas, {
      onKey: onKey,
      onTap: onTap,
      onGesture: function () { if (VC.audio) VC.audio.init(); }
    });
  }

  /* ---- ?shot= engineered scenes (real sim state, fixed seed) ------------ */
  function stepAuto(maxSteps, until) {
    for (var i = 0; i < maxSteps; i++) {
      if (until && until()) return true;
      if (state.mode !== 'play' && state.mode !== 'land') state.mode =
        (state.gateIdx >= ((state.course && state.course.gates) || []).length) ? 'land' : 'play';
      stepSim(autoInput());
      if (state.mode === 'done' || state.mode === 'crash') break;
    }
    return !!(until && until());
  }
  function ensureScore(minScore, combo) {
    state.score = Math.max(num(state.score, 0), minScore);
    if (combo && num(state.combo, 0) < combo) state.combo = combo;
    state.stats = state.stats || { gatesHit: 0, golden: false, maxCombo: 0 };
    state.stats.gatesHit = Math.max(num(state.stats.gatesHit, 0), num(state.gateIdx, 0));
    state.stats.maxCombo = Math.max(num(state.stats.maxCombo, 0), num(state.combo, 0));
  }
  function distToGate() {
    var g = state.course && state.course.gates && state.course.gates[state.gateIdx];
    if (!g) return 0;
    var dx = g.x - state.plane.x, dz = g.z - state.plane.z;
    return Math.sqrt(dx * dx + dz * dz);
  }
  function placeOnApproach() {
    var rw = state.course && state.course.runway;
    if (!rw) return;
    var h = num(rw.heading, 0);
    var dx = Math.sin(h), dz = -Math.cos(h);
    /* 450m from the strip centre (the HUD STRIP readout), dead on the
       centreline. Height matches the renderer's 3-degree glide/PAPI
       maths: idealY = elev + 2 + remaining-to-aim-point * 0.052, where
       the aim point sits at -len/2 + 26 along the strip — so the PAPI
       reads two white / two red and the strip fills the view. */
    var dist = 450;
    state.plane.x = rw.x - dx * dist;
    state.plane.z = rw.z - dz * dist;
    var ground = num(rw.y, 0);
    if (VC.terrain && VC.terrain.heightAt) {
      try { ground = VC.terrain.heightAt(rw.x, rw.z, state.course.seed); } catch (e) { /* keep rw.y */ }
    }
    var remaining = dist - (num(rw.len, 440) / 2 - 26);
    state.plane.y = ground + 2 + Math.max(0, remaining) * 0.052;
    state.plane.heading = h;
    state.plane.pitch = -0.052;
    state.plane.roll = 0;
    state.plane.speed = Math.max(num(state.aircraft && state.aircraft.stall, 26) + 14,
                                 num(state.aircraft && state.aircraft.cruise, 62) * 0.8);
    state.plane.vy = -state.plane.speed * 0.052;
    state.stall = false;
  }
  function placeBeforeGate(idx, dist) {
    var gates = (state.course && state.course.gates) || [];
    var g = gates[idx];
    if (!g) return false;
    var nx = num(g.nx, 0), nz = num(g.nz, -1);
    var nl = Math.sqrt(nx * nx + nz * nz) || 1;
    state.gateIdx = idx;
    state.plane.x = g.x - (nx / nl) * dist;
    state.plane.z = g.z - (nz / nl) * dist;
    state.plane.y = num(g.y, state.plane.y);
    state.plane.heading = Math.atan2(nx, -nz);
    state.plane.pitch = 0;
    state.plane.roll = 0.15;
    state.plane.speed = num(state.aircraft && state.aircraft.cruise, 62);
    state.plane.vy = 0;
    state.stall = false;
    return true;
  }
  function fixtureSave() {
    var list = contracts();
    var fake = blankSave();
    var starPlan = [3, 3, 2, 2, 1, 1];
    starPlan.forEach(function (s, i) {
      if (!list[i]) return;
      var id = list[i].id != null ? list[i].id : i;
      fake.stars[id] = s;
      fake.best[id] = 4200 + i * 1370;
    });
    aircraftList().slice(0, 3).forEach(function (a) { if (a) fake.unlocked.push(a.id); });
    ((VC.data && VC.data.ACHIEVEMENTS) || []).slice(0, 6).forEach(function (a) {
      if (a) fake.ach.push(a.id);
    });
    fake.totals = { flights: 14, landings: 9, crashes: 5, gates: 132,
                    golden: 4, bestCombo: 8, score: 61240,
                    time: 1740, thermals: 6 };
    /* Same row shape + newest-first order as save.js recordResult. */
    fake.log = list.slice(0, 6).map(function (c, i) {
      return {
        contract: c.id, name: c.name, aircraft: 'sparrow',
        grade: i % 2 ? 'GOOD' : 'GREASED',
        score: 4200 + i * 1370, stars: starPlan[i] || 1,
        crashed: false, reason: null,
        time: num(c.par, 120) - 8 + i * 3,
        gates: num(c.gates, 8), gateTotal: num(c.gates, 8),
        golden: i % 2 ? 0 : 1, maxCombo: 4 + i
      };
    }).reverse();
    return fake;
  }

  function setupShot(name) {
    var list = contracts();
    selContract = list.length > 2 ? 2 : 0;
    selAircraft = 0;
    makeFlight(attractContract(), 'attract');
    recorded = true;
    var gates = (state.course && state.course.gates) || [];

    /* Engineered scenes fly the brand dawn (palette 0, Dawn Vermilion)
       in calm air, whatever contract the staging picked — warm light
       is the game's identity in every preview. render-sky's paletteOf
       honours state.palette ahead of the contract's. */
    function dawnScene() {
      state.palette = 0;
      var weathers = (VC.data && VC.data.WEATHERS) || [];
      if (weathers[0]) state.weather = weathers[0];   // Calm Dawn
    }

    if (name === 'title') {
      stepAuto(3600, function () { return state.gateIdx >= 1; });
      stepAuto(150, null);
      save = fixtureSave();   // same 12/48 stars the map shot shows
      dawnScene();
      screen = 'title';
      state.mode = 'title';
    } else if (name === 'play') {
      /* Stop with the next ring ~180m out so it reads big in frame;
         the old <340m window froze the first frame inside it (~340m). */
      stepAuto(9000, function () {
        return state.gateIdx >= 2 && distToGate() > 164 && distToGate() < 184;
      });
      if (state.gateIdx < 2 || distToGate() < 150 || distToGate() > 200 ||
          state.mode === 'crash' || state.mode === 'done') {
        placeBeforeGate(Math.min(Math.max(state.gateIdx, 2),
                                 Math.max(0, gates.length - 1)), 180);
      }
      ensureScore(1750, 3);
      dawnScene();
      screen = 'play';
      state.mode = 'play';
      if (!state.msg) { state.msg = 'GATE ' + state.gateIdx + ' CLEAR'; state.msgT = 2; }
    } else if (name === 'golden') {
      var gi = -1;
      gates.forEach(function (g, i) { if (g && g.golden && gi < 0) gi = i; });
      if (gi < 0) gi = Math.min(3, gates.length - 1);
      stepAuto(12000, function () {
        return state.gateIdx >= gi && distToGate() > 160 && distToGate() < 360;
      });
      if (state.gateIdx !== gi && gates[gi]) {
        var g = gates[gi];
        state.gateIdx = gi;
        var nx = num(g.nx, 0), nz = num(g.nz, -1);
        var nl = Math.sqrt(nx * nx + nz * nz) || 1;
        state.plane.x = g.x - (nx / nl) * 230;
        state.plane.z = g.z - (nz / nl) * 230;
        state.plane.y = num(g.y, state.plane.y);
        state.plane.heading = Math.atan2(nx, -nz);
        state.plane.pitch = 0;
        state.plane.roll = 0.18;
        state.plane.speed = num(state.aircraft && state.aircraft.cruise, 62);
      }
      ensureScore(2600, 4);
      state.msg = '★ GOLDEN GATE AHEAD — TRIPLE POINTS';
      state.msgT = 3;
      screen = 'play';
      state.mode = 'play';
    } else if (name === 'land') {
      /* Fly the course for a real score/time, then ALWAYS stage the
         final: autopilot enters land mode ~1.7km out, far too distant
         for the strip/PAPI to read. placeOnApproach puts the plane
         450m out on the glide, centreline-aligned. */
      stepAuto(18000, function () { return state.mode === 'land'; });
      state.gateIdx = gates.length;
      placeOnApproach();
      ensureScore(5400, 5);
      state.msg = 'FINAL APPROACH — GREASE IT';
      state.msgT = 3;
      screen = 'land';
      state.mode = 'land';
    } else if (name === 'map') {
      stepAuto(600, null);
      save = fixtureSave();
      mapSel = 6;
      screen = 'map';
      state.mode = 'title';
    } else if (name === 'log') {
      stepAuto(600, null);
      save = fixtureSave();
      screen = 'log';
      state.mode = 'title';
    } else if (name === 'done') {
      stepAuto(24000, function () { return state.mode === 'done'; });
      if (state.mode !== 'done') {
        state.gateIdx = gates.length;
        state.stats = state.stats || {};
        state.stats.gatesHit = gates.length;
        state.stats.golden = true;
        state.stats.maxCombo = Math.max(6, num(state.stats.maxCombo, 0));
        state.time = num(state.contract && state.contract.par, 150) * 0.92;
        state.landResult = {
          grade: 'GREASED', bonus: 750,
          note: 'Feather touchdown in the zone, dead on heading.'
        };
        var rw = state.course && state.course.runway;
        if (rw) {
          state.plane.x = rw.x;
          state.plane.z = rw.z;
          state.plane.heading = num(rw.heading, 0);
          state.plane.pitch = 0;
          state.plane.roll = 0;
          state.plane.speed = 12;
          if (VC.terrain && VC.terrain.heightAt) {
            try { state.plane.y = VC.terrain.heightAt(rw.x, rw.z, state.course.seed) + 2; }
            catch (e) { /* keep y */ }
          }
        }
      }
      ensureScore(6800, 6);
      state.starsEarned = 3;
      state.newUnlocks = [];
      state.newAchievements = ['Greased It'];
      state.nextHint = list[selContract + 1]
        ? 'Next contract open: ' +
          String(list[selContract + 1].name || '').toUpperCase() +
          '  ·  M map to fly it'
        : '';
      screen = 'done';
      state.mode = 'done';
    } else if (name === 'crash') {
      stepAuto(4200, function () { return state.gateIdx >= 2; });
      ensureScore(1450, 2);
      if (VC.terrain && VC.terrain.heightAt) {
        try {
          state.plane.y = VC.terrain.heightAt(state.plane.x, state.plane.z,
                                              state.course.seed) + 3;
        } catch (e) { /* keep y */ }
      }
      state.plane.pitch = -0.45;
      state.plane.roll = 0.5;
      state.mode = 'play';
      stepAuto(180, function () { return state.mode === 'crash'; });
      if (state.mode !== 'crash') {
        state.crashReason = 'Terrain impact on the canyon wall.';
        state.msg = 'TERRAIN IMPACT';
      }
      screen = 'crash';
      state.mode = 'crash';
    } else {
      screen = 'title';
      state.mode = 'title';
    }
  }

  /* ---- boot + loop --------------------------------------------------------- */
  if (selftestMode) {
    screen = 'selftest';
    try {
      selftestResult = (VC.selftest && VC.selftest.run)
        ? VC.selftest.run()
        : { pass: 0, fail: 1, lines: ['VC.selftest missing'] };
    } catch (e) {
      selftestResult = { pass: 0, fail: 1, lines: ['selftest threw: ' + e.message] };
    }
    if (window.console && console.log) {
      console.log('[selftest] pass=' + selftestResult.pass + ' fail=' + selftestResult.fail);
      (selftestResult.lines || []).forEach(function (l) { console.log('[selftest] ' + l); });
    }
    newAttract();
    screen = 'selftest';
  } else if (shotName) {
    setupShot(shotName);
  } else {
    newAttract();
  }

  var lastTs = null;
  var accumulator = 0;
  function frame(ts) {
    window.requestAnimationFrame(frame);
    if (lastTs == null) lastTs = ts;
    var elapsed = Math.min(0.25, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    if (!frozen) {
      viewT += elapsed;
      accumulator += elapsed;
      var steps = 0;
      while (accumulator >= DT && steps < 8) {
        fixedStep();
        accumulator -= DT;
        steps++;
      }
      if (steps === 8) accumulator = 0;      // drop backlog, stay real-time
      if (VC.audio && VC.audio.engine && state && state.plane) {
        VC.audio.engine(state.plane.speed,
                        (screen === 'play' || screen === 'land') && !paused);
      }
    }
    draw();
  }
  window.requestAnimationFrame(frame);

  /* Small handle for the coordinator / debugging. */
  VC.main = {
    getState: function () { return state; },
    getScreen: function () { return screen; },
    getSave: function () { return save; },
    startSelected: startSelected,
    newAttract: newAttract
  };
})();
