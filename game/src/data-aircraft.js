// VERMILION CANYON GP — aircraft roster (6 unlockable prop planes).
// cruise = comfortable racing speed (m/s), turn = max heading rate
// (rad/s at full deflection), stall = speed (m/s) below which the wing
// lets go. The starter Sparrow is the reference airframe the courses are
// tuned around: cruise 62, turn 0.55, stall 28. Later unlocks trade
// speed, agility and stall margin against each other — none is strictly
// best on every contract. unlockStars = total stars needed to own it.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  VC.data = VC.data || {};

  VC.data.AIRCRAFT = [
    { id: 'sparrow', name: 'Sparrow Mk I', unlockStars: 0,
      cruise: 62, turn: 0.55, stall: 28, color: '#e8b34b',
      desc: 'The canyon workhorse. Honest, forgiving, and already paid for.' },
    { id: 'kestrel', name: 'Kestrel', unlockStars: 3,
      cruise: 66, turn: 0.58, stall: 29, color: '#d96f32',
      desc: 'A touch quicker on the straights and keener in the turns.' },
    { id: 'coyote', name: 'Coyote', unlockStars: 8,
      cruise: 70, turn: 0.52, stall: 30, color: '#b8452e',
      desc: 'Fast and planted. Wide legs love it; tight slots demand planning.' },
    { id: 'falcon', name: 'Falcon', unlockStars: 15,
      cruise: 74, turn: 0.60, stall: 32, color: '#7a4a8c',
      desc: 'A racer through and through. Respect the higher stall speed.' },
    { id: 'condor', name: 'Condor', unlockStars: 24,
      cruise: 68, turn: 0.48, stall: 24, color: '#3e7d74',
      desc: 'Broad wings, gentle stall. Floats onto the strip like a rumour.' },
    { id: 'vermilion-ace', name: 'Vermilion Ace', unlockStars: 36,
      cruise: 78, turn: 0.62, stall: 33, color: '#c22f4e',
      desc: 'The crown airframe. Everything is faster, including your mistakes.' }
  ];

  // Convenience lookup used by save/main; falls back to the starter.
  VC.data.aircraftById = function (id) {
    var list = VC.data.AIRCRAFT;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[0];
  };
})();
