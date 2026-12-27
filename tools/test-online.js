// node tools/test-online.js — the online rules with a fake clock, and board quality.
const assert = require('assert');
const { checker } = require('../server/words');

(async () => {
  await checker.load();
  const { Room, turnSeconds, GRACE_MS, COUNTDOWN_MS } = require('../server/room');
  const board = require('../server/board');

  assert.deepStrictEqual([1, 2, 3, 5, 19, 21, 99].map(turnSeconds), [30, 30, 29, 28, 21, 20, 20]);
  assert.deepStrictEqual(board.fitsBoard('שלום', ['ש', 'ל', 'ו', 'מ']), []);
  assert.deepStrictEqual(board.fitsBoard('שלום', ['ש', 'ל', 'ו']), ['מ']);

  let worst = Infinity, previous = null;
  for (let i = 0; i < 300; i++) {
    const b = board.makeBoard(previous);
    assert(!previous || (b.type !== previous.type && b.board.join() !== previous.board.join()));
    previous = b;
    worst = Math.min(worst, b.answers);
    assert.strictEqual(b.board.length, 12);
  }
  console.log('fewest answers on any of 300 boards:', worst);
  assert(worst >= board.MIN_ANSWERS);

  let now = 0;
  const room = new Room('1', { now: () => now });
  room.addPlayer('a', 'ta');
  room.addPlayer('b', 'tb');
  assert.strictEqual(room.addPlayer('c', 'tc'), -1);
  room.setReady(0, true);
  assert.strictEqual(room.status, 'lobby');
  room.setReady(1, true);
  assert.strictEqual(room.status, 'playing');
  room.type = 'noun';
  room.board = [...'אבגדהוזחטיכלמנסעפצקרשת'].filter((l) => l !== 'ז');
  const a = room.turn, b = 1 - a;
  assert.strictEqual(room.submit(b, 'כלב', 1).code, 'turn');
  assert.strictEqual(room.submit(a, 'זאב', 1).code, 'board');
  assert.strictEqual(room.submit(a, 'ששששש', 1).code, 'unknown');
  const deadline = room.deadline;
  room.setConnected(a, false);
  room.setConnected(a, true);
  assert.strictEqual(room.deadline, deadline, 'reconnect must not reset the clock');
  now = 12000;
  assert(room.submit(a, 'כלב', 1).ok);
  assert.strictEqual(room.players[a].clock, 18000);
  assert.strictEqual(room.submit(a, 'חתול', 1).code, 'turn', 'second send of the same turn');
  assert.strictEqual(room.submit(b, 'כלב', 2).code, 'used');
  assert.strictEqual(room.submit(b, 'כלבים', 2).code, 'family');
  assert(room.submit(b, 'חתול', 2).ok);
  // a lost heart: new task and board, 3s countdown, same player opens the new round
  const before = { type: room.type, board: room.board.join() };
  now += 30000 + GRACE_MS;
  assert.strictEqual(room.submit(a, 'שולחן', 3).event, 'boom', 'a late word is refused');
  assert.strictEqual(room.status, 'countdown');
  assert.strictEqual(room.players[a].lives, 2);
  assert.strictEqual(room.turn, a);
  assert(room.type !== before.type && room.board.join() !== before.board);
  assert.deepStrictEqual(room.view(0).board, room.view(1).board);
  assert.strictEqual(room.submit(a, 'שולחן', room.turnNo).code, 'wait');
  room.setReady(b, true);
  assert.strictEqual(room.status, 'countdown');
  now += 2999;
  assert.strictEqual(room.checkTime(), false);
  now += 1;
  assert.strictEqual(room.checkTime(), 'round');
  assert.strictEqual(room.turn, a);
  assert.strictEqual(room.remaining(), room.duration, 'full clock after the countdown');
  assert.strictEqual(room.history.length, 2, 'used words stay used');

  for (const lives of [1, 0]) {
    now += room.duration + GRACE_MS;
    assert.strictEqual(room.checkTime(), 'boom');
    assert.strictEqual(room.players[a].lives, lives);
    if (lives) {
      now += COUNTDOWN_MS;
      room.checkTime();
    }
  }
  assert.strictEqual(room.status, 'over');
  assert.deepStrictEqual(room.result, { loser: a, winner: b, reason: 'hearts', turns: 2 });
  assert.strictEqual(room.players[b].lives, 3);
  assert(!JSON.stringify(room.view(0)).includes('tb'), 'no tokens in views');
  room.setReady(a, true);
  room.setReady(b, true);
  assert.strictEqual(room.status, 'playing');
  assert.strictEqual(room.history.length, 0);
  assert.deepStrictEqual(room.players.map((p) => p.lives), [3, 3]);
  assert.strictEqual(room.turn, b, 'the opener alternates');
  room.leave(b);
  assert.strictEqual(room.result.reason, 'left');
  console.log('all online tests passed');
})();
