// node tools/test.js  — checks the dictionary, the checker, the task bank and the game rules.
globalThis.window = globalThis;
for (const f of ['data/words', 'supplement', 'checker', 'board', 'tasks', 'game']) require(`../js/${f}.js`);
const assert = require('assert');

(async () => {
  const { checker, tasks, createGame } = WB;
  await checker.load();
  const T = (type, kind, v) => ({ type, rule: kind === 'start' ? { start: v } : kind === 'end' ? { end: v } : kind === 'same' ? { start: v, same: true } : { start: v[0], end: v[1] } });
  const code = (word, task, used = []) => checker.check(word, task, used).code;

  const cases = [
    ['מחשב', T('noun', 'start', 'מ'), 'ok'],
    ['  מַחְשֵׁב ', T('noun', 'start', 'מ'), 'ok'],
    ['מחשבבג', T('noun', 'start', 'מ'), 'unknown'],
    ['כלב', T('noun', 'start', 'מ'), 'letters'],
    ['הכלב', T('noun', 'start', 'ה'), 'unknown'],
    ['hello', T('noun', 'start', 'מ'), 'hebrew'],
    ['שני כלבים', T('noun', 'start', 'ש'), 'spaces'],
    ['ירוק', T('adj', 'start', 'י'), 'ok'],
    ['שולחן', T('adj', 'start', 'ש'), 'type'],
    ['כתבתי', T('past', 'start', 'כ'), 'ok'],
    ['יכתוב', T('past', 'start', 'י'), 'type'],
    ['אכתוב', T('future', 'start', 'א'), 'ok'],
    ['כותבת', T('present', 'start', 'כ'), 'ok'],
    ['הליכה', T('gerund', 'both', 'הה'), 'ok'],
    ['שולחן', T('gerund', 'start', 'ש'), 'type'],
    ['לרקוד', T('infinitive', 'end', 'ד'), 'ok'],
    ['רקד', T('infinitive', 'end', 'ד'), 'type'],
    ['בית', T('noun', 'both', 'בת'), 'ok'],
    ['מים', T('noun', 'same', 'מ'), 'ok'],
    ['חלון', T('noun', 'end', 'נ'), 'ok'],
  ];
  let failed = 0;
  for (const [word, task, want] of cases) {
    const got = code(word, task);
    if (got !== want) { failed++; console.log('FAIL', word, task.type, 'want', want, 'got', got); }
  }
  const first = checker.check('מלך', T('noun', 'start', 'מ'), []);
  assert.strictEqual(code('מלך', T('noun', 'start', 'מ'), [first]), 'used');
  assert.strictEqual(code('מלכים', T('noun', 'start', 'מ'), [first]), 'family');
  assert.strictEqual(code('מחשב', T('noun', 'start', 'מ'), [first]), 'ok');

  // letter board
  const board = { type: 'noun', rule: { board: [...'שלומכבאהיתרד'] } };
  assert.strictEqual(code('שלום', board), 'ok', 'final forms count as regular letters');
  assert.strictEqual(code('חלום', board), 'letters');

  // clock: 50, 47, 44 ... 17, then 15 for good
  assert.deepStrictEqual([1, 2, 3, 4, 5, 12, 13, 14, 50].map(tasks.timeForLevel), [50, 47, 44, 41, 38, 17, 15, 15, 15]);

  for (let run = 0; run < 100; run++) {
    let prev = null;
    for (let level = 1; level <= 15; level++) {
      const t = tasks.pickTask(level, prev);
      assert(!prev || prev.board.join() !== t.board.join() || prev.type !== t.type, 'repeat');
      assert(WB.board.countAnswers(t.type, t.board) >= WB.board.MIN_ANSWERS, 'thin board');
      prev = t;
    }
  }

  // state machine with a fake clock
  let now = 0;
  const game = createGame(() => now);
  const solve = () => {
    const before = game.state.level;
    const found = [];
    WB.checker.forEach((e, w) => {
      if (game.state.level !== before || found.length >= 3) return;
      if (game.submit(w).ok) found.push(w);
    });
    assert.strictEqual(game.state.level, before + 1);
  };
  game.start();
  assert.strictEqual(game.state.status, 'playing');
  const deadline = game.state.deadline;
  now = 30000;
  game.submit('קקקקק');
  assert.strictEqual(game.state.deadline, deadline, 'submit must not reset the timer');
  solve();
  assert.strictEqual(game.state.status, 'ready', 'moves on by itself');
  assert.strictEqual(game.submit('מחשב').code, 'wait');
  now += 1999;
  assert(!game.tick());
  assert.strictEqual(game.remaining(), 47000, 'the new clock has not started');
  now += 1;
  game.tick();
  assert.strictEqual(game.state.status, 'playing');
  now += 46999;
  assert(!game.tick());
  now += 1;
  assert(game.tick());
  assert.strictEqual(game.submit('מחשב').code, 'over');
  game.start();
  assert.strictEqual(game.state.level, 1);
  game.quit();
  now += 100000;
  assert(!game.tick(), 'nothing runs after leaving');

  assert.strictEqual(failed, 0, failed + ' checker cases failed');
  console.log('all tests passed');
})();
