'use strict';
// The board logic lives in js/board.js, shared with single player.
require('./words');
module.exports = { ...globalThis.WB.board, fitsBoard: globalThis.WB.board.blockedLetters };
