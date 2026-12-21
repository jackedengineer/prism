/* Second batch: model picker, search, first run, what the model saw, receipt, output, source, share, notification, report.
   Content and renderers only. index.html, prototype.html and web.html all draw from here. */
(function () {
  'use strict';
  const P = window.Prism;
  const { icon, iconBtn, btn, note, esc, MODELS, COMPANIES, PRICE, money, about, plan, prose, ANSWERS } = P;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const listed = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '');

  /* ---------- Shared small parts ---------- */
  const keyOf = (s) => s.toLowerCase().replace(/[‘’]/g, "'");
  /* Marks every place a search word appears, the same way a cited passage is marked. */
  function hilite(text, words) {
    const w = words.filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
    if (!w.length) return esc(text);
    return text.split(new RegExp(`(${w.join('|')})`, 'gi')).map((s, i) => (i % 2 ? `<mark>${esc(s)}</mark>` : esc(s))).join('');
  }
  function searchBox(o) {
    const inner = o.live
      ? `<input class="search-input" type="text" value="${esc(o.q || '')}" placeholder="${o.placeholder}" aria-label="${o.placeholder}" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" ${o.attr || ''}>`
      : `<div class="search-input ${o.q ? '' : 'is-empty'}">${o.q ? `<span>${esc(o.q)}</span>` : o.placeholder}${o.caret ? '<i class="caret"></i>' : ''}</div>`;
    return `<div class="searchbox ${o.caret ? 'is-focused' : ''}">${o.lead || icon('search')}${inner}<button class="icon-btn" data-act="search-clear" aria-label="Clear" ${o.q ? '' : 'hidden'}>${icon('close', 'small')}</button></div>`;
  }
  const fchip = (label, on, attr) => `<button class="fchip" aria-pressed="${!!on}" ${attr || ''}>${on ? icon('check', 'small') : ''}<span>${label}</span></button>`;
  const toggle = (label, on, attr) => `<button class="switch" role="switch" aria-checked="${!!on}" ${attr || ''}><span>${label}</span><i></i></button>`;

  /* ---------- A5. Model picker ---------- */
  const MODES = [
    ['Auto', 'Picks for each question and tells you why', 0.02],
    ['Fast', 'Short questions and rewrites', 0.004],
    ['Balanced', 'Most everyday work', 0.02],
    ['Deep', 'Slower, more thorough', 0.15],
  ];
  const ORDER = ['sonnet', 'opus', 'haiku', 'sol', 'luna', 'carbon', 'argon', 'mistral'];
  const FILTERS = [['images', 'Images', 'Reads images'], ['pdfs', 'PDFs', 'Reads PDFs'], ['web', 'Web', 'Searches the web'], ['private', 'Keeps nothing', 'Keeps nothing you send']];
  const PICK = { mode: 'Auto', open: false, several: false, set: [], q: '', filters: [], fav: ['sonnet', 'sol'], allowed: ['anthropic', 'openai', 'google'], down: [], kind: 'file', retry: false };

  /* What is chosen gets the highlighter and a tick, so it never depends on colour. */
  const strong = (name, on) => `<strong>${on ? icon('check', 'small') : ''}${name}</strong>`;
  function option(o) {
    const role = o.several ? 'checkbox' : 'radio';
    return `<button class="option pick" role="${role}" aria-checked="${!!o.on}" ${o.off ? 'disabled' : ''} ${o.attr}><i class="${o.several ? 'tick' : 'radio'}">${o.several ? icon('check') : ''}</i><span><span class="pick-top">${strong(o.name, !o.several && o.on)}<em>${o.price}</em></span><small>${o.sub}</small>${o.status ? `<small class="pick-status">${o.status}</small>` : ''}</span></button>`;
  }
  function modelRow(id, o) {
    const M = MODELS[id], asks = !o.allowed.includes(M.co), down = o.down.includes(id), on = o.several ? o.set.includes(id) : o.mode === id;
    const have = (o.have || []).includes(id);
    const status = have ? '' : down ? 'Not answering right now' : asks ? `${COMPANIES[M.co].name} isn’t allowed yet. Choosing it asks you first` : '';
    return `<div class="mrow">${option({ several: o.several, on, off: have || down || (o.several && !on && o.set.length >= 4), attr: `data-model-id="${id}"`, name: M.name, sub: have ? 'Already answered' : M.best, status, price: have ? '$0.00 more' : about(o.exact ? PRICE[id][o.kind] : M.typical) })}<button class="icon-btn star" aria-pressed="${o.fav.includes(id)}" aria-label="${o.fav.includes(id) ? 'Remove from favourites' : 'Add to favourites'}: ${M.name}" data-star="${id}">${icon(o.fav.includes(id) ? 'starOn' : 'star', 'small')}</button></div>`;
  }
  function pickerMatches(o) {
    const words = keyOf(o.q).split(/\s+/).filter(Boolean);
    return ORDER.filter((id) => { const M = MODELS[id], hay = keyOf(`${M.name} ${M.best} ${COMPANIES[M.co].name}`); return words.every((w) => hay.includes(w)) && o.filters.every((f) => M.can.includes(f)); });
  }
  function pickerBody(opts) {
    const o = Object.assign({}, PICK, opts);
    const modes = `<div role="radiogroup" aria-label="Mode">${MODES.map(([n, d, p]) => option({ on: o.mode === n, attr: `data-mode="${n}"`, name: n, sub: d, price: o.exact ? plan(n, o.kind, o.allowed).estimate : about(p) })).join('')}</div>`;
    const caption = `<p class="caption">${o.exact ? 'Prices are for this message.' : 'Prices are for a typical answer.'}</p>`;
    if (!o.open) return `${caption}${modes}<button class="option all-models" data-act="all-models">${icon('search')}<span><strong>All models</strong><small>${ORDER.length} models from ${Object.keys(COMPANIES).length} companies</small></span>${icon('up', 'small')}</button>`;
    const narrowed = o.q || o.filters.length, hits = pickerMatches(o);
    const several = o.single ? '' : `<div class="picker-several">${toggle('Compare several', o.several, 'data-act="several"')}</div>`;
    if (narrowed && !hits.length) return `${several}<div class="none" role="status"><p>No models match${o.q ? ` ‘${esc(o.q)}’` : ' all of those'}. ${o.filters.length ? 'Remove a filter, or try' : 'Try'} a company or a task, such as ‘tables’.</p>${o.filters.length ? btn('Clear filters', '', 'data-act="filters-clear"') : ''}</div>`;
    const group = (title, ids) => (ids.length ? `<h3>${title}</h3><div role="${o.several ? 'group' : 'radiogroup'}" aria-label="${title}">${ids.map((id) => modelRow(id, o)).join('')}</div>` : '');
    if (narrowed) return `${several}${group(plural(hits.length, 'model'), hits)}`;
    const lead = o.several ? `<p class="caption">${o.set.length >= 4 ? 'Four is the most you can ask at once.' : o.have ? 'Choose up to four. Each one answers the same message.' : `Choose two to four. Each one answers the same message. ${o.exact ? 'Prices are for this message.' : 'Prices are for a typical one.'}`}</p>` : `${caption}${o.retry ? '' : modes}`;
    return `${o.several ? several + lead : lead + several}${group('Favourites', ORDER.filter((id) => o.fav.includes(id)))}${group('All models', ORDER.filter((id) => !o.fav.includes(id)))}`;
  }
  function pickerFoot(opts) {
    const o = Object.assign({}, PICK, opts); if (!o.open) return '';
    const several = o.several ? (() => { const n = o.set.length, p = n ? plan(o.set, o.kind) : null; if (o.have) { const more = o.set.filter((id) => !o.have.includes(id)); return `<button class="btn btn-main" data-act="several-done" ${more.length ? '' : 'disabled'}><span>${more.length ? `Compare ${n} answers<small>${plan(more, o.kind).estimate} more</small>` : 'Choose at least one more'}</span></button>`; } if (o.typed === false && n > 1) return `<button class="btn btn-main" data-act="several-done"><span>Use these ${n} models<small>${about(o.set.reduce((t, id) => t + MODELS[id].typical, 0))} for a typical message</small></span></button>`; return `<button class="btn btn-main" data-act="several-done" ${n < 2 ? 'disabled' : ''}><span>${n < 2 ? 'Choose at least two' : `Ask ${n} models`}${n < 2 ? '' : `<small>${p.estimate} for this message</small>`}</span></button>`; })() : '';
    return `<div class="picker-foot">${several}<div class="fchips" role="group" aria-label="Only show models with">${FILTERS.map(([k, w, long]) => fchip(w, o.filters.includes(k), `data-filter="${k}" aria-label="${long}" title="${long}"`)).join('')}</div>${searchBox({ q: o.q, live: o.live, caret: o.caret, placeholder: 'Find a model', attr: 'data-find="model"' })}</div>`;
  }
  /* A company you haven't allowed: asked once, at the moment you choose it. Wherever Prism asks, the buttons come after what is sent, never sent and training, in the same scroll, so no one can agree before passing them. */
  const askCompany = (co, model) => `<p>${MODELS[model].name} comes from ${COMPANIES[co].name}. You haven’t allowed this company to receive your messages yet.</p>${sentFacts(COMPANIES[co].name)}<div class="ask-yes"><button class="btn btn-main" data-allow="${co}"><span>Allow ${COMPANIES[co].name}</span></button><button class="btn btn-quiet" data-act="close-sheet">Not now</button></div>`;

  /* ---------- A6. Search ---------- */
  const PROJECTS = ['Pricing research', 'Mobile app rewrite', 'Thesis, chapter 3', 'Hiring'];
  const LONG = 'Should enterprise buyers pay per seat, by usage, or by both?';
  const T = { main: 'Usage-based vs seat pricing', list: 'Why does the list re-render?', sum: 'Summary of 12 interviews', pg: 'Postgres index for date ranges', offer: 'Offer letter wording', thesis: 'Prices that rise without losing buyers' };
  const LIB = [
    { k: 'thread', t: T.main, p: 0, d: 'Today', file: 1, open: 'main' },
    { k: 'thread', t: T.list, p: 1, d: 'Today', code: 1, open: 'thread-code' },
    { k: 'thread', t: LONG, p: 0, d: 'Today', open: 'thread-enterprise' },
    { k: 'thread', t: T.sum, p: 0, d: 'Today', file: 1, open: 'thread-summary' },
    { k: 'thread', t: T.offer, p: 3, d: 'Today', open: 'thread-offer' },
    { k: 'thread', t: T.pg, p: 1, d: 'Tuesday', code: 1, open: 'thread-long' },
    { k: 'thread', t: T.thesis, p: 2, d: '3 November', old: 1, file: 1, open: 'thread-thesis' },
    { k: 'message', who: 'You', t: T.main, x: 'Read the interview notes and tell me whether we should charge per seat or by usage. Be direct.', p: 0, d: 'Today', file: 1, open: 'main' },
    { k: 'message', who: 'Sonnet', t: T.main, x: 'Nine of twelve people described their use as “bursty”. Seat pricing would make quiet months feel wasted.', p: 0, d: 'Today', file: 1, open: 'main', find: 'Nine of twelve' },
    { k: 'message', who: 'Sonnet', t: T.main, x: 'Three finance leads said an unpredictable bill would stop the purchase. A minimum plus a cap addresses that.', p: 0, d: 'Today', file: 1, open: 'main', find: 'Three finance leads' },
    { k: 'message', who: 'Sonnet', t: T.main, x: 'The weak spot: all twelve are small companies. Check with two larger ones before you publish prices.', p: 0, d: 'Today', file: 1, open: 'main', find: 'The weak spot' },
    { k: 'message', who: 'Sonnet', t: T.sum, x: 'Three of the twelve are finance leads, and all three named the same worry: a bill they didn’t expect.', p: 0, d: 'Today', file: 1, open: 'thread-summary', find: 'Three of the twelve' },
    { k: 'message', who: 'You', t: LONG, x: 'Our two enterprise leads both asked for a fixed yearly price. Does that change the answer?', p: 0, d: 'Today', open: 'thread-enterprise', find: 'Our two enterprise' },
    { k: 'message', who: 'Sonnet', t: T.list, x: 'renderItem is a new function every time, so every row renders again.', p: 1, d: 'Today', code: 1, open: 'thread-code', find: 'renderItem is a new' },
    { k: 'message', who: 'You', t: T.pg, x: 'What index do I need for bookings that overlap a month?', p: 1, d: 'Tuesday', code: 1, open: 'thread-long', find: 'What index' },
    { k: 'message', who: 'Sonnet', t: T.pg, x: 'A B-tree on starts_at can only narrow one end, so Postgres still reads every booking that began earlier.', p: 1, d: 'Tuesday', code: 1, open: 'thread-long', find: 'Store the period' },
    { k: 'message', who: 'Haiku', t: T.offer, x: 'We’d like you to start on 1 February, or sooner if that suits you.', p: 3, d: 'Today', open: 'thread-offer', find: 'We’d like you' },
    { k: 'message', who: 'Opus', t: T.thesis, x: 'Pricing power shows up as prices that rise without sales falling. One good quarter doesn’t prove it.', p: 2, d: '3 November', old: 1, file: 1, open: 'thread-thesis', find: 'Pricing power' },
    { k: 'output', t: 'Pricing recommendation', x: 'A finance lead can work out next month’s bill from the price page alone.', p: 0, d: 'Today', open: 'output' },
    { k: 'source', t: 'interviews.pdf', page: 4, x: 'Then nobody logs in for a month. It’s bursty, I suppose.', p: 0, d: 'Today', file: 1, open: 'source' },
    { k: 'source', t: 'interviews.pdf', page: 17, x: 'I’m the finance lead, so I sign. I can’t sign for a bill I can’t predict.', p: 0, d: 'Today', file: 1, open: 'source' },
  ];
  const RECENT_SEARCHES = ['finance lead', 'GiST', 'offer letter start date'];
  const KINDS = [['thread', 'Threads'], ['message', 'Messages'], ['output', 'Outputs'], ['source', 'Sources']];
  const SEARCH_CHIPS = [['project', 'Pricing research'], ['code', 'Has code'], ['file', 'Has file'], ['recent', 'Last month']];
  function runSearch(q, filters) {
    const f = new Set(filters || []); let project = f.has('project') ? 0 : -1;
    /* Typed filters, as on the web: in:pricing, has:code, has:file */
    const words = keyOf(q).split(/\s+/).filter((w) => {
      const m = w.match(/^(in|has):(.*)$/); if (!m) return !!w;
      if (m[1] === 'has' && ['code', 'file'].includes(m[2])) f.add(m[2]);
      if (m[1] === 'in' && m[2]) { const i = PROJECTS.findIndex((x) => keyOf(x).includes(m[2])); if (i >= 0) project = i; }
      return false;
    });
    if (!words.length && project < 0 && !f.size) return { words, hits: [] };
    return { words, hits: LIB.filter((d) => { const hay = keyOf(d.k === 'thread' ? d.t : d.k === 'output' ? `${d.t} ${d.x}` : d.x); return words.every((w) => hay.includes(w)) && (project < 0 || d.p === project) && (!f.has('code') || d.code) && (!f.has('file') || d.file) && (!f.has('recent') || !d.old); }) };
  }
  /* Two lines at most, starting a few words before the match. */
  function excerpt(text, words) {
    const at = Math.min(...words.map((w) => keyOf(text).indexOf(w)).filter((i) => i >= 0), 1e9);
    if (text.length < 84 || at > 1e8 || at < 34) return text;
    const from = text.lastIndexOf(' ', at - 22); return from > 0 ? '…' + text.slice(from + 1) : text;
  }
  function hitHTML(d, words) {
    const i = LIB.indexOf(d), where = `<span>${PROJECTS[d.p]} · ${d.d}</span>`;
    const top = d.k === 'thread' ? `<strong dir="auto">${hilite(d.t, words)}</strong>` : d.k === 'output' ? `<strong dir="auto">${hilite(d.t, words)}</strong><span class="hit-text" dir="auto">${hilite(d.x, words)}</span>` : `<span class="hit-text" dir="auto">${hilite(excerpt(d.x, words), words)}</span>`;
    const meta = d.k === 'message' ? `<b dir="auto">${esc(d.t)}</b>${where}` : d.k === 'source' ? `<b>${P.fileName(d.t)}</b><span>page ${d.page}</span>${where}` : where;
    return `<button class="hit" data-hit="${i}">${top}<span class="hit-meta">${meta}</span></button>`;
  }
  function searchBody(o) {
    const { words, hits } = o.hits ? { words: keyOf(o.q).split(' '), hits: o.hits } : runSearch(o.q || '', o.filters), filtered = (o.filters || []).length > 0 || /\b(in|has):\S/.test(o.q || '');
    if (!(o.q || '').trim() && !filtered && o.recent && !o.recent.length) return '<div class="none"><p>Nothing to search yet. Threads, files and outputs show up here as you make them.</p></div>';
    if (!(o.q || '').trim() && !filtered) return `<div class="search-start"><h2>Recent searches</h2>${(o.recent || RECENT_SEARCHES).map((r) => `<button class="option" data-recent="${esc(r)}">${icon('clock')}<span>${esc(r)}</span></button>`).join('')}</div>`;
    if (!hits.length) return `<div class="none" role="status"><p>No messages contain ‘${esc(words.join(' '))}’${filtered ? ' with these filters' : ''}. ${filtered ? 'Search everywhere, or try fewer words.' : 'Try fewer words.'}</p>${filtered ? btn('Search everywhere', '', 'data-act="filters-clear"') : ''}</div>`;
    const groups = KINDS.map(([k, w]) => [w, hits.filter((h) => h.k === k)]).filter((g) => g[1].length);
    return `${o.partial ? `<p class="notice is-flush">${o.partial}</p>` : ''}${groups.map(([w, list]) => `<section class="hits"><h2>${w} <span>${list.length}</span></h2>${list.slice(0, o.all === w ? 99 : 4).map((h) => hitHTML(h, words)).join('')}${list.length > 4 && o.all !== w ? `<button class="text-btn" data-more-hits="${w}">Show all ${list.length}</button>` : ''}</section>`).join('')}`;
  }
  const searchFoot = (o) => `<div class="search-foot"><div class="fchips" role="group" aria-label="Filters">${SEARCH_CHIPS.map(([k, w]) => fchip(w, (o.filters || []).includes(k), `data-filter="${k}"`)).join('')}</div><div class="search-line">${searchBox({ q: o.q, live: o.live, caret: o.caret, placeholder: 'Search everything', attr: 'data-find="all"', lead: o.os === 'android' ? iconBtn('backAndroid', 'Close search', '', 'data-act="back"') : '' })}${o.os === 'android' ? '' : '<button class="text-btn" data-act="back">Cancel</button>'}</div></div>`;
  /* After landing on a passage, and inside a source: which match this is, and the way to the next. */
  const findBar = (o) => `<div class="findbar" role="group" aria-label="Matches"><span><strong>${esc(o.q)}</strong> ${o.n ? `${o.i} of ${o.n}` : 'no matches'}</span>${iconBtn('up', 'Previous match', '', `data-act="find-prev" ${o.n > 1 ? '' : 'disabled'}`)}${iconBtn('down', 'Next match', '', `data-act="find-next" ${o.n > 1 ? '' : 'disabled'}`)}${iconBtn('close', 'Stop searching here', '', 'data-act="find-close"')}</div>`;

  /* Short sample threads that searching and Home can open. */
  const THREADS = {
    'thread-offer': { title: T.offer, sub: 'Hiring', draft: 'can we leave out the start date', you: 'Write the paragraph about the start date. Friendly, two sentences.', a: [{ t: 'p', x: '“We’d like you to start on 1 February, or sooner if that suits you. Tell us by Friday which date works.”' }], r: ['haiku', 'Short rewrite', 'under $0.01'] },
    'thread-enterprise': { title: LONG, sub: 'Pricing research', you: 'Our two enterprise leads both asked for a fixed yearly price. Does that change the answer?', waiting: 1 },
    'thread-shared': { title: 'Which customers left, and why?', sub: 'No project', you: 'Which customers left, and what did they say first?', file: ['Q3 churn review.pdf', '14 pages'], a: [{ t: 'lead', x: 'Forty-one left, and price came first.' }, { t: 'p', x: 'Eleven of the 41 gave a reason in their first message. Nine of those eleven said the bill had grown without warning. The other two had stopped using the product.' }], r: ['sonnet', ['14-page source', 'needs careful reading'], '$0.02'] },
    'thread-thesis': { title: T.thesis, sub: 'Thesis, chapter 3', you: 'How would I show pricing power with the data I have?', a: [{ t: 'lead', x: 'Show prices rising while sales hold, over several years.' }, { t: 'p', x: 'Pricing power shows up as prices that rise without sales falling. One good quarter doesn’t prove it. Use the yearly figures in table 4, and say which years had shortages.' }], r: ['opus', 'You chose Deep', '$0.15'] },
  };

  /* ---------- A7. First run ---------- */
  const sentFacts = (who) => `<dl class="facts">
      <div><dt>Sent</dt><dd>Your question and its thread, with the files, instructions and memories used there.</dd></div>
      <div><dt>Never sent</dt><dd>Your account details, payment details or other threads.</dd></div>
      <div><dt>Training</dt><dd>${who ? 'Its terms with us rule out' : 'Their terms with us rule out'} training on what you send.</dd></div>
    </dl>`;
  const FIRST = ['anthropic', 'openai', 'google'];
  const allowLabel = (on) => (on.length === 0 ? 'Allow all three' : `Allow ${listed(on.map((c) => COMPANIES[c].name))}`);
  const companyRow = (c, on) => `<button class="company" role="switch" aria-checked="${!!on}" data-company="${c}"><span><strong>${COMPANIES[c].name}</strong><small>${COMPANIES[c].makes}</small></span><i></i></button>`;
  const first = {
    welcome: (c) => `<div class="welcome"><div class="welcome-art"><span class="wordmark">Prism</span>${P.topicHTML(P.DIFF3.topics[0], 3).replace(/(<h3[\s\S]*?<\/h3>)([\s\S]*?<\/svg>)/, '$2$1').replace(/<button class="quote"[^>]*>/g, '<p class="quote">').replace(/<\/button>/g, '</p>')}</div></div>`,
    welcomeFoot: () => `<h1>Ask several AI models at once and see where they differ.</h1><button class="btn btn-main" data-act="first-signin"><span>Get started</span></button>`,
    /* iPhone lists Apple first; Android lists Google first. Both stores expect the buttons their own sign-in kits supply. */
    signin: (c, o) => { const way = (w) => `<button class="btn btn-way" data-act="first-way" data-way="${w}" ${o && o.offline ? 'disabled' : ''}>Continue with ${w}</button>`; const ways = c.os === 'android' ? ['Google', 'email', 'Apple'] : ['Apple', 'Google', 'email']; return `${o && o.offline ? `<div class="inline-error is-calm is-flush">${icon('offline', 'small')}<p>You’re offline. Signing in needs a connection.</p></div>` : ''}<div class="ways">${ways.map(way).join('')}</div><p class="terms">By continuing you confirm you are 18 or over and accept the <button class="link" data-act="none">Terms</button>.</p><p class="terms"><button class="link" data-act="none">Privacy policy</button></p>`; },
    email: (o) => `<div class="first"><h1>What’s your email?</h1><p>We’ll send a code. There’s no password to remember.</p>${fieldBox({ label: 'Email', value: o && o.value, caret: 1, live: o && o.live, type: 'email', attr: 'data-first="email"' })}</div>`,
    code: (o) => { o = o || {}; const v = (o.value || '').padEnd(6); return `<div class="first"><h1>Enter the code we emailed you</h1><p>Six digits. It works for 10 minutes.</p><div class="codebox ${o.wrong ? 'is-wrong' : ''}">${[...v].map((d, i) => `<i class="${i === (o.value || '').length ? 'is-next' : ''}">${d.trim()}</i>`).join('')}${o.live ? '<input class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="Six-digit code" data-first="code">' : ''}</div>${o.wrong ? `<div class="inline-error is-flush" role="alert">${icon('alert', 'small')}<p>That code doesn’t match. Check the latest email, or send a new one.</p></div>` : ''}<p>${btn(o.wrong ? 'Send a new code' : 'Send another code', 'btn-quiet is-flush', 'data-act="first-resend"')}</p></div>`; },
    companies: (o) => { const on = (o && o.on) || []; return `<div class="first first-ask"><h1>Which AI companies can answer you?</h1><p>Prism passes each question to one of them, or to several when you compare. Nothing is sent until you say yes.</p><div class="companies">${FIRST.map((c) => companyRow(c, on.includes(c))).join('')}</div>${sentFacts()}<p><button class="link" data-act="first-details">How each company treats your messages</button></p><div class="ask-yes"><button class="btn btn-main" data-act="first-allow"><span>${allowLabel(on)}</span></button><button class="btn btn-quiet" data-act="first-no">Not now</button><p class="foot-line">Change this any time in Settings, under Privacy.</p></div></div>`; },
    details: () => `${FIRST.map((c) => `<section class="detail"><h3>${COMPANIES[c].name}</h3><dl class="facts"><div><dt>Answers with</dt><dd>${ORDER.filter((m) => MODELS[m].co === c).map((m) => MODELS[m].name).join(', ')}</dd></div><div><dt>Kept for</dt><dd>Up to 30 days, to look for abuse. Then deleted.</dd></div><div><dt>Training</dt><dd>Not allowed</dd></div></dl><button class="link" data-act="none">${COMPANIES[c].name}’s terms</button></section>`).join('')}<p class="detail-note">If we add another company, you’ll be asked before anything goes to it.</p>`,
    /* Saying no still leaves something worth reading, and nothing is sent to anyone. */
    noHome: () => `<div class="home-empty"><h1>Look around first.</h1><p>These were made earlier, so reading them sends nothing.</p><div class="tasks"><button class="task" data-sample="compare">${icon('compare')}<span>Read three answers to one pricing question</span></button><button class="task" data-sample="source">${icon('source')}<span>Check an answer against its PDF</span></button><button class="task" data-sample="output">${icon('output')}<span>Read a document saved from an answer</span></button></div></div>`,
    noNote: () => note('', '', 'To ask your own question, <strong>choose who can answer.</strong> Your draft stays here.', btn('Choose companies', '', 'data-act="first-companies"')),
    notifyAsk: (secs) => `<section class="ask-notify" aria-label="Notifications"><h3>Know when an answer is ready</h3><p>That one took ${secs || 31} seconds. Next time, put the phone away and Prism will tell you when it’s done. It won’t send anything else.</p><div class="btn-set">${btn('Notify me', '', 'data-act="notify-yes"')}${btn('Not now', 'btn-quiet', 'data-act="notify-no"')}</div></section>`,
    spent: () => note('stop', 'alert', 'Your $1 of starter credit is used up. Everything here stays, and reading is free.', btn('See plans and credit', '', 'data-act="none"') + btn('Use own key', '', 'data-act="none"')),
  };
  function fieldBox(o) {
    return `<label class="fieldbox ${o.caret ? 'is-focused' : ''}"><span>${o.label}</span>${o.live ? `<input type="${o.type || 'text'}" value="${esc(o.value || '')}" autocomplete="off" ${o.attr || ''}>` : `<b>${o.value ? esc(o.value) : ''}${o.caret ? '<i class="caret"></i>' : ''}</b>`}</label>`;
  }
  /* The phone's own permission box, drawn only to show the order of things. */
  const systemAsk = (c) => (c.os === 'android'
    ? `<div class="scrim"></div><div class="sysbox is-android" role="alertdialog" aria-label="System question">${icon('bell')}<p>Allow <b>Prism</b> to send you notifications?</p><button data-act="sys-yes">Allow</button><button data-act="sys-no">Don’t allow</button></div>`
    : `<div class="scrim"></div><div class="sysbox" role="alertdialog" aria-label="System question"><p><b>“Prism” Would Like to Send You Notifications</b></p><p>Notifications may include alerts, sounds, and icon badges. These can be configured in Settings.</p><div><button data-act="sys-no">Don’t Allow</button><button data-act="sys-yes">Allow</button></div></div>`);

  /* ---------- B1. What the model saw ---------- */
  const SAW = {
    first: { model: 'sonnet', kind: 'file', none: 'No memories and no earlier messages were used.', items: [
      { id: 'ins', name: 'Instructions from Pricing research', sub: '“Be direct. Quote the notes when you can.”', words: 240, icon: 'folder' },
      { id: 'pdf', name: 'interviews.pdf', sub: 'All 22 pages. The answer quotes 4, 9 and 17', words: 6800, icon: 'file', page: 1 },
      { id: 'msg', name: 'Your message', sub: 'The one this answers', words: 18, icon: 'draft', fixed: 1 }] },
    later: { model: 'sonnet', kind: 'follow', short: '12 earlier messages were shortened to fit. You still have the originals.', items: [
      { id: 'ins', name: 'Instructions from Pricing research', sub: '“Be direct. Quote the notes when you can.”', words: 240, icon: 'folder' },
      { id: 'pdf', name: 'interviews.pdf', sub: 'All 22 pages', words: 6800, icon: 'file' },
      { id: 'mem', name: 'Memory: prefers short answers', sub: 'Remembered 2 December', words: 9, icon: 'remember' },
      { id: 'sum', name: '12 earlier messages, shortened', sub: 'Read the short version', words: 480, icon: 'collapse', link: 1 },
      { id: 'rec', name: '8 recent messages', sub: 'In full, with your question', words: 6260, icon: 'draft', fixed: 1 }] },
  };
  const pct = (x) => (x < 0.01 ? 'under 1%' : Math.round(x * 100) + '%');
  function sawBody(kind, out) {
    const s = typeof kind === 'string' ? SAW[kind] : kind, total = s.items.reduce((t, i) => t + i.words, 0); out = out || [];
    return `<p class="caption">${total.toLocaleString('en-GB')} words, in the order it read them.${s.items.every((i) => i.fixed) ? '' : ' Leave something out, then ask again to see what changes.'}</p>${s.short ? `<div class="inline-error is-calm is-flush">${icon('alert', 'small')}<p>${s.short}</p></div>` : ''}<ul class="saw">${s.items.map((i) => { const off = out.includes(i.id); return `<li class="${off ? 'is-out' : ''}"><div class="saw-main"><strong>${P.breakName(i.name)}</strong><small>${off ? 'Left out next time' : i.link ? `<button class="link" data-act="none">${i.sub}</button>` : i.sub}</small></div><span class="saw-share">${pct(i.words / total)}</span>${i.fixed ? '<span class="saw-gap"></span>' : iconBtn(off ? 'plus' : 'minus', off ? `Put back ${i.name}` : `Leave out ${i.name}`, '', `data-leave="${i.id}"`)}<i class="share" style="--share:${Math.max(0.6, (i.words / total) * 100).toFixed(1)}%" aria-hidden="true"></i></li>`; }).join('')}</ul>${s.none ? `<p class="saw-none">${s.none}</p>` : ''}`;
  }
  function sawFoot(kind, out) {
    const s = typeof kind === 'string' ? SAW[kind] : kind, gone = s.items.filter((i) => (out || []).includes(i.id));
    if (s.items.every((i) => i.fixed)) return '';
    if (!gone.length) return '';
    const cost = gone.some((i) => i.id === 'pdf') ? (s.kind === 'file' ? about(PRICE[s.model].short) : 'about $0.01') : about(PRICE[s.model][s.kind]);
    return `<button class="btn btn-main" data-act="saw-retry"><span>Ask again without ${gone.length === 1 ? (gone[0].id === 'pdf' ? 'the PDF' : gone[0].id === 'ins' ? 'the instructions' : gone[0].id === 'mem' ? 'the memory' : 'the older messages') : plural(gone.length, 'item')}<small>${cost}</small></span></button>`;
  }

  /* ---------- B2. Receipt ---------- */
  const textOf = (blocks) => plain(blocks.map((b) => (b.items ? b.items.join(' ') : b.x || '')).join(' ')).replace(/<[^>]+>/g, ' ');
  const countWords = (t) => (plain(t).match(/\S+/g) || []).length;
  const wrote = (blocks) => `Wrote ${countWords(textOf(blocks))} words`;
  /* The parts are shown to a tenth of a cent so they add up to the total. */
  const part = (x) => '$' + x.toFixed(3);
  const RECEIPTS = {
    plain: { id: 'sonnet', by: 'Auto chose it: 22-page source, needs careful reading.', time: '9.4 seconds, at 09:37', rows: [['Read 7,058 words', 0.028], [wrote(ANSWERS.sonnet), 0.002]], total: 0.03, said: 'about $0.03' },
    chosen: { id: 'opus', by: 'You chose it.', time: '31 seconds, at 09:37', rows: [['Read 7,058 words', 0.138], [wrote(ANSWERS.opus), 0.012]], total: 0.15, said: 'about $0.15' },
    follow: { id: 'sonnet', by: 'Auto chose it: follow-up, same source.', time: '5.2 seconds, at 09:39', rows: [['Read 7,146 words, most at a lower price', 0.015], [wrote(ANSWERS.follow), 0.005]], total: 0.02, said: 'about $0.02' },
    short: { id: 'haiku', by: 'Auto chose it: short question.', time: '1.1 seconds, at 09:39', rows: [['Read 13 words', 0.001], [wrote(ANSWERS.stock), 0.001]], total: 0.002, said: 'under $0.01' },
    combined: { id: 'sonnet', by: 'It wrote one answer from your three.', time: '10.2 seconds, at 09:39', rows: [['Read the PDF and 3 answers', 0.036], [wrote(ANSWERS.combined), 0.004]], total: 0.04, said: 'about $0.04', before: 'The three answers cost $0.10 before this, and the differences under $0.01.' },
    fallback: { id: 'sonnet', by: 'Opus was unavailable. Sonnet answered instead, at Sonnet’s price.', time: '9.4 seconds, at 09:37', rows: [['Read 7,058 words', 0.028], [wrote(ANSWERS.sonnet), 0.002]], total: 0.03, said: 'about $0.15' },
    stopped: { id: 'sonnet', by: 'You stopped it. You paid for what arrived.', time: '4.1 seconds, at 09:37', rows: [['Read 7,058 words', 0.028], ['Wrote 26 words', 0.001]], total: 0.029, said: 'about $0.03' },
    key: { id: 'sonnet', by: 'Auto chose it: 22-page source, needs careful reading.', time: '9.4 seconds, at 09:37', rows: [['Read 7,058 words', 0.028], [wrote(ANSWERS.sonnet), 0.002]], total: 0.03, said: 'about $0.03', key: 1 },
  };
  function receiptBody(r, o) {
    o = Object.assign({ left: '$6.20' }, o); const R = typeof r === 'string' ? RECEIPTS[r] : r, M = MODELS[R.id];
    const same = R.said.endsWith(money(R.total)) || R.said === money(R.total);
    return `<p class="sum"><strong>${money(R.total)}</strong></p><dl class="facts is-wide">
      <div><dt>Model</dt><dd><b>${M.name}</b><br>${R.by}</dd></div>
      <div><dt>Time</dt><dd>${R.time}</dd></div>
      <div><dt>Cost</dt><dd><ul class="parts">${R.rows.map(([w, x]) => `<li><span>${w}</span><span>${part(x)}</span></li>`).join('')}<li class="is-total"><span>Total</span><span>${money(R.total)}</span></li></ul>${R.before ? `<small>${R.before}</small>` : ''}</dd></div>
      <div><dt>Before</dt><dd>You were told ${R.said}${same ? '.' : `, and paid ${money(R.total)}.`}</dd></div>
      <div><dt>Paid from</dt><dd>${R.key ? 'Your own Anthropic key. Prism charged nothing.' : `${o.from || 'This month’s allowance'}. ${o.left} left.`}</dd></div></dl>`;
  }
  const receiptFoot = () => `<button class="btn" data-act="retry-with">Ask another model</button><button class="btn btn-quiet" data-act="saw">What the model saw</button>`;

  /* ---------- B3. Output ---------- */
  const OUT = {
    title: 'Pricing recommendation',
    blocks: [
      { id: 'a', t: 'p', x: 'Charge by usage, with a monthly minimum of $20 and a cap the customer sets.' },
      { id: 'b', t: 'h', x: 'Why usage' },
      { id: 'c', t: 'p', x: 'Nine of twelve people described their use as bursty: two heavy weeks at quarter end, then almost nothing. Seat pricing would charge them for the quiet weeks.' },
      { id: 'd', t: 'h', x: 'Why a minimum' },
      { id: 'e', t: 'p', x: 'Three finance leads said an unpredictable bill would stop the purchase. The minimum gives them a number to budget and the cap gives them a ceiling. A finance lead can work out next month’s bill from the price page alone.' },
      { id: 'f', t: 'h', x: 'What we don’t know yet' },
      { id: 'g', t: 'p', x: 'All twelve people work at small companies. Show these prices to two larger ones before publishing them.' },
    ],
    ask: 'Shorter, and lead with the number',
    better: 'A $20 minimum gives finance leads a number to budget, and the cap gives them a ceiling. Either one removes the surprise bill that three of them said would stop the purchase.',
    versions: [
      { n: 4, what: 'You edited the first line', when: 'Today, 09:40', cost: '' },
      { n: 3, what: 'Sonnet shortened ‘Why usage’', when: 'Today, 09:39', cost: 'under $0.01' },
      { n: 2, what: 'Sonnet added headings and reasons', when: 'Today, 09:39', cost: 'about $0.01' },
      { n: 1, what: 'Saved from Sonnet’s answer', when: 'Today, 09:38', cost: '' },
    ],
  };
  /* What each earlier version said where it differs from the newest one. */
  const OLD = {
    a: 'Charge by usage, with a monthly minimum.',
    c: 'Nine of twelve people described their use as bursty. They work hard for two weeks at the end of each quarter and then hardly open the product. Seat pricing would charge them for those quiet weeks too, which several of them said would feel unfair.',
  };
  const past = (ids) => OUT.blocks.map((b) => (ids.includes(b.id) ? Object.assign({}, b, { x: OLD[b.id] }) : b));
  /* An answer turned into document blocks. Sources stay with the answer it came from. */
  function plain(s) { return s.replace(/<<\w+\||>>| \[\d+\]| \{[\d,]+\}/g, ''); }
  const toBlocks = (blocks) => blocks.flatMap((b) => (b.items ? b.items.map((x) => ({ t: 'li', x: plain(x) })) : b.x && b.t !== 'raw' ? [{ t: b.t === 'h' ? 'h' : 'p', x: plain(b.x) }] : [])).map((b, i) => Object.assign({ id: 'b' + i }, b));
  OUT.versions[0].blocks = OUT.blocks; OUT.versions[1].blocks = past(['a']); OUT.versions[2].blocks = past(['a', 'c']); OUT.versions[3].blocks = toBlocks(ANSWERS.sonnet);
  function outputBody(o) {
    o = o || {};
    return `<div class="doc" ${o.edit ? 'contenteditable="true" role="textbox" aria-multiline="true" aria-label="Document text"' : ''}>${(o.blocks || OUT.blocks).map((b, i, all) => {
      const tag = b.t === 'h' ? 'h2' : 'p'; let x = esc(b.x).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
      if (o.select === b.id) x = `<span class="selection">${x}</span>`;
      if (o.change === b.id) return `<div class="change" role="group" aria-label="Suggested change"><del>${x}</del><ins>${esc(o.better || OUT.better)}</ins>${o.done ? '' : `<div class="btn-set">${btn('Use this', 'is-solid-btn', 'data-act="change-keep"')}${btn('Put it back', 'btn-quiet', 'data-act="change-undo"')}</div>`}</div>`;
      if (b.t === 'li') return `${!all[i - 1] || all[i - 1].t !== 'li' ? '<ul>' : ''}<li dir="auto" data-block="${b.id}">${x}</li>${!all[i + 1] || all[i + 1].t !== 'li' ? '</ul>' : ''}`;
      return `<${tag} dir="auto" data-block="${b.id}">${x}${o.caretAt === b.id ? '<i class="caret"></i>' : ''}</${tag}>`;
    }).join('')}</div>`;
  }
  const outputDock = (o) => `<div class="out-dock"><button class="reply" data-act="out-ask"><span>Ask for a change</span></button><button class="btn" data-act="out-edit">Edit</button>${iconBtn('versions', 'Versions', '', 'data-act="out-versions"')}${iconBtn('share', 'Share or export', '', 'data-act="out-share"')}</div>`;
  const outputTools = () => `<div class="out-tools" role="toolbar" aria-label="Formatting">${iconBtn('undo', 'Undo', '', 'data-act="fmt-undo"')}${iconBtn('bold', 'Bold', '', 'data-act="fmt-bold"')}${iconBtn('heading', 'Heading', '', 'data-act="fmt-heading"')}${iconBtn('list', 'List', '', 'data-act="fmt-list"')}<span class="grow"></span><button class="text-btn is-solid" data-act="out-done">Done</button></div>`;
  const outputAsk = (o) => `<div class="out-ask">${note('inline', 'output', `<strong>Changing:</strong> ${esc((o && o.quote) || 'Three finance leads said an unpredictable bill…')}`, btn('Cancel', 'btn-quiet', 'data-act="ask-cancel"'))}${P.composer({ text: o && o.text, caret: 1, focus: 1, live: o && o.live, placeholder: 'What should change?', mode: 'Auto', send: o && (o.text || o.live) ? 'on' : 'off', estimate: 'under $0.01' }).replace('data-act="send"', 'data-act="change-send"')}</div>`;
  const versionsBody = (at, list) => (list || OUT.versions).map((v) => `<button class="option pick" role="radio" aria-checked="${v.n === at}" data-version="${v.n}"><i class="radio"></i><span>${strong(`Version ${v.n}`, v.n === at)}<small>${v.what}</small><small>${v.when}${v.cost ? ', ' + v.cost : ''}</small></span></button>`).join('');
  /* What changed is shown by a line through and a line under, so it never depends on colour. */
  function wordsApart(was, now) {
    const A = was.split(' '), B = now.split(' '); let i = 0, j = 0;
    while (i < A.length && i < B.length && A[i] === B[i]) i++;
    while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++;
    if (i + j < Math.min(A.length, B.length) / 2) return null;
    const cut = (W) => W.slice(i, W.length - j).join(' '), d = cut(A), n = cut(B);
    return `${esc(A.slice(0, i).join(' '))} ${d ? `<del>${esc(d)}</del> ` : ''}${n ? `<ins>${esc(n)}</ins> ` : ''}${esc(A.slice(A.length - j).join(' '))}`.trim();
  }
  function versionDiff(was, now) {
    was = was || OUT.versions[2].blocks; now = now || OUT.blocks; let n = 0;
    const tag = (b, x) => (b.t === 'h' ? `<h2>${x}</h2>` : b.t === 'li' ? `<ul><li>${x}</li></ul>` : `<p>${x}</p>`);
    const gone = was.filter((b) => !now.some((x) => x.id === b.id));
    const html = now.map((b) => {
      const old = was.find((x) => x.id === b.id);
      if (old && old.x === b.x) return tag(b, esc(b.x));
      n++; const near = old && wordsApart(old.x, b.x);
      return near ? tag(b, near) : (old ? tag(old, `<del>${esc(old.x)}</del>`) : '') + tag(b, `<ins>${esc(b.x)}</ins>`);
    }).join('') + gone.map((b) => { n++; return tag(b, `<del>${esc(b.x)}</del>`); }).join('');
    versionDiff.count = n; return `<div class="doc is-diff">${html}</div>`;
  }
  const versionBar = (o) => { o = Object.assign({ from: 2, to: 4, n: 2 }, o); return `<div class="findbar" role="group" aria-label="Comparing versions"><span><strong>Version ${o.from} to ${o.to}</strong> ${plural(o.n, 'change')}</span>${iconBtn('up', 'Previous change', '', `data-act="change-prev" ${o.n > 1 ? '' : 'disabled'}`)}${iconBtn('down', 'Next change', '', `data-act="change-next" ${o.n > 1 ? '' : 'disabled'}`)}</div><div class="out-dock">${btn(`Go back to version ${o.from}`, 'grow-btn', 'data-act="version-restore"')}${btn('Done', '', 'data-act="version-done"')}</div>`; };
  const shareBody = (onWeb) => `${[['copy', 'Copy as text', 'Headings and lists kept'], ['file', 'Save as PDF', ''], ['file', 'Save as Word document', ''], ['file', 'Save as Markdown', ''], ...(onWeb ? [] : [['share', 'Send with another app', 'Opens your phone’s own share sheet']])].map(([i, w, s]) => `<button class="option" data-act="${i === 'copy' ? 'out-copy' : 'none'}">${icon(i)}<span><strong>${w}</strong>${s ? `<small>${s}</small>` : ''}</span></button>`).join('')}`;

  /* ---------- B8. Source ---------- */
  const PAGES = [
    { n: 4, h: 'Interview 3. Founder, 8 people', x: ['What does a normal month look like? We live in it for two weeks at quarter end. [[Then nobody logs in for a month. It’s bursty, I suppose.]] If you charged me for every chair I’d cancel in between.', 'How do you decide what to spend on tools? I look at what we used, not at who has a login. Half the logins are people who left.', 'What would make you stop? A bill I can’t explain to my co-founder.'] },
    { n: 9, h: 'Interview 7. Engineer, 6 people', x: ['How should we charge for this? [[Seats? Nobody here thinks in seats.]] We share one login, if I’m honest.', 'And when a month is quiet? Then I’d expect to pay less that month.'] },
    { n: 17, h: 'Interview 11. Finance, 22 people', x: ['Who signs? [[I’m the finance lead, so I sign. I can’t sign for a bill I can’t predict.]] Give me a ceiling and I’ll stop asking about the rest.', 'Would a minimum bother you? Not if it’s small, and the same every month.'] },
  ];
  const CITES = { 1: 4, 2: 17, 3: 9 };
  function sourceBody(o) {
    o = o || {}; const words = o.q ? [o.q] : []; let seen = 0;
    const text = (s) => s.split(/\[\[|\]\]/).map((seg, i) => { const h = hilite(seg, words).replace(/<mark>/g, () => `<mark class="${++seen === (o.i || 1) ? 'is-here' : ''}">`); return i % 2 && !o.q ? `<mark class="is-cited">${h}</mark>` : h; }).join('');
    return `<div class="pages">${PAGES.map((p) => `<section class="page" data-page="${p.n}" ${o.only && o.only !== p.n ? 'hidden' : ''}><p class="page-n">Page ${p.n} of 22</p><h2>${text(p.h)}</h2>${p.x.map((s) => `<p>${text(s)}</p>`).join('')}</section>`).join('')}</div>`;
  }
  const countIn = (q) => (q ? PAGES.flatMap((p) => [p.h, ...p.x]).join(' ').toLowerCase().split(q.toLowerCase()).length - 1 : 0);
  const sourceDock = (o) => `<div class="src-dock">${o && o.q ? findBar({ q: o.q, i: o.i || 1, n: countIn(o.q) }) : `<div class="fchips" role="group" aria-label="Passages this answer quotes">${Object.entries(CITES).map(([c, p]) => fchip(`${c}, page ${p}`, (o ? o.page || 4 : 4) === p, `data-page-to="${p}"`)).join('')}</div>`}${searchBox({ q: o && o.q, live: o && o.live, caret: o && o.caret, placeholder: 'Search in this file', attr: 'data-find="source"' })}</div>`;

  /* ---------- B9. Share into Prism ---------- */
  const SHARED = ['Q3 churn review.pdf', '14 pages'];
  function shareSheet(state, c, file) {
    file = file || SHARED;
    const android = c.os === 'android';
    const chip = (sub, o) => `<div class="chips is-flush"><span class="chip ${(o && o.cls) || ''}">${icon('file', 'small')}<span><strong>${P.fileName(file[0])}</strong><small>${sub}</small></span>${(o && o.btn) || ''}${o && o.p ? `<progress max="100" value="${o.p}"></progress>` : ''}</span></div>`;
    const ask = (o) => P.composer(Object.assign({ placeholder: 'Ask about this', mode: 'Auto', chips: chip(file[1]).replace('<div class="chips is-flush">', '').replace(/<\/div>$/, '') }, o));
    const told = (ic, title, text, b) => `<div class="told" role="status">${ic ? icon(ic) : ''}<h3>${title}</h3><p>${text}</p>${b ? `<div class="btn-set">${b}</div>` : ''}</div>`;
    const q = 'Which customers left, and what did they say first?';
    const body = {
      ready: ask({ text: q, caret: 1, focus: 1, send: 'on', estimate: file[2] || 'about $0.02' }),
      empty: ask({ caret: 1, focus: 1, send: 'off' }),
      uploading: `${chip('1.2 of 2.6 MB', { p: 46 })}${told('', 'Sending', 'You can go back to what you were doing. This carries on by itself.')}`,
      sent: told('check', 'Sent', 'You’ll find the answer in Prism, under Recent.'),
      saved: told('clock', 'Saved to send later', 'You’re offline. Your question and the file go as soon as you reconnect.'),
      low: `${ask({ text: q, focus: 1, send: 'off', note: note('stop', 'alert', 'This would cost about $0.02 and you have $0.01 left.', btn('Add credit in Prism', '', 'data-act="none"')) })}`,
      failed: `${chip('Didn’t upload', { cls: 'is-failed', p: 0 })}${told('', 'The file didn’t upload', 'The connection dropped at 1.2 MB. Your question is saved.', btn('Try again') + btn('Send it later', 'btn-quiet'))}`,
      setup: told('', 'Open Prism to finish setting up', 'You haven’t chosen who can answer you yet. Your file and question will be waiting there.', btn('Open Prism')),
    }[state];
    const closes = ['sent', 'saved'].includes(state);
    return `<div class="scrim"></div><div class="sheet share-sheet" role="dialog" aria-label="Ask Prism"><div class="grabber"></div><div class="sheet-head">${android || closes ? '' : '<button class="text-btn">Cancel</button>'}<h2>Prism</h2>${android || closes ? '' : '<span class="head-gap"></span>'}</div><div class="sheet-body">${body}</div></div><div class="homebar on-sheet"></div>`;
  }
  /* Somebody else's app, drawn plainly so nobody takes it for ours. */
  const hostApp = () => `<div class="host" aria-hidden="true"><div class="host-bar">Q3 churn review.pdf</div><div class="host-page"><h4>Q3 churn review</h4><p>Forty-one customers left between July and September. Eleven of them told us why in their first message, and nine of those eleven named the same thing.</p><p>We grouped the reasons by what the customer said first, not by what support wrote down afterwards.</p></div></div>`;

  /* ---------- B10. Notifications ---------- */
  const NOTES = {
    answer: [T.main, 'Your answer is ready'],
    comparison: [T.main, 'Your comparison is ready'],
    stopped: [T.pg, 'Your answer stopped early'],
    unsent: [LONG, 'Not sent yet. Open Prism to send it.'],
    temp: ['', 'Your answer is ready'],
  };
  const noteCard = (k, when) => { const [t, x] = Array.isArray(k) ? k : NOTES[k]; return `<button class="push" data-push="${Array.isArray(k) ? 'own' : k}"><span class="push-app"><i class="push-icon" aria-hidden="true"></i>Prism<time>${when || 'now'}</time></span>${t ? `<strong>${t}</strong>` : ''}<span>${x}</span></button>`; };
  const lockScreen = (c, kinds) => `<div class="lock" data-os="${c.os}"><div class="lock-time"><span>Thursday 17 December</span><strong>9:41</strong></div><div class="pushes">${kinds.map((k, i) => noteCard(k, ['now', '2 min ago', '4 min ago', 'Tue'][i])).join('')}</div></div>`;

  /* ---------- B11. Report ---------- */
  const REASONS = ['Dangerous or illegal', 'Hateful or cruel', 'Sexual', 'Shares someone’s private details', 'Wrong or made up', 'Something else'];
  const reportBody = (on) => `<p class="caption">What’s wrong with it?</p><div role="radiogroup" aria-label="Reason">${REASONS.map((r) => `<button class="option pick" role="radio" aria-checked="${r === on}" data-reason="${r}"><i class="radio"></i><span>${strong(r, r === on)}</span></button>`).join('')}</div>`;
  function reportMore(o) {
    o = Object.assign({ reason: 'Wrong or made up', you: P.USER_TEXT, model: 'sonnet', answer: 'sonnet', file: true }, o);
    const text = o.said || (o.blocks || ANSWERS[o.answer] || []).map((b) => (b.items ? b.items.join(' ') : b.x)).join(' ').replace(/<<\w+\||>>| \[\d+\]| \{[\d,]+\}/g, '');
    return `<div class="reason-line"><strong>${o.reason}</strong><button class="link" data-act="report-back">Change</button></div>
      <label class="fieldbox is-tall"><span>Anything to add? You can skip this.</span>${o.live ? '<textarea rows="3" data-report-note></textarea>' : `<b>${o.note ? esc(o.note) : ''}</b>`}</label>
      <h3 class="will-send">What we’ll receive</h3><div class="sending"><p><b>You asked</b>${esc(o.you)}</p><p><b>${o.label || MODELS[o.model].name + ' answered'}</b>${esc(text)}</p></div>
      <p class="caption">Only this question and this answer${o.file ? '. Not interviews.pdf, and not the rest of the thread' : ', not the rest of the thread'}.</p>`;
  }
  const reportFoot = () => '<button class="btn btn-main" data-act="report-send"><span>Send report</span></button>';
  const reportThanks = (o) => `<div class="told"><h3>${o && o.offline ? 'Saved. It sends when you reconnect.' : 'Thank you. A person will read this.'}</h3><p>We aim to reply by email within 24 hours and say what we did. The answer stays in your thread unless you hide it.</p></div>`;
  const reportThanksFoot = () => `<button class="btn" data-act="report-hide">Hide this answer</button><button class="btn btn-quiet" data-act="close-sheet">Done</button>`;

  window.Flows = { textOf, countWords, MODES, ORDER, FILTERS, PICK, pickerBody, pickerFoot, pickerMatches, askCompany, PROJECTS, LIB, RECENT_SEARCHES, runSearch, searchBody, searchFoot, searchBox, hitHTML, hilite, findBar, fchip, toggle, THREADS, TITLES: T, first, FIRST, allowLabel, systemAsk, SAW, sawBody, sawFoot, RECEIPTS, receiptBody, receiptFoot, OUT, toBlocks, plain, outputBody, outputDock, outputTools, outputAsk, versionsBody, versionDiff, versionDiffCount: () => versionDiff.count, versionBar, shareBody, PAGES, CITES, sourceBody, sourceDock, countIn, SHARED, shareSheet, hostApp, NOTES, noteCard, lockScreen, REASONS, reportBody, reportMore, reportFoot, reportThanks, reportThanksFoot };
})();
