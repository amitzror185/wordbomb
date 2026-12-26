// node tools/test-online.js — the online rules with a fake clock, and board quality.
const assert = require('assert');
const { checker } = require('../server/words');

(async () => {
  await checker.load();
  const { Room, turnSeconds, GRACE_MS } = require('../server/room');
  const board = require('../server/board');

  assert.deepStrictEqual([1, 2, 3, 5, 19, 21, 99].map(turnSeconds), [30, 30, 29, 28, 21, 20, 20]);
  assert.deepStrictEqual(board.fitsBoard('שלום', ['ש', 'ל', 'ו', 'מ']), []);
  assert.deepStrictEqual(board.fitsBoard('שלום', ['ש', 'ל', 'ו']), ['מ']);

  let worst = Infinity, previous = null;
  for (let i = 0; i < 300; i++) {
    const b = board.makeBoard(previous);
    assert(b.type !== previous);
    previous = b.type;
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
  now += 29000 + GRACE_MS;
  assert.strictEqual(room.submit(a, 'שולחן', 3).code, 'over', 'late word is refused even before the timer fires');
  assert.deepStrictEqual(room.result, { loser: a, winner: b, reason: 'time', turns: 2 });
  assert(!JSON.stringify(room.view(0)).includes('tb'), 'no tokens in views');
  room.setReady(a, true);
  room.setReady(b, true);
  assert.strictEqual(room.status, 'playing');
  assert.strictEqual(room.history.length, 0);
  assert.strictEqual(room.turn, b, 'the opener alternates');
  room.leave(b);
  assert.strictEqual(room.result.reason, 'left');
  console.log('all online tests passed');
})();
