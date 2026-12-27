// Online mode: renders what the server says. Nothing here decides the outcome of a match.
(function () {
  const $ = (id) => document.getElementById(id);
  const LETTERS = [...'אבגדהוזחטיכלמנסעפצקרשת'];
  const SESSION = 'wordbomb.online'; // per tab, survives refresh

  let ws, state = null, session = null, deadline = 0, countdownEnd = 0, retry = 0, overTimer = 0, sentTurn = 0;
  let queued = null; // a create/join pressed before the connection was open

  const store = {
    get(area, key) { try { return window[area].getItem(key); } catch { return null; } },
    set(area, key, v) { try { v === null ? window[area].removeItem(key) : window[area].setItem(key, v); } catch { /* private mode */ } },
  };
  session = JSON.parse(store.get('sessionStorage', SESSION) || 'null');

  function show(name) {
    document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === 'screen-' + name));
  }
  const isShown = (name) => $('screen-' + name).classList.contains('active');
  const send = (msg) => ws?.readyState === WebSocket.OPEN && (ws.send(JSON.stringify(msg)), true);

  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => {
      retry = 0;
      $('net').textContent = '';
      sentTurn = 0;
      if (queued) send(queued);
      else if (session) send({ t: 'resume', ...session });
      queued = null;
    };
    ws.onmessage = (e) => onMessage(JSON.parse(e.data));
    ws.onclose = (e) => {
      if (e.code === 4000) return ($('net').textContent = 'המשחק נפתח בחלון אחר');
      $('net').textContent = 'אין חיבור לשרת, מתחברים מחדש…';
      setTimeout(connect, Math.min(5000, 500 * 2 ** retry++));
    };
  }

  function goHome(error) {
    session = null;
    state = null;
    clearTimeout(overTimer);
    $('countdown').hidden = true;
    store.set('sessionStorage', SESSION, null);
    $('home-error').textContent = error || '';
    history.replaceState(null, '', location.pathname);
    show('home');
  }

  const ERRORS = {
    name: 'כתבו קודם את השם שלכם',
    noroom: 'לא נמצא חדר עם הקוד הזה',
    full: 'החדר כבר מלא',
    busy: 'השרת עמוס, נסו שוב בעוד כמה דקות',
    gone: 'החדר כבר לא קיים',
  };
  const REJECT = {
    empty: () => '',
    hebrew: () => 'כתבו באותיות עבריות בלבד',
    short: () => 'מילה צריכה לפחות שתי אותיות',
    spaces: () => 'כתבו מילה אחת, בלי רווחים',
    board: (m) => `אותיות חסומות: ${m.letters.join(', ')}`,
    used: (m) => `"${m.word}" כבר נכתבה במשחק`,
    family: (m) => `"${m.word}" היא צורה אחרת של מילה שכבר נכתבה`,
    unknown: (m) => `"${m.word}" לא נמצאה במילון`,
    type: (m) => `"${m.word}" לא מוכרת כ${state.typeName}`,
    turn: () => 'זה לא התור שלך',
    over: () => 'המשחק הסתיים',
    wait: () => 'רגע, הסיבוב עוד לא התחיל',
  };

  function feedback(text, kind) {
    $('m-feedback').textContent = text;
    $('m-feedback').className = 'feedback ' + (kind || '');
  }

  function onMessage(msg) {
    if (msg.t === 'joined') {
      session = { code: msg.code, token: msg.token };
      store.set('sessionStorage', SESSION, JSON.stringify(session));
      $('home-error').textContent = '';
    } else if (msg.t === 'error') {
      if (msg.code === 'gone') goHome(state ? ERRORS.gone : '');
      else $('home-error').textContent = ERRORS[msg.code] || '';
    } else if (msg.t === 'rejected') {
      sentTurn = 0;
      feedback(REJECT[msg.code]?.(msg) || '', 'bad');
      const input = $('m-word');
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
      input.select();
    } else if (msg.t === 'state') render(msg.state, msg.event);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function connectionLabel(p) {
    const node = el('span', 'conn' + (p.connected ? '' : ' off'));
    node.append(el('i', 'dot'), p.connected ? 'מחובר' : p.left ? 'עזב' : 'מנותק');
    return node;
  }

  function renderLobby() {
    $('room-code').textContent = state.code;
    $('invite').textContent = `${location.origin}${location.pathname}?room=${state.code}`;
    $('lobby-players').replaceChildren(...state.players.map((p, i) => {
      const li = el('li');
      li.style.setProperty('--c', `var(--p${i})`);
      if (!p) {
        li.append(el('span', 'muted', 'מחכים לשחקן שני…'));
        return li;
      }
      li.append(el('b', '', p.name + (i === state.you ? ' (אתם)' : '')), el('span', '', p.ready ? '✓ מוכן' : 'עוד לא מוכן'), connectionLabel(p));
      return li;
    }));
    const me = state.players[state.you];
    $('btn-ready').textContent = me.ready ? 'בטל מוכנות' : 'אני מוכן';
    show('lobby');
  }

  const hearts = (n) => '❤️'.repeat(n) + '🖤'.repeat(3 - n);
  function heartsNode(n) {
    const node = el('span', 'hearts', hearts(n));
    node.dir = 'ltr';
    node.setAttribute('aria-label', `${n} לבבות`);
    return node;
  }

  function buildSide(i) {
    const p = state.players[i];
    const side = $('side' + i);
    const mini = el('div', 'mini');
    mini.innerHTML = '<div class="fuse" aria-hidden="true"><i></i></div><div class="body"><div class="clock"></div></div>';
    side.replaceChildren(el('span', 'who', p.name + (i === state.you ? ' (אתם)' : '')), heartsNode(p.lives), connectionLabel(p), mini);
    side.classList.toggle('active', state.status === 'playing' && state.turn === i);
    side.classList.toggle('boomed', (state.status === 'over' && state.result.reason === 'hearts' && state.result.loser === i) || (state.status === 'countdown' && state.hit === i));
    setClock(i, p.clock);
  }

  function setClock(i, ms) {
    const clock = $('side' + i).querySelector('.clock');
    if (!clock) return;
    clock.textContent = Math.ceil(ms / 1000);
    clock.classList.toggle('danger', ms <= 8000);
  }

  function renderMatch(event) {
    const playing = state.status === 'playing';
    const counting = state.status === 'countdown';
    const mine = playing && state.turn === state.you;
    buildSide(0);
    buildSide(1);
    $('turn-banner').textContent = counting ? 'מתכוננים…' : !playing ? 'בום!' : mine ? 'התור שלך!' : `התור של ${state.players[state.turn].name}`;
    $('turn-banner').style.color = `var(--p${state.turn})`;
    $('m-type').textContent = state.typeName;
    $('board').replaceChildren(...LETTERS.map((l) => el('span', state.board.includes(l) ? 'on' : 'blocked', l)));
    const list = $('history');
    list.replaceChildren(...state.history.map((h) => el('li', 'by' + h.player, h.word)));
    list.scrollTop = list.scrollHeight;

    // readOnly rather than disabled, so a phone keeps its keyboard open between turns
    const input = $('m-word');
    input.readOnly = !mine;
    input.placeholder = mine ? 'הקלידו מילה…' : counting ? 'מתכוננים…' : 'ממתינים ליריב…';
    $('m-send').disabled = !mine;

    if (event?.kind === 'start') { input.value = ''; feedback(''); }
    if (event?.kind === 'word') {
      $('side' + event.player).classList.add('flash');
      const own = event.player === state.you;
      feedback(own ? `"${event.word}" התקבלה!` : `${state.players[event.player].name}: "${event.word}"`, 'good');
      if (own) input.value = '';
    }
    if (counting) {
      input.value = '';
      feedback('');
      const who = state.hit === state.you ? 'איבדתם לב! התור נשאר אצלכם' : `${state.players[state.hit].name} איבד/ה לב. התור נשאר אצלו/ה`;
      $('countdown-text').textContent = who;
      tickCountdown();
    }
    $('countdown').hidden = !counting;
    show('match');
    if (mine || (counting && state.turn === state.you)) input.focus({ preventScroll: true });
  }

  function renderOver() {
    const { result, players, you } = state;
    const winner = players[result.winner];
    const loser = players[result.loser];
    $('over-title').textContent = result.winner === you ? 'ניצחתם!' : 'הפסדתם';
    $('over-winner').textContent = winner.name;
    $('over-loser').textContent = loser.name;
    const why = result.reason === 'left' ? `${loser.name} עזב את המשחק` : `ל${loser.name} נגמרו הלבבות`;
    $('over-winner-hearts').textContent = hearts(winner.lives);
    $('over-loser-hearts').textContent = hearts(loser.lives);
    $('over-detail').textContent = `${why} · הושלמו ${result.turns} תורות`;
    const other = players[1 - you];
    const me = players[you];
    $('btn-rematch').disabled = other.left || me.ready;
    $('btn-rematch').textContent = me.ready ? 'מחכים ליריב…' : 'משחק חוזר';
    $('rematch-note').textContent = other.left ? `${other.name} יצא מהחדר` : other.ready ? `${other.name} רוצה משחק חוזר!` : other.connected ? '' : `${other.name} מנותק`;
    show('over');
  }

  function render(next, event) {
    const previous = state;
    state = next;
    deadline = performance.now() + (state.status === 'playing' ? state.players[state.turn].clock : 0);
    if (state.turnNo !== previous?.turnNo) sentTurn = 0;
    countdownEnd = performance.now() + (state.countdown || 0);
    clearTimeout(overTimer);
    if (state.status !== 'countdown') $('countdown').hidden = true;
    if (state.status === 'lobby') renderLobby();
    else if (state.status === 'playing' || state.status === 'countdown') renderMatch(event);
    else if (isShown('match') && previous && previous.status !== 'over') {
      renderMatch(event); // show the explosion before the result
      $('m-word').blur();
      overTimer = setTimeout(renderOver, 1600);
    } else renderOver();
  }

  function tickCountdown() {
    $('countdown-num').textContent = Math.max(1, Math.ceil((countdownEnd - performance.now()) / 1000));
  }

  setInterval(() => {
    if (state?.status === 'countdown') tickCountdown();
    if (state?.status === 'playing') setClock(state.turn, Math.max(0, deadline - performance.now()));
  }, 100);

  function withName(msg) {
    const name = $('name').value.trim();
    if (!name) {
      $('home-error').textContent = ERRORS.name;
      return $('name').focus();
    }
    store.set('localStorage', 'wordbomb.name', name);
    if (!send({ ...msg, name })) queued = { ...msg, name }; // sent as soon as the server answers
  }

  $('btn-create').addEventListener('click', () => withName({ t: 'create' }));
  $('join-form').addEventListener('submit', (e) => {
    e.preventDefault();
    withName({ t: 'join', code: $('code').value.replace(/\D/g, '') });
  });
  $('btn-ready').addEventListener('click', () => send({ t: 'ready', ready: !state.players[state.you].ready }));
  $('btn-rematch').addEventListener('click', () => send({ t: 'ready', ready: true }));
  $('btn-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('invite').textContent);
      $('btn-copy').textContent = 'הועתק ✓';
    } catch {
      $('btn-copy').textContent = 'סמנו את הקישור והעתיקו';
    }
    setTimeout(() => ($('btn-copy').textContent = 'העתק קישור לחבר'), 2000);
  });
  document.querySelectorAll('.btn-home').forEach((b) => b.addEventListener('click', () => {
    send({ t: 'leave' });
    goHome();
  }));
  $('m-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (state?.status !== 'playing' || state.turn !== state.you || sentTurn === state.turnNo) return;
    const word = $('m-word').value;
    if (!word.trim()) return;
    if (send({ t: 'submit', word, turnNo: state.turnNo })) sentTurn = state.turnNo; // one send per turn at a time
    else feedback('אין חיבור, נסו שוב', 'bad');
  });
  $('m-send').addEventListener('pointerdown', (e) => e.preventDefault());

  if (window.visualViewport) {
    const fit = () => {
      document.documentElement.style.setProperty('--vh', window.visualViewport.height + 'px');
      window.scrollTo(0, 0);
    };
    window.visualViewport.addEventListener('resize', fit);
    fit();
  }

  $('name').value = store.get('localStorage', 'wordbomb.name') || '';
  const invited = new URLSearchParams(location.search).get('room');
  if (invited) {
    $('code').value = invited;
    if (session && session.code !== invited) session = null;
  }
  connect();
})();
