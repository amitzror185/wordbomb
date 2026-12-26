// Task bank, difficulty curve and task picking. No DOM.
// To add a task: add a letter to a row below, then run tools/test.js to make sure it is solvable.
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

  const FINAL_FORM = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };

  // rows: [type, 'start' | 'end' | 'same' | 'both', values]
  const TIERS = [
    { from: 1, rows: [['noun', 'start', 'מ ב ש כ ס ח ק א ת פ']] },
    { from: 3, rows: [
      ['noun', 'start', 'ג ד ר ע צ ה נ'],
      ['adj', 'start', 'מ ש ק ח א ג ר'],
      ['noun', 'end', 'ה ת ר'],
    ] },
    { from: 5, rows: [
      ['past', 'start', 'ש ח ב א ק פ ה'],
      ['present', 'start', 'מ נ ח ש'],
      ['gerund', 'start', 'ה ש ח ק'],
      ['infinitive', 'end', 'ר ת ל ב'],
      ['future', 'end', 'ר ה ל'],
      ['adj', 'end', 'ה ת י'],
    ] },
    { from: 8, rows: [
      ['noun', 'same', 'מ ת'],
      ['adj', 'same', 'מ ת'],
      ['past', 'same', 'נ ה ת'],
      ['present', 'same', 'מ'],
      ['gerund', 'same', 'ה'],
      ['noun', 'end', 'ד ק ל ב'],
      ['past', 'start', 'כ ג ד צ ע'],
      ['infinitive', 'end', 'ק ש מ ע'],
    ] },
    { from: 11, rows: [
      ['noun', 'both', 'בת מת מה מר שה קה סר כת חה אה'],
      ['adj', 'both', 'מה מת מר שה קה חה אי'],
      ['past', 'both', 'הת הה שר שה נה חה פה'],
      ['present', 'both', 'מת מה מר מל נה'],
      ['gerund', 'both', 'הה הת'],
      ['infinitive', 'both', 'לר לת לב לש'],
    ] },
  ];

  function makeTask(type, kind, value) {
    const rule = {};
    let text;
    const end = (l) => (FINAL_FORM[l] ? `${l}' (${FINAL_FORM[l]} בסוף מילה)` : `${l}'`);
    if (kind === 'start') {
      rule.start = value;
      text = `שמתחיל באות ${value}'`;
    } else if (kind === 'end') {
      rule.end = value;
      text = `שמסתיים באות ${end(value)}`;
    } else if (kind === 'same') {
      rule.same = true;
      rule.start = value;
      text = `שמתחיל ומסתיים באות ${end(value)}`;
    } else {
      [rule.start, rule.end] = value;
      text = `שמתחיל באות ${value[0]}' ומסתיים באות ${end(value[1])}`;
    }
    return { key: `${type}:${kind}:${value}`, type, kind, rule, typeName: TYPE_NAMES[type], ruleText: text };
  }

  const tasksOfTier = (tier) => tier.rows.flatMap(([type, kind, values]) => values.split(' ').map((v) => makeTask(type, kind, v)));
  const allTasks = () => TIERS.flatMap(tasksOfTier);

  // seconds per level; the last value is the floor
  const TIMES = [60, 60, 55, 55, 55, 52, 52, 50, 48, 46, 45, 43, 42, 40, 38, 36, 35, 34, 32, 30];
  const timeForLevel = (level) => TIMES[Math.min(level, TIMES.length) - 1];

  /** history: previously played tasks, newest last. */
  function pickTask(level, history, random = Math.random) {
    const tier = [...TIERS].reverse().find((t) => level >= t.from);
    const rows = tier.rows.map(([type, kind, values]) => values.split(' ').map((v) => makeTask(type, kind, v)));
    const recent = history.slice(-4);
    const last = recent[recent.length - 1];
    const fresh = (t) => !recent.some((r) => r.key === t.key);
    const differs = (t) => !last || (t.type !== last.type || tier.rows.length === 1) && t.rule.start !== last.rule.start;
    let pool = rows.map((r) => r.filter((t) => fresh(t) && differs(t))).filter((r) => r.length);
    if (!pool.length) pool = rows.map((r) => r.filter(fresh)).filter((r) => r.length);
    // pick a kind of task first, then a letter, so long rows do not dominate
    const row = pool[Math.floor(random() * pool.length)];
    return row[Math.floor(random() * row.length)];
  }

  WB.tasks = { TIERS, TYPE_NAMES, allTasks, makeTask, pickTask, timeForLevel };
})();
