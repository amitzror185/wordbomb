// The letter board, shared by single player (browser) and online mode (server). No DOM.
(function () {
  const WB = (globalThis.WB = globalThis.WB || {});
  const checker = WB.checker;

  const LETTERS = [...'אבגדהוזחטיכלמנסעפצקרשת'];
  const base = checker.base;

  // roughly how common each letter is, so boards stay playable
  const WEIGHT = { א: 6, ב: 7, ג: 3, ד: 4, ה: 10, ו: 11, ז: 2, ח: 4, ט: 2, י: 11, כ: 4, ל: 8, מ: 9, נ: 6, ס: 3, ע: 4, פ: 3, צ: 2, ק: 4, ר: 8, ש: 6, ת: 8 };

  // letters a type cannot do without, e.g. every infinitive starts with ל
  const REQUIRED = { noun: [], adj: [], past: [], present: ['מ'], future: ['ת', 'י'], gerund: ['ה', 'י'], infinitive: ['ל'] };
  const TYPES = Object.keys(REQUIRED);
  const BOARD_SIZE = 12;
  const MIN_ANSWERS = 250;

  const bit = (ch) => 1 << LETTERS.indexOf(base(ch));
  const maskOf = (word) => [...word].reduce((m, ch) => (ch === "'" ? m : m | bit(ch)), 0);

  let index; // type -> [letter mask, word family]
  function buildIndex() {
    if (index) return;
    index = Object.fromEntries(TYPES.map((t) => [t, []]));
    checker.forEach((e, w) => {
      if (w.length < 2) return;
      const mask = maskOf(w);
      for (const type of TYPES) {
        const fam = e.fams.find((f) => f[1] & checker.TYPE_FLAG[type]);
        if (fam) index[type].push([mask, fam[0]]);
      }
    });
  }

  /** Number of different word families that can be written on this board. */
  function countAnswers(type, board) {
    buildIndex();
    const allowed = board.reduce((m, ch) => m | bit(ch), 0);
    const seen = new Set();
    for (const [mask, fam] of index[type]) if ((mask & ~allowed) === 0) seen.add(fam);
    return seen.size;
  }

  function draw(required, random) {
    const chosen = new Set(required);
    while (chosen.size < BOARD_SIZE) {
      const rest = LETTERS.filter((l) => !chosen.has(l));
      let r = random() * rest.reduce((s, l) => s + WEIGHT[l], 0);
      chosen.add(rest.find((l) => (r -= WEIGHT[l]) <= 0) || rest[rest.length - 1]);
    }
    return LETTERS.filter((l) => chosen.has(l));
  }

  /**
   * previous: the last task's { type, board }; the new one differs in both.
   * types: the task types allowed now (a single type may repeat, with a new board).
   */
  function makeBoard(previous, random = Math.random, types = TYPES) {
    const others = types.filter((t) => t !== previous?.type);
    const options = others.length ? others : types;
    const type = options[Math.floor(random() * options.length)];
    const before = previous?.board?.join('');
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const board = draw(REQUIRED[type], random);
      if (board.join('') === before) continue;
      const answers = countAnswers(type, board);
      if (answers >= MIN_ANSWERS) return { type, board, answers };
      if (!best || answers > best.answers) best = { type, board, answers };
    }
    return best;
  }

  WB.board = { makeBoard, countAnswers, buildIndex, blockedLetters: checker.blockedLetters, TYPES, LETTERS, MIN_ANSWERS };
})();
