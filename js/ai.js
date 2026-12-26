// Optional AI backup for words the local dictionary cannot settle.
// Works only where the page runs as a claude.ai artifact; everywhere else it stays off.
(function () {
  const WB = (globalThis.WB = globalThis.WB || {});
  let sample = null;

  async function init() {
    try {
      sample = window.claude?.use ? await window.claude.use('sample') : null;
    } catch {
      sample = null;
    }
    return !!sample;
  }

  /** Asks for permission before the first bomb, so no dialog eats game time. */
  async function warmUp() {
    await sample('Reply with the single word: ok', { modelTier: 'quick' });
  }

  async function judge(word, typeName) {
    const res = await sample.json(
      'You are a strict referee in a Hebrew word game. Decide whether the word below is a real, standard Hebrew word ' +
        '(modern dictionary spelling, ktiv male or accepted variants) that can serve as: ' + typeName + '. ' +
        'Reject invented words, typos, proper names, acronyms, words with attached prefixes (ה, ו, ב, ל, ש, כ, מ) ' +
        'and construct or possessive forms. An infinitive (שם פועל) starting with ל is allowed. ' +
        'If in doubt, reject.\nWord: ' + word + '\nReply with JSON only: {"valid": true} or {"valid": false}',
      { modelTier: 'default' },
    );
    return res?.valid === true;
  }

  WB.ai = { init, warmUp, judge };
})();
