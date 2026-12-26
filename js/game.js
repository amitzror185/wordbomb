// Game rules and state. No DOM: the UI calls these methods and renders the state.
(function () {
  const WB = (globalThis.WB = globalThis.WB || {});

  const WORDS_PER_LEVEL = 3;
  const BEST_KEY = 'wordbomb.best';

  function readBest() {
    try {
      return Number(localStorage.getItem(BEST_KEY)) || 0;
    } catch {
      return 0;
    }
  }
  function writeBest(n) {
    try {
      localStorage.setItem(BEST_KEY, String(n));
    } catch {
      /* private mode: the record lasts for this visit only */
    }
  }

  function createGame(now = () => performance.now()) {
    const s = {
      status: 'idle', // idle | playing | won | lost
      level: 0,
      stars: 0,
      best: readBest(),
      newBest: false,
      task: null,
      history: [],
      answers: [], // { word, families }
      deadline: 0,
      duration: 0,
      token: 0, // changes every level, so late AI answers are ignored
    };

    function startLevel(level) {
      s.level = level;
      s.task = WB.tasks.pickTask(level, s.history);
      s.history.push(s.task);
      s.answers = [];
      s.duration = WB.tasks.timeForLevel(level) * 1000;
      s.deadline = now() + s.duration; // the only place the timer is ever set
      s.token++;
      s.status = 'playing';
    }

    const remaining = () => Math.max(0, s.deadline - now());

    /** Returns true if the bomb has just exploded. */
    function tick() {
      if (s.status !== 'playing' || remaining() > 0) return false;
      s.status = 'lost';
      return true;
    }

    function accept(word, families) {
      s.answers.push({ word, families });
      if (s.answers.length < WORDS_PER_LEVEL) return;
      s.status = 'won';
      s.stars++;
      if (s.stars > s.best) {
        s.best = s.stars;
        s.newBest = true;
        writeBest(s.best);
      }
    }

    function submit(raw) {
      tick();
      if (s.status !== 'playing') return { ok: false, code: 'over' };
      const res = WB.checker.check(raw, s.task, s.answers);
      if (res.ok) accept(res.word, res.families);
      return res;
    }

    /** A word the AI backup approved. Letter and duplicate rules are still enforced here. */
    function acceptFromBackup(word, token) {
      tick();
      if (s.status !== 'playing' || token !== s.token) return false;
      if (s.answers.some((a) => a.word === word) || !WB.checker.fitsLetters(word, s.task.rule)) return false;
      accept(word, []);
      return true;
    }

    return {
      state: s,
      remaining,
      tick,
      submit,
      acceptFromBackup,
      start() {
        s.stars = 0;
        s.history = [];
        s.newBest = false;
        startLevel(1);
      },
      next() {
        if (s.status === 'won') startLevel(s.level + 1);
      },
    };
  }

  WB.createGame = createGame;
  WB.WORDS_PER_LEVEL = WORDS_PER_LEVEL;
})();
