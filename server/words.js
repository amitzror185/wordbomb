'use strict';
// The single-player checker and dictionary, reused unchanged on the server.
globalThis.window = globalThis;
require('../js/data/words.js');
require('../js/supplement.js');
require('../js/checker.js');
require('../js/tasks.js');

module.exports = { checker: globalThis.WB.checker, tasks: globalThis.WB.tasks, dictGz: globalThis.WB.DICT_GZ };
