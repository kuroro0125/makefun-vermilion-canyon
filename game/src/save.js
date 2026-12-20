// VERMILION CANYON GP — saved progression (localStorage).
//
// save = { stars:{contractId:0..3}, best:{contractId:score},
//          unlocked:[aircraftId], ach:[achievementId], log:[entries],
//          totals:{flights,gates,score,landings,crashes,golden,time,
//                  thermals} }
// Storage failures (private mode, file:// quirks) fall back to an
// in-memory copy so the game never breaks over a save. recordResult
// folds a finished flight into the save: stars, best score, aircraft
// unlocks by total stars, achievements, flight log (newest first,
// capped), and career totals. It returns what changed so the results
// screen can celebrate new unlocks/achievements.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});

  var KEY = 'vermilion-canyon-gp-save-v1';
  var memoryStore = {};

  function storage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        var probe = '__vc_probe__';
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        return localStorage;
      }
    } catch (e) { /* fall through to memory */ }
    return null;
  }

  function defaultSave() {
    return {
      stars: {},
      best: {},
      unlocked: ['sparrow'],
      ach: [],
      log: [],
      totals: {
        flights: 0, gates: 0, score: 0, landings: 0,
        crashes: 0, golden: 0, time: 0, thermals: 0
      }
    };
  }

  // Merge a parsed object over defaults so older/partial saves and
  // hand-edited JSON can never crash the screens.
  function sanitise(raw) {
    var save = defaultSave();
    if (!raw || typeof raw !== 'object') return save;
    if (raw.stars && typeof raw.stars === 'object') save.stars = raw.stars;
    if (raw.best && typeof raw.best === 'object') save.best = raw.best;
    if (Array.isArray(raw.unlocked) && raw.unlocked.length) {
      save.unlocked = raw.unlocked.slice();
    }
    if (save.unlocked.indexOf('sparrow') < 0) save.unlocked.unshift('sparrow');
    if (Array.isArray(raw.ach)) save.ach = raw.ach.slice();
    if (Array.isArray(raw.log)) save.log = raw.log.slice(0, 40);
    if (raw.totals && typeof raw.totals === 'object') {
      for (var k in save.totals) {
        if (isFinite(raw.totals[k])) save.totals[k] = raw.totals[k];
      }
    }
    return save;
  }

  function load(key) {
    var useKey = key || KEY;
    var store = storage();
    try {
      var text = store ? store.getItem(useKey) : memoryStore[useKey];
      if (!text) return defaultSave();
      return sanitise(JSON.parse(text));
    } catch (e) {
      return defaultSave();
    }
  }

  function store(save, key) {
    var useKey = key || KEY;
    var text = JSON.stringify(sanitise(save));
    var ls = storage();
    try {
      if (ls) ls.setItem(useKey, text);
      else memoryStore[useKey] = text;
      return true;
    } catch (e) {
      memoryStore[useKey] = text;
      return false;
    }
  }

  function remove(key) {
    var useKey = key || KEY;
    var ls = storage();
    try { if (ls) ls.removeItem(useKey); } catch (e) { /* ignore */ }
    delete memoryStore[useKey];
  }

  function totalStars(save) {
    var sum = 0;
    for (var id in save.stars) sum += save.stars[id] | 0;
    return sum;
  }

  // Stars for one finished flight: 1 = landed, 2 = strong score,
  // 3 = inside par with a clean sheet. A crash earns none.
  function starsFor(state) {
    if (!state || state.mode !== 'done') return 0;
    var stars = 1;
    if (state.score >= state.contract.parScore * 0.85) stars = 2;
    if (state.time <= state.contract.par && state.stats.misses === 0 &&
        state.score >= state.contract.parScore * 0.85) {
      stars = 3;
    }
    return stars;
  }

  function checkAchievements(save, state, stars) {
    var earned = [];
    function grant(id) {
      if (save.ach.indexOf(id) < 0) { save.ach.push(id); earned.push(id); }
    }
    var landed = state.mode === 'done';
    var grade = state.landResult && state.landResult.grade;
    grant('first-flight');
    if (landed) grant('first-landing');
    if (grade === 'GREASED') grant('greased');
    if (state.stats.golden > 0) grant('golden-touch');
    if (landed && state.stats.misses === 0 &&
        state.stats.gatesHit >= state.course.gates.length) {
      grant('clean-sheet');
    }
    if (state.stats.maxCombo >= 8) grant('combo-8');
    if (state.stats.maxCombo >= 14) grant('combo-14');
    if (landed && state.time <= state.contract.par) grant('beat-par');
    if (stars >= 3) grant('three-stars');
    if (state.stats.thermals > 0 && save.totals.thermals >= 5) {
      grant('thermal-rider');
    }
    if (landed && state.stats.stalled) grant('stall-survivor');
    if (landed && state.plane.fuel > state.contract.fuel / 3) {
      grant('fuel-miser');
    }
    if (save.totals.gates >= 100) grant('century-gates');
    if (save.unlocked.indexOf('vermilion-ace') >= 0) grant('ace');

    // Chapter completion: 1+ star on every contract of the chapter.
    if (VC.data && VC.data.CONTRACTS) {
      [0, 3].forEach(function (chapter) {
        var all = VC.data.CONTRACTS
          .filter(function (c) { return c.chapter === chapter; })
          .every(function (c) { return (save.stars[c.id] | 0) >= 1; });
        if (all) grant(chapter === 0 ? 'chapter-1' : 'chapter-4');
      });
    }
    return earned;
  }

  // recordResult(save, state) -> {stars, newStars, unlockedNow:[ids],
  // achievementsNow:[ids]}. Mutates and persists the save.
  function recordResult(save, state) {
    var stars = starsFor(state);
    var id = state.contract.id;
    var prevStars = save.stars[id] | 0;
    if (stars > prevStars) save.stars[id] = stars;
    if (state.score > (save.best[id] | 0)) save.best[id] = state.score;

    save.totals.flights += 1;
    save.totals.gates += state.stats.gatesHit;
    save.totals.score += state.score;
    save.totals.golden += state.stats.golden;
    save.totals.time += Math.round(state.time);
    if (state.stats.thermals > 0) save.totals.thermals += 1;
    if (state.mode === 'done') save.totals.landings += 1;
    if (state.mode === 'crash') save.totals.crashes += 1;

    var unlockedNow = [];
    var starsTotal = totalStars(save);
    if (VC.data && VC.data.AIRCRAFT) {
      VC.data.AIRCRAFT.forEach(function (ac) {
        if (starsTotal >= ac.unlockStars &&
            save.unlocked.indexOf(ac.id) < 0) {
          save.unlocked.push(ac.id);
          unlockedNow.push(ac.id);
        }
      });
    }

    var achievementsNow = checkAchievements(save, state, stars);

    save.log.unshift({
      contract: id,
      name: state.contract.name,
      aircraft: state.aircraft.id,
      score: state.score,
      stars: stars,
      grade: state.landResult ? state.landResult.grade : null,
      crashed: state.mode === 'crash',
      reason: state.crashReason || null,
      time: Math.round(state.time),
      gates: state.stats.gatesHit,
      gateTotal: state.course.gates.length,
      golden: state.stats.golden,
      maxCombo: state.stats.maxCombo
    });
    save.log = save.log.slice(0, 40);

    store(save);
    return {
      stars: stars,
      newStars: Math.max(0, stars - prevStars),
      totalStars: starsTotal,
      unlockedNow: unlockedNow,
      achievementsNow: achievementsNow
    };
  }

  VC.save = {
    load: load,
    store: store,
    remove: remove,
    defaultSave: defaultSave,
    recordResult: recordResult,
    starsFor: starsFor,
    totalStars: totalStars,
    KEY: KEY
  };
})();
