// node tools/test.js  — checks the dictionary, the checker, the task bank and the game rules.
globalThis.window = globalThis;
for (const f of ['data/words', 'supplement', 'checker', 'tasks', 'game']) require(`../js/${f}.js`);
const assert = require('assert');

(async () => {
  const { checker, tasks, createGame } = WB;
  await checker.load();
  const T = tasks.makeTask;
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
    if (got !== want) { failed++; console.log('FAIL', word, task.key, 'want', want, 'got', got); }
  }
  const first = checker.check('מלך', T('noun', 'start', 'מ'), []);
  assert.strictEqual(code('מלך', T('noun', 'start', 'מ'), [first]), 'used');
  assert.strictEqual(code('מלכים', T('noun', 'start', 'מ'), [first]), 'family');
  assert.strictEqual(code('מחשב', T('noun', 'start', 'מ'), [first]), 'ok');

  const thin = tasks.allTasks().map((t) => [t.key, checker.countSolutions(t)]).filter(([, n]) => n < 25);
  console.log('tasks:', tasks.allTasks().length, 'thin:', JSON.stringify(thin));

  // no repeats in nearby levels; time never grows
  for (let run = 0; run < 500; run++) {
    const hist = [];
    for (let level = 1; level <= 30; level++) {
      const t = tasks.pickTask(level, hist);
      assert(!hist.slice(-4).some((h) => h.key === t.key), 'repeat');
      hist.push(t);
      if (level > 1) assert(tasks.timeForLevel(level) <= tasks.timeForLevel(level - 1));
    }
  }

  // timer and state machine with a fake clock
  let now = 0;
  const game = createGame(() => now);
  game.start();
  const deadline = game.state.deadline;
  now = 30000;
  game.submit('קקקקק');
  assert.strictEqual(game.state.deadline, deadline, 'submit must not reset the timer');
  now = 60000;
  assert(game.tick());
  assert.strictEqual(game.state.status, 'lost');
  assert.strictEqual(game.submit('מחשב').code, 'over');

  assert.strictEqual(failed, 0, failed + ' checker cases failed');
  console.log('all tests passed');
})();
