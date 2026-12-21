/* What a sample answer says, what it costs and what it read. The phone prototype and the web page both use this,
   so an estimate, a receipt and a balance can't disagree between them. */
(function () {
  'use strict';
  const P = window.Prism, F = window.Flows, { MODELS, ANSWERS, PRICE } = P, { textOf, countWords } = F;
  const LETTER = F.THREADS['thread-offer'].you, WORDS = ['', 'one', 'two', 'three', 'four'];
  const KNOWN = new Map([[LETTER, F.THREADS['thread-offer'].a], [F.THREADS['thread-enterprise'].you, ANSWERS.follow]]);
  /* A sample answer only for the question it answers. Anything else gets a stand-in that says what to ask. */
  const ASKS = { file: /pric|charg|seat|usage|interview|notes/i, follow: /larger|bigger|compan|enterprise|minimum/i };
  const standIn = (kind) => [{ t: 'lead', x: 'This is a stand-in answer.' }, { t: 'p', x: kind === 'file' ? 'The prototype knows one question about this PDF. Ask whether to charge per seat or by usage to see a full answer with its sources.' : 'The prototype knows one follow-up here. Ask what changes for larger companies.' }];
  const blocksFor = (id, kind, text) => KNOWN.get(text) || (text && ASKS[kind] && !ASKS[kind].test(text) ? standIn(kind) : null) || (kind === 'file' ? ANSWERS[id] : kind === 'follow' ? ANSWERS.follow : kind === 'nofile' ? ANSWERS.nofile : ANSWERS.stock);
  function makeAns(id, kind, why, o) {
    const cost = o && o.cost != null ? o.cost : PRICE[id][kind === 'nofile' ? 'short' : kind];
    return Object.assign({ id, kind, cost, said: P.about(cost), why: [].concat(why), blocks: blocksFor(id, kind, o && o.text), secs: kind === 'file' ? parseFloat(MODELS[id].time) : kind === 'follow' ? 5.2 : 1.1 }, o);
  }
  function sawOf(turn, a, turns) {
    const ins = { id: 'ins', name: 'Instructions from Pricing research', sub: '“Be direct. Quote the notes when you can.”', words: 240 }, msg = { id: 'msg', name: 'Your message', sub: 'The one this answers', words: countWords(turn.text), fixed: 1 };
    const pdf = { id: 'pdf', name: 'interviews.pdf', sub: turn.kind === 'file' ? `All 22 pages${a.blocks === ANSWERS.sonnet ? '. The answer quotes 4, 9 and 17' : ''}` : 'All 22 pages, read again', words: 6800 };
    if (a.kind === 'combined') return { model: a.id, kind: 'file', none: 'No memories and no earlier messages were used.', items: [ins, pdf, { id: 'ans', name: `${a.ids.length} answers`, sub: a.ids.map((id) => MODELS[id].nick).join(', '), words: a.ids.reduce((s, id) => s + countWords(textOf(blocksFor(id, turn.kind, turn.text))), 0), fixed: 1 }, msg] };
    if (turn.kind === 'file') return { model: a.id, kind: 'file', none: 'No memories and no earlier messages were used.', items: [ins, pdf, msg] };
    if (turn.kind === 'follow') { const i = turns.indexOf(turn), n = Math.max(2, i * 2), w = turns.slice(0, Math.max(1, i)).reduce((s, t) => s + countWords(t.text) + (t.ans ? countWords(textOf(t.ans.blocks)) : 0), 0); return { model: a.id, kind: 'follow', none: 'No memories were used.', items: [ins, pdf, { id: 'rec', name: `${n} earlier messages`, sub: 'In full', words: Math.max(w, 120) }, msg] }; }
    return { model: a.id, kind: 'short', none: 'Only your message was sent. No files, memories or earlier messages were used.', items: [msg] };
  }
  function receiptOf(turn, a, turns) {
    const wrote = countWords(textOf(a.blocks)), read = sawOf(turn, a, turns).items.reduce((s, i) => s + i.words, 0);
    const r = Math.max(0.001, Math.round(a.cost * ({ file: 0.93, follow: 0.75, combined: 0.9 }[a.kind] || 0.5) * 1000) / 1000), w = Math.max(0.001, +(a.cost - r).toFixed(3)), why = a.why.join(', ');
    return {
      id: a.id, time: `${a.secs} seconds, at ${a.at || '09:41'}`, total: a.cost, said: a.said, before: a.before,
      by: a.fallback ? `${a.fallback} was unavailable. ${MODELS[a.id].nick} answered instead, at its own price.` : a.kind === 'combined' ? `It wrote one answer from your ${WORDS[a.ids.length]}.` : a.picked ? `You kept it from ${a.picked} answers.` : /^you chose/i.test(why) ? why[0].toUpperCase() + why.slice(1) + '.' : /^without/.test(why) ? `You asked again ${why}.` : `Auto chose it: ${why[0].toLowerCase() + why.slice(1)}.`,
      rows: [[a.kind === 'combined' ? `Read the PDF and ${a.ids.length} answers` : `Read ${read.toLocaleString('en-GB')} words${a.kind === 'follow' ? ', most at a lower price' : ''}`, r], [`Wrote ${wrote} words`, w]],
    };
  }
  /* Answers agree without a list of differences when the question had no file to disagree about. */
  const agreedOn = (kind, diff) => (kind === 'file' ? diff.agree : kind === 'follow' ? ['Larger companies would change the minimum, not the model', 'Ask who approves a bill that changes every month'] : ['This is a stand-in, so there is nothing to compare', 'Add interviews.pdf to see a real comparison']);
  window.Samples = { SAMPLE: P.USER_TEXT, LETTER, WORDS, blocksFor, makeAns, sawOf, receiptOf, agreedOn };
})();
