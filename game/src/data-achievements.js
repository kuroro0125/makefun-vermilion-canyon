// VERMILION CANYON GP — achievements (16). Definitions only; the unlock
// checks live in save.js (recordResult), keyed by these ids so the log
// screen and the checker can never drift apart on names/descriptions.
(function () {
  'use strict';
  var VC = (window.VC = window.VC || {});
  VC.data = VC.data || {};

  VC.data.ACHIEVEMENTS = [
    { id: 'first-flight', name: 'Wheels Up',
      desc: 'Finish any contract flight, landed or otherwise.' },
    { id: 'first-landing', name: 'Back on the Mesa',
      desc: 'Land on the strip for the first time.' },
    { id: 'greased', name: 'Greased It',
      desc: 'Earn a GREASED landing grade.' },
    { id: 'golden-touch', name: 'Golden Touch',
      desc: 'Thread the golden ring.' },
    { id: 'clean-sheet', name: 'Clean Sheet',
      desc: 'Clear every ring on a contract with no misses.' },
    { id: 'combo-8', name: 'Streak of Eight',
      desc: 'Reach a combo of 8 rings in a row.' },
    { id: 'combo-14', name: 'Unbroken Line',
      desc: 'Reach a combo of 14 rings in a row.' },
    { id: 'beat-par', name: 'Against the Clock',
      desc: 'Land inside par time on any contract.' },
    { id: 'three-stars', name: 'Full Marks',
      desc: 'Earn 3 stars on a single contract.' },
    { id: 'chapter-1', name: 'Dawn Patrol Graduate',
      desc: 'Earn at least 1 star on every Chapter 1 contract.' },
    { id: 'chapter-4', name: 'Crown Contender',
      desc: 'Earn at least 1 star on every Chapter 4 contract.' },
    { id: 'thermal-rider', name: 'Thermal Rider',
      desc: 'Ride thermals on 5 separate flights.' },
    { id: 'stall-survivor', name: 'Mush and Recover',
      desc: 'Stall the wing and still land the plane.' },
    { id: 'fuel-miser', name: 'Fuel Miser',
      desc: 'Land with more than a third of your fuel remaining.' },
    { id: 'century-gates', name: 'Century of Rings',
      desc: 'Thread 100 rings across your whole career.' },
    { id: 'ace', name: 'Vermilion Ace',
      desc: 'Own the Vermilion Ace airframe (36 total stars).' }
  ];

  VC.data.achievementById = function (id) {
    var list = VC.data.ACHIEVEMENTS;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  };
})();
