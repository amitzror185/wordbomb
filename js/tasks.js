// Task types, difficulty tiers and the single-player clock. The letters come from board.js. No DOM.
(function () {
  const WB = (globalThis.WB = globalThis.WB || {});

  const TYPE_NAMES = {
    noun: 'שם עצם',
    adj: 'שם תואר',
    past: 'פועל בזמן עבר',
    present: 'פועל בזמן הווה',
    future: 'פועל בזמן עתיד',
    gerund: 'שם פעולה',
    infinitive: 'שם פועל',
  };

  // which kinds of words can be asked for, from each level on
  const TIERS = [
    { from: 1, types: ['noun'] },
    { from: 2, types: ['noun', 'adj'] },
    { from: 4, types: ['past', 'present', 'infinitive', 'adj'] },
    { from: 7, types: ['noun', 'adj', 'past', 'present', 'future', 'gerund', 'infinitive'] },
  ];

  const START_SECONDS = 50;
  const STEP_SECONDS = 3;
  const MIN_SECONDS = 15;
  const timeForLevel = (level) => Math.max(MIN_SECONDS, START_SECONDS - STEP_SECONDS * (level - 1));

  /** previous: the last level's task, so type and board change. */
  function pickTask(level, previous, random = Math.random) {
    const tier = [...TIERS].reverse().find((t) => level >= t.from);
    const { type, board } = WB.board.makeBoard(previous, random, tier.types);
    return { type, board, rule: { board }, typeName: TYPE_NAMES[type] };
  }

  WB.tasks = { TIERS, TYPE_NAMES, pickTask, timeForLevel };
})();
