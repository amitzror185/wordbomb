// Word checking: normalisation, dictionary lookup, letter rules. No DOM, no game state.
(function () {
  const WB = (globalThis.WB = globalThis.WB || {});

  const NOUN = 1, ADJ = 2, PAST = 4, PRESENT = 8, FUTURE = 16, GERUND = 32, INF = 64;
  const TYPE_FLAG = { noun: NOUN, adj: ADJ, past: PAST, present: PRESENT, future: FUTURE, gerund: GERUND, infinitive: INF };
  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

  const dict = new Map(); // word -> { flags, fams: [[familyId, flags]] }

  /** Strips niqqud, invisible direction marks and outer spaces; unifies apostrophes. */
  function normalize(raw) {
    return String(raw)
      .normalize('NFKC')
      .replace(/[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
      .replace(/[\u05F3\u2019\u2018`´]/g, "'")
      .trim();
  }

  const base = (ch) => FINALS[ch] || ch;

  /** Letters of the word that are not active on the board (final forms count as regular). */
  const blockedLetters = (word, board) => [...new Set([...word].filter((ch) => ch !== "'" && !board.includes(base(ch))).map(base))];

  function add(word, flags, fam) {
    let e = dict.get(word);
    if (!e) dict.set(word, (e = { flags: 0, fams: [] }));
    e.flags |= flags;
    e.fams.push([fam, flags]);
  }

  function parse(text, extra) {
    const [main, gerunds, infinitives] = text.split('\n#\n');
    let fam = 0;
    const readFlagged = (block, more) => {
      for (const line of block.split('\n')) {
        fam++;
        for (const tok of line.split(' ')) add(tok.slice(1), parseInt(tok[0], 32) | more, fam);
      }
    };
    readFlagged(main, 0);
    readFlagged(gerunds, GERUND); // a gerund is also a noun (it already carries the noun flag)
    for (const line of infinitives.split('\n')) {
      fam++;
      for (const w of line.split(' ')) add(w, INF, fam);
    }
    // Hand-written supplement (supplement.js)
    for (const [type, list] of Object.entries(extra || {})) {
      const flags = TYPE_FLAG[type] | (type === 'gerund' ? NOUN : 0);
      for (const group of list.split(' ').filter(Boolean)) {
        const forms = group.split('/');
        // reuse the family of a form the dictionary already knows, so inflections stay linked
        const known = forms.map((w) => dict.get(w)).find(Boolean);
        const id = known ? known.fams[0][0] : ++fam;
        for (const w of forms) add(w, flags, id);
      }
    }
  }

  async function load() {
    if (dict.size) return;
    if (typeof DecompressionStream === 'undefined') throw new Error('old-browser');
    const bin = atob(WB.DICT_GZ);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    parse(await new Response(stream).text(), WB.SUPPLEMENT);
  }

  /** rule: { board: [active letters] }, or { start?, end?, same? } */
  function fitsLetters(word, rule) {
    if (rule.board) return !blockedLetters(word, rule.board).length;
    const first = base(word[0]);
    const last = base(word[word.length - 1] === "'" ? word[word.length - 2] : word[word.length - 1]);
    if (rule.start && first !== base(rule.start)) return false;
    if (rule.end && last !== base(rule.end)) return false;
    if (rule.same && first !== last) return false;
    return true;
  }

  function familiesFor(word, type) {
    const e = dict.get(word);
    return e ? e.fams.filter((f) => f[1] & TYPE_FLAG[type]).map((f) => f[0]) : [];
  }

  /**
   * used: [{ word, families: [] }] already accepted in this stage.
   * returns { ok, word, code, families, unclear }
   * unclear = the local dictionary cannot settle it, so an AI backup may be asked.
   */
  function check(raw, task, used) {
    const word = normalize(raw);
    const fail = (code, unclear) => ({ ok: false, word, code, unclear: !!unclear, families: [] });
    if (!word) return fail('empty');
    if (/\s/.test(word)) return fail('spaces');
    if (!/^[א-ת][א-ת']+$/.test(word)) return fail(word.length < 2 ? 'short' : 'hebrew');
    if (used.some((u) => u.word === word)) return fail('used');
    if (!fitsLetters(word, task.rule)) return fail('letters');
    const e = dict.get(word);
    if (!e) return fail('unknown', true);
    if (!(e.flags & TYPE_FLAG[task.type])) {
      // many present-tense forms double as adjectives (מצחיק, מעניין): a real grey area
      return fail('type', task.type === 'adj' && e.flags & PRESENT);
    }
    const families = familiesFor(word, task.type);
    if (used.some((u) => u.families.some((f) => families.includes(f)))) return fail('family');
    return { ok: true, word, code: 'ok', families, unclear: false };
  }

  /** Number of distinct word families that solve a task (used to validate the task bank). */
  function countSolutions(task) {
    const seen = new Set();
    for (const [w, e] of dict) {
      if (e.flags & TYPE_FLAG[task.type] && fitsLetters(w, task.rule)) seen.add(familiesFor(w, task.type)[0]);
    }
    return seen.size;
  }

  WB.checker = { load, parse, check, normalize, fitsLetters, countSolutions, lookup: (w) => dict.get(w), forEach: (fn) => dict.forEach(fn), base, blockedLetters, TYPE_FLAG };
})();
