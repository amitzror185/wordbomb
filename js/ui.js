// Rendering and input. All rules live in game.js / checker.js.
(function () {
  const WB = globalThis.WB;
  const $ = (id) => document.getElementById(id);
  const game = WB.createGame();
  const pending = new Set(); // words waiting for the AI backup
  let aiAvailable = false;
  let loop = 0;

  const PLANETS = [
    ['כוכב הג׳ונגל', '#7cf2b0', '#178a78', '#07333f'],
    ['כוכב הלבה', '#ffb15e', '#c8361f', '#3d0a16'],
    ['כוכב הקרח', '#e6fbff', '#4aa8e0', '#12306b'],
    ['כוכב החולות', '#ffe59a', '#c98a2b', '#4f2a0c'],
    ['כוכב הסוכריות', '#ffc2e6', '#d9479f', '#4a1152'],
    ['כוכב הקריסטלים', '#d4b8ff', '#7446d9', '#1f0f57'],
    ['כוכב האוקיינוס', '#7ee8ff', '#1466c4', '#06184a'],
    ['כוכב הרעלים', '#e4ff6e', '#5f9e16', '#173305'],
  ];

  function show(name) {
    document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === 'screen-' + name));
  }

  function feedback(text, kind) {
    const el = $('feedback');
    el.textContent = text;
    el.className = 'feedback ' + (kind || '');
  }

  function renderSlots() {
    const { answers } = game.state;
    [...$('slots').children].forEach((li, i) => {
      li.textContent = answers[i]?.word || '';
      li.classList.toggle('full', !!answers[i]);
    });
    $('count').textContent = `${answers.length}/${WB.WORDS_PER_LEVEL}`;
  }

  function renderLevel() {
    const s = game.state;
    const [name, c1, c2, c3] = PLANETS[(s.level - 1) % PLANETS.length];
    const planet = $('planet');
    planet.style.setProperty('--c1', c1);
    planet.style.setProperty('--c2', c2);
    planet.style.setProperty('--c3', c3);
    $('hud-planet').textContent = name;
    $('hud-level').textContent = s.level;
    $('hud-stars').textContent = s.stars;
    $('task-type').textContent = s.task.typeName;
    $('task-rule').textContent = s.task.ruleText;
    $('word').value = '';
    pending.clear();
    feedback('');
    renderSlots();
    show('game');
    renderTimer();
    $('word').focus();
    clearInterval(loop);
    loop = setInterval(update, 100);
  }

  function renderTimer() {
    const ms = game.remaining();
    const sec = Math.ceil(ms / 1000);
    $('timer').textContent = sec;
    $('timer').classList.toggle('danger', sec <= 10);
    $('timebar').style.transform = `scaleX(${ms / game.state.duration})`;
  }

  function update() {
    if (game.state.status !== 'playing') return;
    renderTimer();
    if (game.tick()) endLevel();
  }

  function endLevel() {
    clearInterval(loop);
    const s = game.state;
    $('word').blur();
    if (s.status === 'won') {
      $('won-sub').textContent = `כוכב מספר ${s.stars} הושלם`;
      $('won-words').replaceChildren(...s.answers.map((a) => {
        const li = document.createElement('li');
        li.textContent = a.word;
        return li;
      }));
      show('won');
      $('btn-next').focus({ preventScroll: true });
    } else {
      $('lost-task').textContent = `המשימה הייתה: ${s.task.typeName} ${s.task.ruleText} (${s.answers.length}/3)`;
      $('lost-stars').textContent = s.stars;
      $('lost-best').textContent = s.best;
      $('new-best').hidden = !s.newBest;
      show('lost');
    }
  }

  function afterAccept(word) {
    renderSlots();
    feedback(`"${word}" התקבלה!`, 'good');
    if (game.state.status === 'won') endLevel();
  }

  const MESSAGES = {
    hebrew: () => 'כתבו באותיות עבריות בלבד',
    short: () => 'מילה צריכה לפחות שתי אותיות',
    spaces: () => 'כתבו מילה אחת, בלי רווחים',
    used: (w) => `כבר כתבתם את "${w}"`,
    family: (w) => `"${w}" היא צורה אחרת של מילה שכבר כתבתם`,
    letters: (w) => `"${w}" לא עומדת בתנאי האותיות`,
    unknown: (w) => `"${w}" לא נמצאה במילון`,
    type: (w) => `"${w}" לא מוכרת כ${game.state.task.typeName}`,
  };

  function reject(text) {
    feedback(text, 'bad');
    const input = $('word');
    input.classList.remove('shake');
    void input.offsetWidth; // restart the animation
    input.classList.add('shake');
    input.select();
  }

  async function askBackup(word) {
    const token = game.state.token;
    const { task } = game.state;
    pending.add(word);
    $('word').value = '';
    feedback(`בודק את "${word}" עם Claude… אפשר להמשיך להקליד`, 'wait');
    let valid = false, failed = null;
    try {
      valid = await WB.ai.judge(word, task.typeName);
    } catch (err) {
      failed = err;
    }
    if (token !== game.state.token || game.state.status !== 'playing') return;
    pending.delete(word);
    if (failed) {
      if (failed.code === 'not_granted') $('ai-toggle').checked = false;
      feedback(`לא הצלחתי לבדוק את "${word}" עם Claude`, 'bad');
    } else if (valid && game.acceptFromBackup(word, token)) afterAccept(word);
    else if (game.state.status === 'lost') endLevel();
    else feedback(`"${word}" לא אושרה`, 'bad');
  }

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (game.state.status !== 'playing') return;
    const raw = $('word').value;
    if (pending.has(WB.checker.normalize(raw))) return feedback('המילה כבר בבדיקה', 'wait');
    const res = game.submit(raw);
    if (res.ok) {
      $('word').value = '';
      afterAccept(res.word);
    } else if (res.code === 'over') endLevel();
    else if (res.code === 'empty') return;
    else if (res.unclear && aiAvailable && $('ai-toggle').checked) askBackup(res.word);
    else reject(MESSAGES[res.code](res.word));
  });

  // keep the phone keyboard open when tapping "send"
  $('btn-send').addEventListener('pointerdown', (e) => e.preventDefault());

  async function startGame() {
    const btn = $('btn-start');
    if (aiAvailable && $('ai-toggle').checked) {
      btn.disabled = true;
      btn.textContent = 'מתחבר ל-Claude…';
      try {
        await WB.ai.warmUp();
      } catch {
        $('ai-toggle').checked = false;
      }
      btn.disabled = false;
      btn.textContent = 'התחל משחק';
    }
    game.start();
    renderLevel();
  }

  $('btn-start').addEventListener('click', startGame);
  $('btn-retry').addEventListener('click', () => { game.start(); renderLevel(); });
  $('btn-next').addEventListener('click', () => { game.next(); renderLevel(); });
  document.addEventListener('visibilitychange', update);

  // follow the visible height, so the on-screen keyboard does not hide the bomb
  if (window.visualViewport) {
    const fit = () => {
      document.documentElement.style.setProperty('--vh', window.visualViewport.height + 'px');
      window.scrollTo(0, 0);
    };
    window.visualViewport.addEventListener('resize', fit);
    fit();
  }

  if (game.state.best) $('start-best').textContent = `השיא שלך: ${game.state.best} כוכבים ⭐`;

  WB.checker.load().then(() => {
    $('btn-start').disabled = false;
    $('btn-start').textContent = 'התחל משחק';
  }).catch(() => {
    $('btn-start').textContent = 'הדפדפן ישן מדי — עדכנו אותו';
  });
  WB.ai.init().then((ok) => {
    aiAvailable = ok;
    $('ai-option').hidden = !ok;
  });

  WB.game = game;
})();
