'use strict';
// The authoritative rules of an online match. No networking here, so it can be tested with a fake clock.
const { checker, tasks } = require('./words');
const { makeBoard, fitsBoard } = require('./board');

const START_SECONDS = 30;
const MIN_SECONDS = 20;
/** Hidden allowance for the trip from the phone to the server. */
const GRACE_MS = 400;

/** 30s, one second less after every pair of turns (so both players get equal time), never below 20. */
const turnSeconds = (turnNo) => Math.max(MIN_SECONDS, START_SECONDS - Math.floor((turnNo - 1) / 2));

class Room {
  constructor(code, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { code, now, random });
    this.players = [null, null];
    this.status = 'lobby'; // lobby | playing | over
    this.starter = random() < 0.5 ? 0 : 1;
    this.lastType = null;
    this.resetMatch();
  }

  resetMatch() {
    this.type = null;
    this.board = [];
    this.history = []; // { word, player, families }
    this.turn = 0;
    this.turnNo = 0;
    this.deadline = 0;
    this.duration = 0;
    this.result = null;
    for (const p of this.players) if (p) Object.assign(p, { ready: false, clock: START_SECONDS * 1000 });
  }

  addPlayer(name, token) {
    const i = this.players.findIndex((p) => !p);
    if (i < 0) return -1;
    this.players[i] = { name, token, ready: false, connected: true, clock: START_SECONDS * 1000 };
    return i;
  }

  setConnected(i, connected) {
    const p = this.players[i];
    if (!p) return;
    p.connected = connected;
    // Before the match a dropped player is not ready. During a match the clock just keeps running.
    if (!connected && this.status !== 'playing') p.ready = false;
  }

  /** Ready in the lobby, or "play again" after a match. */
  setReady(i, ready) {
    const p = this.players[i];
    if (!p || this.status === 'playing') return;
    p.ready = !!ready;
    if (this.players.every((x) => x && x.ready && x.connected)) this.start();
  }

  start() {
    this.starter = 1 - this.starter; // alternate who opens
    this.resetMatch();
    const { type, board } = makeBoard(this.lastType, this.random);
    this.type = this.lastType = type;
    this.board = board;
    this.status = 'playing';
    this.startTurn(this.starter, 1);
  }

  startTurn(player, turnNo) {
    this.turn = player;
    this.turnNo = turnNo;
    this.duration = turnSeconds(turnNo) * 1000;
    this.deadline = this.now() + this.duration;
    this.players[player].clock = this.duration;
  }

  remaining() {
    return this.status === 'playing' ? Math.max(0, this.deadline - this.now()) : 0;
  }

  /** Returns true if this call ended the match on time. */
  checkTime() {
    if (this.status !== 'playing' || this.now() < this.deadline + GRACE_MS) return false;
    this.players[this.turn].clock = 0;
    this.finish(this.turn, 'time');
    return true;
  }

  finish(loser, reason) {
    this.status = 'over';
    this.result = { loser, winner: 1 - loser, reason, turns: this.history.length };
    for (const p of this.players) if (p) p.ready = false;
  }

  /** turnNo guards against double sends: a word only counts for the turn it was typed in. */
  submit(i, raw, turnNo) {
    this.checkTime();
    if (this.status !== 'playing') return { ok: false, code: 'over' };
    if (i !== this.turn || turnNo !== this.turnNo) return { ok: false, code: 'turn' };
    const word = checker.normalize(raw).slice(0, 30);
    if (!word) return { ok: false, code: 'empty', word };
    if (/^[א-ת][א-ת']+$/.test(word)) {
      const blocked = fitsBoard(word, this.board);
      if (blocked.length) return { ok: false, code: 'board', word, letters: blocked };
    }
    const res = checker.check(word, { type: this.type, rule: {} }, this.history);
    if (!res.ok) return { ok: false, code: res.code, word };

    this.players[i].clock = Math.max(0, this.deadline - this.now()); // the bomb stops right here
    this.history.push({ word: res.word, player: i, families: res.families });
    this.startTurn(1 - i, this.turnNo + 1);
    return { ok: true, word: res.word };
  }

  /** The player left for good. */
  leave(i) {
    if (!this.players[i]) return;
    if (this.status === 'playing') this.finish(i, 'left');
    if (this.status === 'over') {
      // keep the names for the result screen; the seat cannot be rejoined
      Object.assign(this.players[i], { connected: false, left: true, ready: false, token: null });
    } else this.players[i] = null;
  }

  /** What player i is allowed to see (never the other player's token). */
  view(i) {
    return {
      code: this.code,
      you: i,
      status: this.status,
      players: this.players.map((p, j) => p && {
        name: p.name,
        ready: p.ready,
        connected: p.connected,
        left: !!p.left,
        clock: this.status === 'playing' && j === this.turn ? this.remaining() : p.clock,
      }),
      typeName: this.type ? tasks.TYPE_NAMES[this.type] : null,
      board: this.board,
      turn: this.turn,
      turnNo: this.turnNo,
      duration: this.duration,
      history: this.history.map(({ word, player }) => ({ word, player })),
      result: this.result,
    };
  }
}

module.exports = { Room, turnSeconds, GRACE_MS };
