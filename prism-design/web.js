/* Prism on the web: the same parts as the phone, arranged for a wide screen and a keyboard. */
(function () {
  'use strict';
  const P = window.Prism, F = window.Flows, S = window.Screens, X = window.Samples;
  const { icon, mark, esc, MODELS, COMPANIES, PRICE } = P, { SAMPLE, WORDS, blocksFor, makeAns } = X;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const web = $('#web'), side = $('#side'), main = $('#main'), panel = $('#panel');
  const q = new URLSearchParams(location.search);
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const CMD = MAC ? '⌘' : 'Ctrl+', SHIFT = MAC ? '⇧' : 'Shift+';
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phoneLayout = () => matchMedia('(max-width: 47.4375em)').matches;
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize), token = (n) => { const v = getComputedStyle(web).getPropertyValue(n); return parseFloat(v) * (/rem/.test(v) ? rem() : 1); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (t) => { $('#live').textContent = ''; requestAnimationFrame(() => { $('#live').textContent = t; }); };
  /* Larger browser text gets the same rearranged parts as the phone's large text. */
  function textSize() { const k = rem() / 16; web.classList.toggle('is-large', k >= 1.5); web.classList.toggle('is-mid', k >= 1.15 && k < 1.5); }
  textSize();
  let instant = true; /* anything opened from the keyboard appears at once */

  const theme = q.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  if (q.get('side') === '0') web.classList.add('no-side');

  /* Speaks for the prototype, never for Prism: a striped strip in the corner, not a toast. */
  let benchT;
  function bench(text) {
    let b = $('.web-bench'); if (!b) { b = document.createElement('div'); b.className = 'web-bench'; b.setAttribute('role', 'status'); document.body.append(b); }
    b.innerHTML = `<b>Prototype</b> ${esc(text)}`; b.hidden = false; clearTimeout(benchT); benchT = setTimeout(() => { b.hidden = true; }, 6000);
  }
  const notYet = (what) => bench(`${what || 'That'} comes in a later pass.`);

  /* ---------- Money. One balance, spent in the same order as on the phone: allowance, then credit. ---------- */
  const low = q.get('balance') ? +q.get('balance') : null;
  const st = { allowance: low != null ? low : 4.7, credit: low != null ? 0 : 1.5, allowed: ['anthropic', 'openai', 'google'], fav: ['sonnet', 'sol'], mode: 'Auto', temp: false };
  const left = () => st.allowance + st.credit, dollars = (x) => '$' + Math.max(0, x).toFixed(2);
  const paidFrom = () => (st.allowance > 0.0005 ? 'This month’s allowance' : 'Credit you added');
  function pay(x) { const a = Math.min(st.allowance, x); st.allowance -= a; st.credit = Math.max(0, st.credit - (x - a)); const b = $('.side-foot .balance'); if (b) b.firstChild.nodeValue = dollars(left()) + ' left'; }
  const cannot = (cost) => (cost > left() + 1e-9 ? (toast(`That would cost ${P.about(cost)} and you have ${dollars(left())} left.`), true) : false);

  /* ---------- Threads ---------- */
  const newThread = (o) => Object.assign({ title: '', sub: '', file: false, turns: [], before: '', draft: '', attach: null, live: null, pending: null, streaming: null, token: null, replying: null, editing: null, branching: null, saved: null, find: null, temp: false, sel: -1 }, o);
  const mainThread = () => newThread({ title: S.TITLE, sub: 'Pricing research', file: true, turns: [{ text: SAMPLE, file: true, kind: 'file', ans: makeAns('sonnet', 'file', S.WHY, { at: '09:37' }) }] });
  /* Ready-made threads that the sidebar and Search can open. */
  function canned(id) {
    const x = F.THREADS[id];
    if (x && x.waiting) return newThread({ title: x.title, sub: x.sub, turns: [{ text: x.you, kind: 'short', p: P.plan('Auto', 'short', st.allowed), waiting: true }] });
    if (x) return newThread({ title: x.title, sub: x.sub, draft: x.draft || '', before: `<div class="turn">${P.message(x.you, { file: x.file })}<article class="answer">${P.prose(x.a)}<div class="answer-foot">${P.receipt(x.r[0], x.r[1], x.r[2], { full: true })}${P.actions('ios')}</div></article></div>` });
    const tmp = document.createElement('div'); tmp.innerHTML = S.groups.flatMap((g) => g.items).find((s) => s.id === id).r({ os: 'ios' });
    return newThread({ title: $('.bar-title strong', tmp).textContent, sub: $('.bar-title span', tmp)?.textContent || '', file: id === 'thread-summary', before: `<div class="turn">${$('.thread', tmp).innerHTML}</div>` });
  }
  let T = newThread(), view = 'thread';
  const C = { on: false };
  let order = [];

  /* ---------- Sidebar: Home, arranged for a mouse ---------- */
  const R = S.home.RECENT;
  const home = {
    edit: null,
    cont: { id: 'sum', open: 'thread-summary', title: R[2].title, area: 'Pricing research', sub: 'On your phone, 12 min ago', time: '09:29' },
    pinned: [Object.assign({}, S.home.PINNED[0], { id: 'p0', open: 'thread-offer', area: 'Hiring' })],
    rows: [
      Object.assign({}, R[0], { id: 'r0', open: 'thread-code', area: 'Mobile app rewrite' }),
      Object.assign({}, R[1], { id: 'r1', open: 'thread-enterprise', area: 'Pricing research' }),
      { id: 'main', open: 'main', title: S.TITLE, sub: 'Pricing research', area: 'Pricing research', time: '09:37' },
      Object.assign({}, R[3], { id: 'r3', open: 'thread-long', area: 'Mobile app rewrite' }),
    ],
  };
  const allRows = () => [...home.pinned, ...home.rows];
  function rowLook(r) {
    const t = r.T, o = { id: r.id, title: esc(t ? t.title : r.title), time: r.time };
    if (!t) return Object.assign(o, { sub: r.sub, icon: r.icon, cls: r.cls });
    const last = t.turns[t.turns.length - 1];
    if (t.live) return Object.assign(o, { icon: 'writing', sub: 'Answering' });
    if (last && last.waiting) return Object.assign(o, { icon: 'clock', sub: 'Waiting to send' });
    if (last && last.ans && last.ans.stopped) return Object.assign(o, { icon: 'alert', sub: 'You stopped this. Open to continue' });
    if (t.draft) return Object.assign(o, { icon: 'draft', sub: 'Draft: ' + esc(t.draft) });
    return Object.assign(o, { sub: r.area || t.sub || 'No project' });
  }
  function btn(ic, label, act, key, cls) {
    return `<button class="icon-btn ${cls || ''}" aria-label="${label}" data-act="${act}" data-tip="${label}${key ? '|' + key : ''}"${key ? ` aria-keyshortcuts="${key.replace('⌘', 'Meta+').replace('⇧', 'Shift+')}"` : ''}>${icon(ic)}</button>`;
  }
  function renderSide() {
    const ed = home.edit, y = $('.side-scroll', side)?.scrollTop || 0;
    const row = (r) => { const here = !ed && r.T && r.T === T && view !== 'new', look = rowLook(r); return S.row(Object.assign(look, ed ? { pick: ed.has(r.id) } : here ? { cls: 'is-current' } : {})).replace('<button', here ? '<button aria-current="page"' : '<button'); };
    const part = (title, list) => (list.length ? `<h2>${title}</h2>${list.map(row).join('')}` : '');
    const all = ed && ed.size && [...ed].every((id) => home.pinned.some((r) => r.id === id));
    const list = ed ? `${part('Pinned', home.pinned)}<div class="rows">${part('Recent', home.rows)}</div>`
      : `${home.cont ? `<button class="row continue" data-open="${home.cont.id}"><span class="row-main"><span class="row-title">Continue: ${home.cont.title}</span><span class="row-sub"><span>${home.cont.sub}</span></span></span></button>` : ''}${part('Pinned', home.pinned)}${S.home.projects}<div class="rows"><div class="home-head"><h2>Recent</h2>${home.rows.length ? '<button class="text-btn" data-act="edit-list" aria-label="Edit recent threads">Edit</button>' : ''}</div>${home.rows.map(row).join('')}</div>`;
    side.innerHTML = `${ed
      ? `<header class="bar is-editing"><span class="as-heading" role="heading" aria-level="1"><strong class="edit-count">${ed.size ? ed.size + ' selected' : 'Choose threads'}</strong></span><button class="text-btn" data-act="edit-all">Select all</button><button class="text-btn is-strong" data-act="edit-done" data-tip="Done|Esc">Done</button></header>`
      : `<header class="bar"><span class="wordmark">Prism</span>${btn('sidebar', 'Hide sidebar', 'hide-side', `${CMD}B`, 'only-wide')}${btn('close', 'Close Home', 'hide-home', '', 'only-phone')}</header>
      <div class="side-top"><button class="text-btn ${view === 'new' ? 'is-here' : ''}" data-act="new" data-tip="New thread|${CMD}${SHIFT}O">${icon('compose')}<span>New thread</span><kbd>${CMD}${SHIFT}O</kbd></button><button class="text-btn" data-act="search" data-tip="Search and commands|${CMD}K">${icon('search')}<span>Search</span><kbd>${CMD}K</kbd></button><button class="switch" role="switch" aria-checked="${st.temp}" data-act="temp">${icon('temp')}<span>Temporary</span><i></i></button></div>`}
      <div class="side-scroll"><div class="home">${list}</div></div>
      <div class="side-foot">${ed ? S.home.editActions(ed.size).replace('<span>Pin</span>', `<span>${all ? 'Unpin' : 'Pin'}</span>`) : `<button class="balance" data-act="account" aria-label="Account. ${dollars(left())} left">${dollars(left())} left<span class="avatar" aria-hidden="true">M</span></button>`}</div>`;
    $('.side-scroll', side).scrollTop = y;
  }
  /* Rows slide from where they were to where they are now. From the keyboard they simply arrive. */
  function homeChange(fn) {
    const tops = () => new Map($$('.row[data-open]', side).map((r) => [r.dataset.open, r.getBoundingClientRect().top])), was = tops(); fn(); renderSide();
    if (reduce() || instant) return; const now = tops();
    $$('.row[data-open]', side).forEach((r) => { const a = was.get(r.dataset.open), b = now.get(r.dataset.open); if (a != null && Math.abs(a - b) > 1) r.animate([{ transform: `translateY(${a - b}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }); });
  }
  const DONE = { Pin: 'Pinned', Unpin: 'Unpinned', Archive: 'Archived', Delete: 'Deleted', Move: 'Moved' };
  function homeDo(ids, what, to) {
    const before = { pinned: [...home.pinned], rows: [...home.rows] }, has = (r) => ids.includes(r.id), chosen = allRows().filter(has), areas = chosen.map((r) => [r.area, r.sub, r.icon]); if (!chosen.length) return;
    homeChange(() => {
      home.edit = null;
      if (what === 'Move') chosen.forEach((r) => { r.area = to; if (!r.T) { r.sub = to; r.icon = ''; } });
      else { home.pinned = home.pinned.filter((r) => !has(r)); home.rows = home.rows.filter((r) => !has(r)); }
      if (what === 'Pin') home.pinned = chosen.concat(home.pinned);
      if (what === 'Unpin') chosen.forEach(file);
    });
    const one = chosen.length === 1 && esc(chosen[0].T ? chosen[0].T.title : chosen[0].title), name = one ? `“${one.length > 34 ? one.slice(0, 32).trim() + '…' : one}”` : `${chosen.length} threads`;
    toast(`${DONE[what]} ${name}${to ? ' to ' + to : ''}`, 'Undo', () => homeChange(() => { Object.assign(home, before); chosen.forEach((r, i) => { [r.area, r.sub, r.icon] = areas[i]; }); })); say(`${DONE[what]} ${name}`);
  }
  /* Into Recent at the place its time belongs. Newest first. */
  function file(r) { const rank = (x) => (x.time === 'Now' ? 'Z' : /:/.test(x.time) ? x.time : ''), at = home.rows.findIndex((x) => rank(x) < rank(r)); home.rows.splice(at < 0 ? home.rows.length : at, 0, r); }
  const extra = {};
  const rowFor = (open) => allRows().find((r) => r.open === open) || (home.cont && home.cont.open === open ? home.cont : null) || (extra[open] = extra[open] || { id: open, open, time: '' });

  /* ---------- Header and composer ---------- */
  function header(o) {
    return `<header class="bar">${web.classList.contains('no-side') ? btn('sidebar', 'Show sidebar', 'show-side', `${CMD}B`, 'only-wide') : ''}${btn('back', o.back || 'Home', o.backAct || 'home', '', o.backAct ? '' : 'only-phone')}<span class="as-heading" role="heading" aria-level="1">${o.title ? `<button class="bar-title" data-act="headings"><strong>${esc(o.title)}</strong>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>` : ''}</span>${o.right || ''}</header>`;
  }
  const threadHeader = () => header({ title: T.temp ? 'Temporary thread' : T.title, sub: T.temp ? 'Deleted when you leave' : T.sub, right: (T.turns.length ? btn('source', 'What the model saw', 'saw', 'I') : '') + btn('more', 'Thread menu', 'thread-menu') });
  const compareHeader = () => header({ title: `${order.length} answers`, sub: T.title, back: 'Leave compare', backAct: 'leave' });
  /* Only the header changes: a half-written reply and a running answer stay where they are. */
  function toggleSide() {
    const off = web.classList.toggle('no-side');
    if (C.on) { if (web.classList.contains('in-compare') !== wide()) renderCompare(); else { $('.bar', main).outerHTML = compareHeader(); drawWarp(); } }
    else $('.bar', main).outerHTML = view === 'new' ? header({}) : threadHeader();
    $(off ? '[data-act="show-side"]' : '[data-act="hide-side"]', web)?.focus({ preventScroll: true });
  }
  const field = () => $('textarea.field', main);
  const modeName = () => (Array.isArray(st.mode) ? `${st.mode.length} models` : MODELS[st.mode] ? MODELS[st.mode].nick : st.mode);
  const kindNow = () => (T.attach ? 'file' : T.file || T.turns.slice(0, T.editing == null ? undefined : T.editing).some((t) => t.file) ? 'follow' : 'short');
  const lastSet = () => C.last || ['sonnet', 'sol', 'carbon'].filter((id) => st.allowed.includes(MODELS[id].co));
  function composerHTML() {
    return P.composer({ live: 1, placeholder: C.on ? `Reply to ${MODELS[C.selected].nick}` : view === 'new' ? (st.temp ? 'Ask without saving' : 'Ask anything') : 'Reply', mode: modeName(), send: 'off', estimate: ' ', cls: view === 'new' && st.temp || T.temp ? 'temp' : '' })
      .replace('data-act="mode"', `data-act="mode" aria-haspopup="dialog" data-tip="Choose a mode or model|${CMD}/"`)
      .replace('data-act="send"', 'data-act="send" data-tip="Send|Enter"');
  }
  function noteFor(has) {
    const n = P.note;
    if (T.editing != null) return n('inline', 'draft', '<strong>Editing your message.</strong> The old version stays as a branch.', P.btn('Cancel', 'btn-quiet', 'data-act="cancel-edit" data-tip="Cancel|Esc"'));
    if (T.branching != null) return n('inline', 'branch', 'Branching from an earlier answer. What came after it stays.', P.btn('Cancel', 'btn-quiet', 'data-act="cancel-branch" data-tip="Cancel|Esc"'));
    const p = has && P.plan(st.mode, kindNow(), st.allowed);
    if (p && p.cost > left() + 1e-9) { const fast = P.plan('Fast', kindNow(), st.allowed), can = fast.cost <= left(); return n('stop', 'alert', `This would cost ${p.estimate} and you have ${dollars(left())} left.${can ? ` Fast would cost ${fast.estimate}.` : ''}`, (can ? P.btn('Use Fast', '', 'data-act="use-fast"') : '') + P.btn('Add credit', can ? 'btn-quiet' : '', 'data-act="none" data-what="Plans and credit"')); }
    if (T.replying) return n('', 'branch', `Replying to <strong>${MODELS[T.replying].name}</strong>. Sending keeps this answer.`);
    if (view === 'new' && st.temp) return n('', 'temp', '<strong>Not saved to your account,</strong> not searchable and not added to memory. Leaving deletes it. So does an hour without use.');
    return '';
  }
  let peekCompare = false; /* holding Command shows what sending to several would cost */
  function sync() {
    const f = field(); if (!f) return; const c = f.closest('.composer'), box = f.closest('.composer-box'), has = f.value.trim().length > 0;
    f.style.height = 'auto'; const cap = Math.round(main.clientHeight * 0.4); f.style.maxHeight = cap + 'px'; f.style.height = Math.min(f.scrollHeight, cap) + 'px';
    const note = noteFor(has); if (c._note !== note) { c._note = note; $('.note', c)?.remove(); c.insertAdjacentHTML('afterbegin', note); }
    $('.mode > span', box).textContent = modeName();
    const p = P.plan(st.mode, kindNow(), st.allowed), s = $('.send', box), ready = !T.attach || T.attach.done;
    if (!s.classList.contains('is-stop')) s.disabled = !has || !ready || p.cost > left() + 1e-9;
    const e = $('.estimate', box), many = peekCompare && has && !Array.isArray(st.mode), set = lastSet();
    if (e) { e.hidden = !has || !!T.live; e.textContent = has ? (many ? `Compare ${set.length}, ${P.plan(set, kindNow()).estimate}` : T.max ? p.upTo : p.estimate) : ''; e.setAttribute('aria-label', `${e.textContent}. Shows ${T.max ? 'the usual price' : 'the most it could cost'}`); e.dataset.tip = T.max ? 'Show the usual price' : 'Show the most it could cost'; }
    let chips = $('.chips', box);
    if (T.attach) { const a = T.attach; if (!chips) { box.insertAdjacentHTML('afterbegin', '<div class="chips"></div>'); chips = $('.chips', box); } chips.innerHTML = `<span class="chip">${icon('file', 'small')}<span><strong>${a.name}</strong><small>${a.sub}</small></span>${P.iconBtn('close', 'Remove ' + a.name, '', 'data-act="unfile"')}${a.done ? '' : `<progress max="100" value="${a.p}"></progress>`}</span>`; } else if (chips) chips.remove();
    if (T.editing == null) T.draft = f.value;
  }
  main.addEventListener('input', (e) => { if (e.target.matches('textarea.field')) sync(); });
  function wireField() { const f = field(); if (!f) return; if (T.draft) f.value = T.draft; sync(); if (T.live) stopButton(true); }
  function attach() {
    T.attach = { name: 'interviews.pdf', p: 8, sub: '0.3 of 4.2 MB' }; const a = T.attach, t = setInterval(() => { if (T.attach !== a) return clearInterval(t); a.p += 16; a.sub = `${Math.min(4.2, a.p * 0.042).toFixed(1)} of 4.2 MB`; if (a.p >= 100) { a.done = true; a.sub = '22 pages'; clearInterval(t); } sync(); }, 150); sync(); field().focus();
  }

  /* ---------- New thread: the composer, ready, and up to three recent threads ---------- */
  function showNew() {
    park(); view = 'new'; C.on = false; T = newThread({}); web.classList.remove('in-compare', 'at-home'); closePanel();
    main.innerHTML = `${header({})}<div class="scroll"><div class="fresh"><h1 class="visually-hidden">New thread</h1>${composerHTML()}<section class="fresh-recent"></section></div></div><div class="dock"><div class="toast-slot"></div></div>`;
    paintFresh(); wireField(); renderSide(); field().focus();
  }
  function paintFresh() { const s = $('.fresh-recent', main); if (s) s.innerHTML = st.temp ? '' : `<h2>Recent</h2>${[home.cont, ...home.rows].filter(Boolean).sort((a, b) => (b.time === 'Now') - (a.time === 'Now') || (/:/.test(b.time) ? b.time : '').localeCompare(/:/.test(a.time) ? a.time : '')).slice(0, 3).map((r) => S.row(r === home.cont ? { id: r.id, title: esc(r.title), sub: r.sub, time: r.time } : rowLook(r))).join('')}`; }

  /* ---------- Thread ---------- */
  const proseOf = (a) => P.prose(a.blocks, a.ids ? { n: a.ids.length, models: a.ids } : {});
  const groupPoint = (t) => (t.group && t.group.ids.length > 1 && t.ans ? P.branchPoint(Math.max(0, t.group.ids.indexOf(t.ans.id)), t.group.ids.length, t.ans.kind === 'combined' ? `Combined from ${t.ans.ids.length} answers` : `${t.group.ids.indexOf(t.ans.id) + 1} of ${t.group.ids.length}`) : '');
  const KEYS = `<span class="keys" aria-hidden="true"><span><b>C</b>Copy</span><span><b>M</b>Compare</span><span><b>R</b>Retry</span><span><b>B</b>Branch</span><span><b>I</b>What it saw</span></span>`;
  const footHTML = (a) => `<div class="answer-foot">${P.receipt(a.id, a.why, P.money(a.cost), { full: true })}<div class="actions">${btn('copy', 'Copy answer', 'copy', 'C')}<button class="text-btn" data-act="compare" aria-haspopup="dialog" data-tip="Compare|${CMD}Enter">${icon('compare')}<span>Compare</span></button>${btn('source', 'What the model saw', 'saw', 'I')}${btn('more', 'More: retry, edit, branch, save, share, report', 'answer-menu')}${KEYS}</div></div>`;
  const stoppedHTML = () => `<div class="inline-error is-calm">${icon('alert', 'small')}<p>You stopped this answer. What arrived is kept.</p>${P.btn('Continue, under $0.01', '', 'data-act="continue"')}</div>`;
  function answerHTML(t) {
    const a = t.ans;
    if (t.empty) return `<div class="inline-error is-calm">${icon('alert', 'small')}<p>You stopped before the answer started. You weren’t charged.</p>${P.btn('Ask again', '', 'data-act="ask-again"')}</div>`;
    if (!a) return '';
    if (t.hidden) return '<p class="quiet-line">You hid this answer. <button class="link" data-act="unhide">Show it</button></p>';
    return `${groupPoint(t)}<div class="body" ${a.stopped ? `data-part="${a.part}"` : ''}>${proseOf(a)}</div>${a.stopped ? stoppedHTML() : ''}${footHTML(a)}`;
  }
  function turnHTML(t, i) {
    const b = t.branch, n = b ? b.list.length : 0;
    const point = n > 1 ? P.branchPoint(Math.min(b.at, 3), Math.min(n, 4), `${b.word} ${b.at + 1} of ${n}`, { act: 'branch-switch', sub: n === 2 ? 'See the other' : 'See the next' }) : '';
    return `<div class="turn ${i === T.turns.length - 1 ? 'turn-last' : ''}" data-turn="${i}">${point}${P.message(t.text, { file: t.file && S.FILE, cls: `${t.waiting ? 'is-waiting' : ''} ${T.editing === i ? 'is-editing' : ''}`, state: t.waiting ? icon('clock', 'small') + 'Waiting to send' : '' })}${t.ans || t.live || t.empty ? `<article class="answer">${answerHTML(t)}</article>` : ''}</div>`;
  }
  const parts = (r) => $$('.body[data-part]', r).forEach((b) => P.stream(b, 1, null, +b.dataset.part).stop());
  function renderThread(keepScroll) {
    view = 'thread'; C.on = false; web.classList.remove('in-compare'); const y = $('.scroll', main)?.scrollTop || 0;
    main.innerHTML = `${threadHeader()}<div class="scroll"><div class="thread">${T.before}${T.turns.map(turnHTML).join('')}</div></div><div class="dock"><div class="toast-slot"></div>${T.find ? F.findBar(T.find) : ''}${composerHTML()}</div>`;
    parts(main); if (keepScroll) $('.scroll', main).scrollTop = y;
    fitLast(); wireField(); renderSide(); P.drawStrands(main); $('.scroll', main).addEventListener('scroll', latest, { passive: true }); if (T.find) markFind(true);
  }
  function openThread(r, find) {
    park(); const was = r.T;
    if (!r.T) { r.T = r.open === 'main' ? mainThread() : canned(r.open); if (r === home.cont) { home.cont = null; file(r); } }
    T = r.T; r.cls = ''; T.sel = -1; T.find = find ? { q: find.q, at: find.at, i: 1, n: 0 } : null; web.classList.remove('at-home');
    if (panel.dataset.kind === 'saw') closePanel();
    renderThread(); if (!find) $('.scroll', main).scrollTop = was && T.turns.length > 1 ? 1e6 : 0;
    const last = T.turns[T.turns.length - 1]; if (last && last.waiting) setTimeout(() => { if (T === r.T && last.waiting) { last.waiting = false; renderThread(); begin(last); } }, 900);
  }
  function fitLast() { const sc = $('.scroll', main); if (sc) sc.style.setProperty('--turn-min', sc.clientHeight - 24 + 'px'); }
  function latest() {
    const sc = $('.scroll', main), a = $('.turn-last .answer', sc), slot = $('.toast-slot', main); if (!a || !slot) return;
    const below = a.getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom > 60 && T.streaming, b = $('.latest', slot);
    if (below && !b) slot.insertAdjacentHTML('beforeend', `<button class="latest" data-act="latest">${icon('latest', 'small')}Latest</button>`);
    if (!below && b) b.remove();
  }
  function toTurn(i) { const sc = $('.scroll', main), t = $(`[data-turn="${i}"]`, sc); if (t) sc.scrollTop = t.offsetTop - 16; }

  /* ---------- Versions: an edited question or a second answer never replaces the first ---------- */
  function splitAt(i, turn, word) {
    const tail = T.turns.slice(i), b = (tail[0] && tail[0].branch) || { list: [tail], at: 0 };
    b.list[b.at] = tail; if (tail[0]) tail[0].branch = b;
    b.list.push([turn]); b.at = b.list.length - 1; b.word = b.word && b.word !== word ? 'Version' : word; turn.branch = b; T.turns = T.turns.slice(0, i).concat(turn);
  }
  function switchBranch(i) {
    if (T.live) return; const b = T.turns[i].branch; b.list[b.at] = T.turns.slice(i); b.at = (b.at + 1) % b.list.length; T.turns = T.turns.slice(0, i).concat(b.list[b.at]);
    renderThread(); toTurn(i); say(`${b.word} ${b.at + 1} of ${b.list.length}`); $(`[data-turn="${i}"] > .branchpoint`, main)?.focus({ preventScroll: true });
  }
  function askAgain(i, a, o) { const t = T.turns[i]; if (cannot(a.cost)) return; const turn = Object.assign({ text: t.text, file: t.file, kind: t.kind }, o); splitAt(i, turn, 'Answer'); renderThread(); toTurn(i); main.focus({ preventScroll: true }); answer(turn, a); }
  function startEditMessage(i) {
    if (T.live) return bench('Stop the answer first, then edit.'); const t = T.turns[i]; if (!t) return bench('This thread is a picture of an older one. Edit works on messages you sent here.');
    T.saved = { text: field().value, attach: T.attach }; T.editing = i; T.branching = null; T.replying = null; T.attach = t.file ? { name: 'interviews.pdf', sub: '22 pages', done: true } : null;
    renderThread(true); const f = field(); f.value = t.text; sync(); f.focus(); f.setSelectionRange(f.value.length, f.value.length); say('Editing your message');
  }
  /* Cancelling gives back whatever you were writing before it. */
  function cancelEdit() { const i = T.editing, s = T.saved || { text: '' }; T.editing = null; T.saved = null; T.attach = s.attach || null; T.draft = s.text; renderThread(true); field().value = s.text; sync(); const at = msgs().findIndex((m) => m.matches('.you') && +m.closest('[data-turn]')?.dataset.turn === i); if (at >= 0) select(at); }
  function branchFrom(i) { if (i < 0 || !T.turns[i]) return bench('This thread is a picture of an older one. Branch works on answers you asked for here.'); T.branching = i; T.editing = null; T.replying = null; sync(); field().focus(); say('Branching from this answer'); }

  /* ---------- Sending and answering ---------- */
  function send(o) {
    const f = field(), text = f.value.trim(); if (!text || T.live) return;
    const kind = kindNow(), mode = o && o.compare && !Array.isArray(st.mode) ? lastSet() : st.mode, p = P.plan(mode, kind, st.allowed); if (p.cost > left() + 1e-9 || (T.attach && !T.attach.done)) return void (o && o.compare && cannot(p.cost));
    if (C.on) setKept(C.selected);
    const turn = { text, file: !!T.attach, kind, p };
    if (view === 'new') {
      T = newThread({ title: text === SAMPLE ? S.TITLE : text.replace(/\s+/g, ' ').slice(0, 60), sub: T.attach ? 'Pricing research' : '', temp: st.temp });
      if (!st.temp) { home.rows.forEach((r) => { if (r.time === 'Now') r.time = '09:41'; }); const r = { id: 't' + Date.now(), time: 'Now', area: T.sub || 'No project', T }; home.rows.unshift(r); }
      T.turns.push(turn);
    } else if (T.editing != null) { const s = T.saved; splitAt(T.editing, turn, 'Version'); T.editing = null; T.saved = null; f.value = ''; T.draft = (s && s.text) || ''; }
    else if (T.branching != null) { splitAt(T.branching + 1, turn, 'Version'); T.branching = null; T.draft = ''; }
    else { T.turns.push(turn); T.draft = ''; }
    T.attach = null; T.max = false; T.replying = null; T.sel = -1; T.find = null; newest(); renderThread(); toTurn(T.turns.length - 1);
    if (!phoneLayout()) field().focus(); /* the keyboard stays with you; Esc stops, Esc again selects the answer */
    begin(turn);
  }
  /* A thread you write in is the newest one again. */
  function newest() { const r = home.rows.find((x) => x.T === T); if (!r || r.time === 'Now') return; home.rows.forEach((x) => { if (x.time === 'Now') x.time = '09:41'; }); r.time = 'Now'; home.rows = [r, ...home.rows.filter((x) => x !== r)]; }
  function begin(turn) { const p = turn.p || P.plan('Auto', turn.kind, st.allowed); if (p.ids.length > 1) return startCompare(turn, p.ids, []); answer(turn, makeAns(p.id, turn.kind, p.why, { text: turn.text })); }
  async function answer(turn, a, o) {
    o = o || {}; const me = T, token_ = (T.token = {}), gone = () => T !== me || me.token !== token_ || view !== 'thread';
    T.live = turn; T.pending = a; turn.empty = false; stopButton(true); renderSide();
    if (!o.from && !o.now) { await wait(450); if (gone()) return; }
    const box = $('.turn-last', main); if (!box) return; let art = $('.answer', box);
    if (!art) { art = document.createElement('article'); art.className = 'answer'; box.append(art); }
    turn.ans = a; const point = groupPoint(turn); turn.ans = null;
    const doing = a.kind === 'file' ? 'Reading 22 pages' : a.kind === 'combined' ? `Reading ${a.ids.length} answers` : '';
    art.innerHTML = `${point}${doing && !o.from ? `<p class="working fade-in">${icon('source', 'small')}<span>${doing}</span></p>` : ''}<div class="body"></div>`; P.drawStrands(art);
    if (!o.from) { await wait(doing ? 800 : 150); if (gone()) return; }
    const body = $('.body', art); body.innerHTML = proseOf(a);
    T.streaming = P.stream(body, 24, () => {
      settleAnswer(me, turn, a, o.from ? 0.002 : a.cost); stopButton(false); $('.working', art)?.remove(); body.insertAdjacentHTML('afterend', footHTML(a)); latest(); say(a.kind === 'combined' ? 'Combined answer ready' : 'Answer ready');
    }, o.from);
  }
  /* Charged once, when the answer is in. A stopped answer is charged when it stops. */
  function settleAnswer(t, turn, a, cost) { t.streaming = t.live = t.pending = t.token = null; turn.ans = a; a.stopped = false; pay(cost); renderSide(); }
  /* Leaving a thread doesn't stop its answer. It is there, finished, when you come back. */
  function park() { if (C.on) { endStreams(); if (!C.turn.ans) setKept(doneIds()[0] || C.selected); C.on = false; } if (T.live) { const t = T, turn = T.live, a = T.pending; if (T.streaming) T.streaming.stop(); if (a) settleAnswer(t, turn, a, a.cost); } }
  function stopButton(on) {
    const s = $('.send', main); if (!s) return;
    s.outerHTML = on ? `<button class="send is-stop" data-act="stop" aria-label="Stop answering" data-tip="Stop|${CMD}. or Esc">${icon('stop')}</button>` : `<button class="send" data-act="send" aria-label="Send" data-tip="Send|Enter">${icon('send')}</button>`; sync();
  }
  function stop() {
    const turn = T.live, a = T.pending, s = T.streaming; if (!turn) return false; const part = s ? s.part : 0; if (s) s.stop();
    if (!s || part < 0.02) { T.live = T.pending = T.streaming = T.token = null; turn.ans = null; turn.empty = true; renderSide(); } else { settleAnswer(T, turn, a, a.cost); a.stopped = true; a.part = part; }
    const i = T.turns.indexOf(turn); let art = $(`[data-turn="${i}"] .answer`, main); if (!art) { art = document.createElement('article'); art.className = 'answer'; $(`[data-turn="${i}"]`, main).append(art); }
    art.innerHTML = answerHTML(turn); parts(art); P.drawStrands(art); stopButton(false); renderSide(); say('Stopped'); return true;
  }
  function carryOn(turn) { const a = turn.ans; turn.ans = null; answer(turn, a, { from: a.part }); }

  /* ---------- Finding words in a thread you landed in ---------- */
  function markFind(jump) {
    const sc = $('.scroll', main), find = T.find.q.trim(), box = $('.thread', sc);
    $$('mark.found', box).forEach((m) => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); });
    const lowT = box.textContent.toLowerCase(), words = lowT.includes(find.toLowerCase()) ? [find] : find.split(/\s+/); if (!find) return;
    const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi'), walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.visually-hidden, button, svg, math, .keys') ? 2 : 1) }), nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    nodes.forEach((n) => { let m, at = 0; const bits = []; re.lastIndex = 0; while ((m = re.exec(n.nodeValue))) { bits.push(n.nodeValue.slice(at, m.index)); const k = document.createElement('mark'); k.className = 'found'; k.textContent = m[0]; bits.push(k); at = m.index + m[0].length; } if (bits.length) { bits.push(n.nodeValue.slice(at)); n.replaceWith(...bits); } });
    const all = $$('mark.found', box); T.find.n = all.length; if (jump && T.find.at) { const i = all.findIndex((m) => m.closest('p, li')?.textContent.includes(T.find.at)); if (i >= 0) T.find.i = i + 1; T.find.at = null; }
    all.forEach((m, i) => m.classList.toggle('is-here', i === T.find.i - 1)); const b = $('.findbar', main); if (b) b.outerHTML = F.findBar(T.find);
    const here = all[T.find.i - 1]; if (here) sc.scrollTop += here.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * 0.35;
  }
  function stepFind(d, f) { if (!f || !f.n) return; f.i = ((f.i - 1 + d + f.n) % f.n) + 1; if (f === src) paintSource(true); else markFind(); say(`${f.i} of ${f.n}`); }

  /* ---------- Selection by keyboard: J and K move, letters act ---------- */
  const msgs = () => (view === 'thread' && !C.on ? $$('.thread .you, .thread .answer', main).filter((m) => m.childElementCount) : []);
  function select(i) {
    const list = msgs(); if (!list.length) return; T.sel = Math.max(0, Math.min(list.length - 1, i)); list.forEach((m, k) => m.classList.toggle('is-selected', k === T.sel));
    const el = list[T.sel]; el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    say(el.matches('.you') ? 'Your message selected. C copy, E edit.' : 'Answer selected. C copy, M compare, R retry, B branch, I what it saw.');
  }
  function unselect() { msgs().forEach((m) => m.classList.remove('is-selected')); T.sel = -1; }
  const selected = () => (T.sel >= 0 ? msgs()[T.sel] : null);

  /* Which answer a click is about. */
  function ctxOf(el) {
    const col = el.closest('[data-col], [data-ans]'); if (col) { const id = col.dataset.col || col.dataset.ans; return { turn: C.turn, i: T.turns.indexOf(C.turn), a: makeAns(id, C.turn.kind, 'you chose it', { text: C.turn.text }), compare: true }; }
    const box = el.closest('[data-turn]'); if (box) { const t = T.turns[+box.dataset.turn]; return { turn: t, i: +box.dataset.turn, a: t.ans }; }
    const art = el.closest('.answer'); if (!art) { const i = T.turns.length - 1, t = T.turns[i]; return t && t.ans ? { turn: t, i, a: t.ans } : { canned: true, i: -1, turn: { text: '', kind: 'short' }, a: makeAns('sonnet', 'short', 'Short question') }; }
    const r = $('.receipt', art), name = r ? $('.r-model', r).textContent.trim() : '', id = Object.keys(MODELS).find((k) => name && (MODELS[k].name === name || name.endsWith(MODELS[k].short))) || 'sonnet', cost = r ? $('.r-cost', r).textContent : '', n = cost[0] === '$' ? +cost.slice(1) : 0.004;
    return { canned: true, i: -1, turn: { text: $('.you p', art.parentElement)?.textContent || '', kind: 'short' }, a: { id, kind: 'canned', cost: n, said: P.about(n), why: r ? $('.r-why', r).textContent.trim().split(', ') : ['Short question'], secs: parseFloat(MODELS[id].time), blocks: [{ t: 'p', x: $('.prose', art)?.textContent || '' }] } };
  }
  const OLDER = 'This thread is a picture of an older one. Try it on the pricing question.';

  /* ---------- Popovers and menus open in place, and work by keyboard ---------- */
  let pop = null;
  function openPop(anchor, html, cls, label) {
    closePop(); const from = instant && document.activeElement !== document.body ? document.activeElement : anchor, r = anchor.getBoundingClientRect(), W = web.getBoundingClientRect();
    const el = document.createElement('div'); el.className = `${cls} scaled ${instant ? '' : 'is-opening'}`; el.innerHTML = html; const isMenu = /^menu/.test(cls); el.setAttribute('role', isMenu ? 'menu' : 'dialog'); if (label) el.setAttribute('aria-label', label); el.tabIndex = -1;
    web.append(el); pop = { el, anchor, from }; placePop(); anchor.setAttribute('aria-expanded', 'true'); ($('input, .option[aria-checked="true"], button:not([disabled])', el) || el).focus({ preventScroll: true }); return el;
  }
  /* Opens on the side with room, and grows out of the button. */
  function placePop() {
    const { el, anchor } = pop; el.style.maxHeight = ''; const r = anchor.getBoundingClientRect(), W = web.getBoundingClientRect(), above = r.top - W.top - 18, below = W.bottom - r.bottom - 18, want = Math.min(el.scrollHeight, 680), up = below < want && above > below;
    if (Math.max(above, below) < want && !el.matches('.menu') && r.right - W.left + el.offsetWidth + 20 < W.width) { /* neither side has room for it, so it opens beside the button */
      const h = Math.min(want, W.height - 24); el.style.maxHeight = h + 'px'; el.style.bottom = ''; el.style.left = r.right - W.left + 8 + 'px'; el.style.top = Math.max(12, Math.min(r.top - W.top - 24, W.height - h - 12)) + 'px'; el.style.transformOrigin = '0 50%'; return;
    }
    el.style.maxHeight = Math.min(up ? above : below, 680) + 'px'; el.style.left = Math.max(12, Math.min(r.left - W.left, W.width - el.offsetWidth - 12)) + 'px';
    el.style.bottom = up ? W.bottom - r.top + 6 + 'px' : ''; el.style.top = up ? '' : r.bottom - W.top + 6 + 'px';
    el.style.transformOrigin = `${r.left - W.left - parseFloat(el.style.left) + r.width / 2}px ${up ? '100%' : '0'}`;
  }
  function closePop(quiet) { if (!pop) return false; const { el, from, anchor } = pop; pop = null; el.remove(); anchor.removeAttribute('aria-expanded'); if (!quiet && from.isConnected) from.focus({ preventScroll: true }); return true; }
  let menuCtx = null;
  function menu(anchor, items, ctx) {
    menuCtx = ctx || null;
    openPop(anchor, items.map((i) => (i === '-' ? '<hr>' : `<button role="menuitem" data-act="${i[2] || 'none'}" ${i[2] ? '' : `data-what="${i[0]}"`} ${i[0] === 'Delete' ? 'class="is-danger"' : ''}>${icon(i[1], 'small')}<span>${i[0]}</span>${i[3] ? `<kbd>${i[3]}</kbd>` : ''}</button>`)).join(''), 'menu menu-keys');
  }

  /* ---------- Dialogs: search and report. One at a time, over a quiet shade. ---------- */
  let dlg = null;
  function openDialog(title, body, foot, cls) {
    const from = dlg ? dlg.from : pop ? pop.from : document.activeElement; closePop(true); if (dlg) { dlg.el.remove(); dlg.shade.remove(); }
    const shade = document.createElement('div'); shade.className = 'shade'; shade.dataset.act = 'close-dialog';
    const el = document.createElement('div'); el.className = `dialog scaled ${cls || ''} ${instant || dlg ? '' : 'is-opening'}`; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', title);
    el.innerHTML = `${cls === 'cmd' ? '' : `<div class="sheet-head"><h2 tabindex="-1">${title}</h2>${btn('close', 'Close', 'close-dialog', 'Esc')}</div>`}<div class="sheet-body">${body}</div>${foot ? `<div class="dialog-foot">${foot}</div>` : ''}`;
    web.append(shade, el); dlg = { el, shade, from }; ($('input', el) || $('h2', el) || el).focus(); return el;
  }
  function closeDialog() { if (!dlg) return false; const { el, shade, from } = dlg; dlg = null; el.remove(); shade.remove(); if (from && from.isConnected) from.focus({ preventScroll: true }); return true; }
  /* Tab stays inside a dialog. */
  web.addEventListener('keydown', (e) => { if (e.key !== 'Tab' || !dlg) return; const f = $$('button:not([disabled]), input, textarea', dlg.el).filter((x) => x.offsetParent && x.tabIndex >= 0), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } });

  /* ---------- A5. Model picker: the phone's list, opened in place ---------- */
  const pk = {};
  const PICK_TITLE = { mode: 'Answer with', compare: 'Compare with', retry: 'Ask another model' };
  function openPicker(why, anchor, ctx) {
    const list = Array.isArray(st.mode);
    Object.assign(pk, { why, ctx, anchor, q: '', filters: [], open: true, have: null, want: null, several: why === 'compare' || (why === 'mode' && list), single: why !== 'mode', retry: why === 'retry', exact: why !== 'mode' || !!(field() && (field().value.trim() || T.attach)), mode: why === 'mode' && !list ? st.mode : '', down: q.get('fail') ? ['carbon'] : [], kind: ctx ? ctx.turn.kind : kindNow(), set: why === 'mode' && list ? [...st.mode] : [] });
    if (why === 'compare') { pk.have = ctx.turn.group ? ctx.turn.group.ids.filter((id) => ctx.turn.group.states[id] === 'done') : [ctx.a.id]; pk.set = [...pk.have]; if (!ctx.turn.group) lastSet().concat('sonnet').forEach((id) => { if (pk.set.length < 3 && !pk.set.includes(id) && st.allowed.includes(MODELS[id].co)) pk.set.push(id); }); }
    openPop(anchor, '', 'pop pop-picker', PICK_TITLE[why]); pickerShell(); placePop(); $('.search-input', pop.el).focus();
  }
  function pickerShell() { pop.el.innerHTML = `${pk.why === 'mode' ? '' : `<h2>${PICK_TITLE[pk.why]}</h2>`}<div class="pk-top"></div><div class="sheet-body"></div><div class="pk-foot"></div>`; paintPicker(); }
  const pkOpts = () => Object.assign({}, pk, { live: 1, fav: st.fav, allowed: st.allowed, typed: !!(field() && field().value.trim()) });
  function paintPicker() {
    const tmp = document.createElement('div'); tmp.innerHTML = F.pickerFoot(pkOpts()); const top = $('.pk-top', pop.el), body = $('.sheet-body', pop.el), y = body.scrollTop, at = document.activeElement, key = at && pop.el.contains(at) ? ['modelId', 'mode', 'star', 'filter', 'act'].map((k) => at.dataset[k] && [k, at.dataset[k]]).find(Boolean) : null;
    body.innerHTML = F.pickerBody(pkOpts()); body.scrollTop = y;
    const box = $('.searchbox', top); if (!box) top.append($('.searchbox', tmp)); else $('[data-act="search-clear"]', box).hidden = !pk.q;
    $('.fchips', top)?.remove(); top.append($('.fchips', tmp)); $('.pk-foot', pop.el).replaceChildren(...$$('.btn-main', tmp));
    if (key && !at.isConnected) $$(`[data-${key[0].replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${key[1]}"]`, pop.el)[0]?.focus({ preventScroll: true });
  }
  function pickModel(id, sure) {
    const M = MODELS[id];
    if (!sure && !st.allowed.includes(M.co)) { pk.want = id; pop.el.innerHTML = `<h2 tabindex="-1">Use ${COMPANIES[M.co].name}?</h2><div class="sheet-body">${F.askCompany(M.co, id)}</div>`; return $('h2', pop.el).focus(); }
    if (pk.several) { pk.set = pk.set.includes(id) ? pk.set.filter((x) => x !== id) : pk.set.length < 4 ? F.ORDER.filter((x) => pk.set.includes(x) || x === id) : pk.set; if (pk.have) pk.set = [...pk.have, ...pk.set.filter((x) => !pk.have.includes(x))]; return paintPicker(); }
    if (pk.why === 'retry') { const c = pk.ctx; closePop(); if (c.canned) return bench(OLDER); const a = makeAns(id, c.turn.kind, 'you chose it', { text: c.turn.text }); if (C.on) leave(); return askAgain(c.i, a); }
    chooseMode(id);
  }
  function chooseMode(m) { st.mode = m; closePop(); sync(); field()?.focus(); say('Answering with ' + modeName()); }
  function severalDone() {
    if (pk.why === 'compare') { const c = pk.ctx, more = pk.set.filter((x) => !pk.have.includes(x)); closePop(); if (cannot(P.plan(more, pk.kind).cost)) return; return startCompare(c.turn, pk.set, pk.have); }
    const go = field()?.value.trim(); chooseMode([...pk.set]); if (go) send();
  }
  function compareFrom(ctx, anchor, now) {
    if (T.live) return bench('Wait for this answer, or stop it, then compare.'); if (ctx.canned) return bench(OLDER);
    /* Command and Enter repeats the last set without asking again. The price is in each column's name. */
    if (now && C.last) { const have = ctx.turn.group ? ctx.turn.group.ids.filter((id) => ctx.turn.group.states[id] === 'done') : [ctx.a.id], set = [...have, ...C.last.filter((x) => !have.includes(x))].slice(0, 4), more = set.filter((x) => !have.includes(x)); if (!more.length) return reopen(ctx.turn); if (cannot(P.plan(more, ctx.turn.kind).cost)) return; return startCompare(ctx.turn, set, have); }
    openPicker('compare', anchor, ctx);
  }

  /* ---------- B2. Receipt, under the line it explains ---------- */
  let now = null;
  function openReceipt(ctx, anchor) { now = ctx; openPop(anchor, `<h2 class="visually-hidden">Receipt</h2><div class="sheet-body">${F.receiptBody(X.receiptOf(ctx.turn, ctx.a, T.turns), { left: dollars(left()), from: paidFrom() })}</div><div class="pk-foot is-pair">${F.receiptFoot()}</div>`, 'pop pop-receipt', 'Receipt'); }

  /* ---------- Side panel: one thing at a time. The thread moves over to make room. ---------- */
  let panelFrom = null, D = null;
  const src = { q: '', i: 1, n: 0, page: 4 };
  const sampleDoc = { title: F.OUT.title, versions: F.OUT.versions.map((v) => Object.assign({}, v)), mode: null, look: null };
  function showPanel(kind) {
    const a = document.activeElement; if (!panel.contains(a) && !(pop && pop.el.contains(a))) panelFrom = a;
    const fresh = panel.hidden && !instant; panel.hidden = false; panel.dataset.kind = kind; panel.classList.toggle('is-doc', kind === 'output'); panel.classList.remove('is-opening'); if (fresh) { void panel.offsetWidth; panel.classList.add('is-opening'); }
    $('.panel-scrim')?.remove(); web.insertAdjacentHTML('beforeend', '<div class="panel-scrim" data-act="close-panel"></div>');
    $('h2', panel)?.focus({ preventScroll: true }); fitLast(); if (C.on) requestAnimationFrame(drawWarp);
  }
  const panelShell = (title, sub, right, body, foot, top) => `<div class="sheet-head"><div class="panel-title"><h2 tabindex="-1">${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${right || ''}${btn('close', 'Close panel', 'close-panel', 'Esc')}</div>${top || ''}<div class="panel-body">${body}</div>${foot ? `<div class="panel-foot">${foot}</div>` : ''}`;
  function openSaw(ctx) { if (ctx.canned) return bench(OLDER); now = ctx; ctx.out = []; ctx.saw = X.sawOf(ctx.turn, ctx.a, T.turns); paintSaw(); showPanel('saw'); }
  function paintSaw() { const y = $('.panel-body', panel)?.scrollTop || 0; panel.innerHTML = panelShell(`What ${MODELS[now.a.id].short} saw`, '', '', F.sawBody(now.saw, now.out), F.sawFoot(now.saw, now.out)); $('.panel-body', panel).scrollTop = y; }
  function sawRetry() {
    const c = now, t = c.turn, noPdf = c.out.includes('pdf'), names = { pdf: 'the PDF', ins: 'the instructions', rec: 'earlier messages' }, why = 'without ' + c.out.map((x) => names[x]).join(' or ');
    const a = makeAns(c.a.id, noPdf ? 'nofile' : t.kind, why, { text: t.text }); closePanel(); if (C.on) leave(); askAgain(T.turns.indexOf(t) < 0 ? c.i : T.turns.indexOf(t), a, noPdf ? { file: false, kind: 'short' } : null);
  }
  /* B8. The whole file, opened at the passage. */
  function openSource(page, find) {
    Object.assign(src, { q: find || '', i: 1, page: page || 4 });
    panel.innerHTML = panelShell('interviews.pdf', '22 pages, added by you', `<button class="text-btn" data-act="none" data-what="Opening the original PDF in a new tab" data-tip="Open the original PDF">${icon('external', 'small')}<span>Original</span></button>`, '', '', `<div class="panel-top">${F.sourceDock(Object.assign({ live: 1 }, src))}</div>`);
    showPanel('source'); paintSource(!!find, true);
  }
  function paintSource(jump, page) {
    const sc = $('.panel-body', panel), y = sc.scrollTop; src.n = F.countIn(src.q); sc.innerHTML = F.sourceBody(src); sc.scrollTop = y;
    const d = $('.src-dock', panel), box = $('.searchbox', d), tmp = document.createElement('div'); tmp.innerHTML = F.sourceDock(Object.assign({ live: 1 }, src));
    [...d.children].forEach((c) => { if (c !== box) c.remove(); }); d.append($('.src-dock', tmp).firstElementChild); $('[data-act="search-clear"]', box).hidden = !src.q;
    const at = jump && $('mark.is-here', sc) ? $('mark.is-here', sc) : page ? $(`[data-page="${src.page}"] mark`, sc) : null;
    if (at) sc.scrollTop += at.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * 0.3;
  }
  /* B3. An output beside the thread it came from. */
  const docNow = () => (D.look != null ? D.versions.find((v) => v.n === D.look) : D.versions[0]);
  const since = () => D.versions[Math.min(D.versions.length - 1, 2)];
  function openOutput(doc) { D = doc; D.mode = null; D.look = null; paintOutput(); showPanel('output'); }
  function saveOutput(ctx) {
    if (ctx.canned) return bench(OLDER);
    openOutput(ctx.a.doc || (ctx.a.doc = { title: ctx.turn.file ? 'Pricing recommendation' : T.title, versions: [{ n: 1, what: `Saved from ${MODELS[ctx.a.id].nick}’s answer`, when: 'Today, 09:41', cost: '', blocks: F.toBlocks(ctx.a.blocks) }] })); toast('Saved. The answer stays in its thread too.');
  }
  function outputMode(m, o) { D.mode = m; if (!m) D.look = null; Object.assign(D, o || {}); paintOutput(); }
  function paintOutput() {
    const v = docNow(), m = D.mode, sc0 = $('.panel-body', panel)?.scrollTop || 0, when = v.when.replace('Today, ', '');
    const sub = m === 'edit' ? 'Saving as you type' : m === 'change' ? 'One change to check' : m === 'writing' ? 'Rewriting the marked passage' : m === 'diff' ? 'Comparing versions' : D.look != null ? `Version ${v.n}, from ${when}` : `Version ${v.n}, saved ${when}`;
    let body, foot = '', top = '';
    if (m === 'diff') { const was = D.versions.find((x) => x.n === D.from); body = F.versionDiff(was.blocks, D.versions[0].blocks); foot = F.versionBar({ from: D.from, to: D.versions[0].n, n: F.versionDiffCount() }); }
    else {
      body = F.outputBody({ blocks: v.blocks, edit: m === 'edit', change: m === 'change' ? D.target : null, better: D.better, select: m === 'ask' || m === 'writing' ? D.target : null });
      if (m === 'edit') top = `<div class="panel-top is-tools">${F.outputTools().replace('data-act="fmt-bold"', `data-act="fmt-bold" data-tip="Bold|${CMD}B"`).replace('data-act="fmt-undo"', `data-act="fmt-undo" data-tip="Undo|${CMD}Z"`)}</div>`;
      else foot = m === 'ask' ? F.outputAsk({ quote: D.quote, live: 1 }) : m === 'change' || m === 'writing' ? '' : D.look != null ? `<div class="out-dock">${P.btn(`Go back to version ${v.n}`, 'grow-btn', 'data-act="version-restore"')}${P.btn('Done', '', 'data-act="version-done"')}</div>` : '<div class="out-dock"><button class="reply" data-act="out-ask"><span>Ask for a change</span></button><button class="btn" data-act="out-edit">Edit</button></div>';
    }
    const tools = m ? '' : btn('versions', 'Versions', 'out-versions') + btn('share', 'Share or export', 'out-share');
    panel.innerHTML = panelShell(esc(D.title), sub, tools, body, foot, top); const sc = $('.panel-body', panel); sc.scrollTop = sc0;
    const show = (sel) => { const e = $(sel, sc); if (e) sc.scrollTop += e.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * 0.25; };
    if (m === 'ask') { const f = $('textarea', panel); f.focus(); show('.selection'); } if (m === 'change') { show('.change'); $('[data-act="change-keep"]', panel).focus({ preventScroll: true }); } if (m === 'diff') show('ins, del');
    if (m === 'edit') { const doc = $('.doc', panel); doc.focus({ preventScroll: true }); const r = document.createRange(); r.selectNodeContents(doc.firstElementChild); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  const addVersion = (what, cost, blocks) => D.versions.unshift({ n: D.versions[0].n + 1, what, when: 'Today, 09:41', cost, blocks });
  function doneEditing() {
    const was = docNow().blocks, keepBold = (e) => [...e.childNodes].map((n) => (n.nodeType === 3 ? n.nodeValue : /^(B|STRONG)$/.test(n.nodeName) || (n.style && /bold|[67]00/.test(n.style.fontWeight)) ? `**${n.textContent}**` : n.nodeName === 'BR' ? '' : n.textContent)).join('').trim();
    let n = 0; const flat = [...$('.doc', panel).children].flatMap((e) => (/^(UL|OL)$/.test(e.nodeName) ? [...e.children].map((l) => [l, 'li']) : [[e, /^H\d/.test(e.nodeName) ? 'h' : 'p']])), used = new Set();
    const blocks = flat.map(([e, t]) => { let id = e.dataset.block; if (!id || used.has(id)) id = 'n' + Date.now() + n++; used.add(id); return { id, t, x: keepBold(e) }; }).filter((b) => b.x);
    const same = blocks.length === was.length && blocks.every((b, i) => b.x === was[i].x && b.t === was[i].t);
    if (!same && blocks.length) { const first = blocks.find((b) => { const o = was.find((w) => w.id === b.id); return !o || o.x !== b.x || o.t !== b.t; }); addVersion(`You edited “${(first ? first.x : blocks[0].x).replace(/\*\*/g, '').slice(0, 24).trim()}…”`, '', blocks); }
    outputMode(null); $('[data-act="out-edit"]', panel)?.focus({ preventScroll: true }); if (!same) toast(`Saved as version ${D.versions[0].n}`);
  }
  function askChange(id) {
    const blocks = docNow().blocks, b = blocks.find((x) => x.id === id) || blocks.find((x) => /finance lead/i.test(x.x)) || blocks.find((x) => x.t !== 'h'), bits = b.x.match(/[^.?!]+[.?!]+/g) || [b.x];
    hideSel(); outputMode('ask', { target: b.id, quote: b.x.slice(0, 46).trim() + (b.x.length > 46 ? '…' : ''), better: /finance lead/i.test(b.x) ? F.OUT.better : bits.length > 1 ? bits[0].trim() : b.x.split(',')[0].replace(/[.]?$/, '.') });
  }
  async function sendChange() { const d = D; outputMode('writing'); $('h2', panel).focus({ preventScroll: true }); await wait(1400); if (D !== d || D.mode !== 'writing' || panel.hidden) return; pay(0.004); outputMode('change'); say('One change to check'); }
  function keepChange() { const b = docNow().blocks, t = b.find((x) => x.id === D.target); addVersion(`Sonnet rewrote “${t.x.slice(0, 22).trim()}…”`, 'under $0.01', b.map((x) => (x.id === t.id ? Object.assign({}, x, { x: D.better }) : x))); outputMode(null); toast(`Saved as version ${D.versions[0].n}`); }
  function stepChange(d) { const sc = $('.panel-body', panel), all = $$('ins, del', sc); if (!all.length) return; D.step = ((D.step == null ? -1 : D.step) + d + all.length) % all.length; const e = all[D.step]; sc.scrollTop += e.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * 0.3; e.animate([{ outline: '2px solid currentColor', outlineOffset: '3px' }, { outline: '2px solid transparent', outlineOffset: '3px' }], 700); }
  /* Select words in the document and the request appears beside them. */
  let sel = null; const hideSel = () => { if (sel) { sel.remove(); sel = null; } };
  document.addEventListener('selectionchange', () => {
    const s = getSelection(), node = s && !s.isCollapsed && s.anchorNode && (s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode), block = node && node.closest('#panel .doc:not(.is-diff) [data-block]');
    if (!block || !D || D.mode) return hideSel(); const r = s.getRangeAt(0).getBoundingClientRect(), W = web.getBoundingClientRect();
    if (!sel) { sel = document.createElement('button'); sel.className = 'btn sel-ask scaled'; sel.dataset.act = 'sel-ask'; sel.innerHTML = 'Ask for a change'; sel.onmousedown = (e) => e.preventDefault(); web.append(sel); }
    sel.dataset.block = block.dataset.block; sel.style.left = Math.min(r.left - W.left, W.width - sel.offsetWidth - 12) + 'px'; sel.style.top = (r.top - W.top > 70 ? r.top - W.top - sel.offsetHeight - 6 : r.bottom - W.top + 6) + 'px';
  });
  function closePanel() {
    if (panel.hidden) return false; if (D && panel.dataset.kind === 'output' && D.mode === 'edit') { doneEditing(); return true; } if (D && panel.dataset.kind === 'output' && D.mode && D.mode !== 'writing') { outputMode(null); return true; }
    hideSel(); panel.hidden = true; delete panel.dataset.kind; $('.panel-scrim')?.remove(); $$('.cite.is-on').forEach((c) => c.classList.remove('is-on'));
    if (panelFrom && panelFrom.isConnected) panelFrom.focus({ preventScroll: true }); if (C.on) requestAnimationFrame(drawWarp); fitLast(); return true;
  }

  /* ---------- B11. Report ---------- */
  const rep = {};
  function openReport(ctx, diff) { Object.assign(rep, { ctx, diff }); openDialog(diff ? 'Report these differences' : 'Report this answer', F.reportBody('')); }
  function reportStep() {
    const { ctx, diff } = rep, said = diff ? C.diff.topics.map((t) => `${t.q} ${t.positions.map((p) => `${p.w}: ${p.by.map((b) => MODELS[b.m].nick).join(', ')}`).join('. ')}.`).join(' ') : '';
    openDialog(diff ? 'Report these differences' : 'Report this answer', F.reportMore({ reason: rep.reason, you: ctx.turn.text, model: ctx.a.id, blocks: ctx.a.blocks, file: ctx.turn.kind !== 'short', live: 1, said: said && esc(said), label: diff && 'Differences shown' }), F.reportFoot()); $('textarea', dlg.el).focus();
  }
  const reportSend = () => openDialog('Report sent', F.reportThanks({}), rep.diff ? '<button class="btn" data-act="close-dialog">Done</button>' : F.reportThanksFoot());

  /* ---------- A6. Search, and everything the keyboard can do, in one box ---------- */
  const cmd = { q: '', at: 0, recent: [...F.RECENT_SEARCHES], all: null };
  const hasAnswer = () => view === 'thread' && !C.on && T.turns.length && T.turns[T.turns.length - 1].ans;
  const ACTIONS = () => [
    ['New thread', 'compose', `${CMD}${SHIFT}O`, () => showNew()],
    ['Choose a mode or model', 'settings', `${CMD}/`, () => openPicker('mode', $('[data-act="mode"]', main)), () => !!$('[data-act="mode"]', main)],
    ['Compare this answer', 'compare', `${CMD}Enter`, () => compareFrom(ctxOf($('.turn-last .answer', main)), $('.turn-last [data-act="compare"]', main)), hasAnswer],
    ['What the model saw', 'source', 'I', () => openSaw(ctxOf($('.turn-last .answer', main))), hasAnswer],
    ['Edit several threads', 'draft', '', () => startEdit()],
    ['Show or hide the sidebar', 'sidebar', `${CMD}B`, () => toggleSide(), () => !phoneLayout()],
    ['Plans and credit', 'plan', '', () => notYet('Plans and credit')],
  ].filter((a) => !a[4] || a[4]());
  function openSearch(text) {
    Object.assign(cmd, { q: text || '', at: 0, all: null });
    openDialog('Search and commands', `<div class="cmd-list" role="listbox" id="cmd-list" aria-label="Results"></div>`, `<div class="cmd-foot"><span>Narrow</span>${['in:pricing', 'has:code', 'has:file'].map((x) => `<button class="link" data-ins="${x}">${x}</button>`).join('')}<span class="grow"></span><span class="cmd-keys" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> Move <kbd>Enter</kbd> Open <kbd>Esc</kbd> Close</span></div>`, 'cmd');
    dlg.el.insertAdjacentHTML('afterbegin', `<h2 class="visually-hidden">Search and commands</h2><div class="cmd-top">${F.searchBox({ live: 1, q: cmd.q, placeholder: 'Search, or type a command', attr: 'data-find="all" role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-autocomplete="list"' })}</div>`); paintCmd(); $('.search-input', dlg.el).focus();
  }
  function paintCmd() {
    const words = cmd.q.toLowerCase().split(/\s+/).filter((w) => w && !/^(in|has):/.test(w)), acts = ACTIONS().filter((a) => words.length && words.every((w) => a[0].toLowerCase().split(/\s+/).some((x) => x.startsWith(w)))), shown = cmd.q.trim() ? acts.slice(0, 3) : ACTIONS();
    cmd.acts = shown; const list = $('.cmd-list', dlg.el), head = shown.length ? `<section class="hits" role="group" aria-label="Commands"><h2>Commands</h2>${shown.map((a, i) => `<button class="option" data-cmd="${i}">${icon(a[1])}<span>${a[0]}</span>${a[2] ? `<kbd>${a[2]}</kbd>` : ''}</button>`).join('')}</section>` : '';
    const found = F.searchBody({ q: cmd.q, recent: cmd.recent, all: cmd.all }), none = /class="none"/.test(found);
    list.innerHTML = cmd.q.trim() ? (none && shown.length ? head : head + found) : found + head; $('.search-start', list)?.classList.add('hits');
    $$('.hit, .option', list).forEach((b, i) => { b.id = 'cmd-' + i; b.setAttribute('role', 'option'); b.tabIndex = -1; }); $('[data-act="search-clear"]', dlg.el).hidden = !cmd.q;
    $$('[data-ins]', dlg.el).forEach((b) => b.classList.toggle('is-used', cmd.q.includes(b.dataset.ins))); $('.sheet-body', dlg.el).scrollTop = 0; moveCmd(0, true);
    clearTimeout(cmd.t); cmd.t = setTimeout(() => { if (dlg && cmd.q) { const n = $$('.hit', list).length; say(n ? `${n} ${n === 1 ? 'result' : 'results'}` : 'Nothing found'); } }, 500);
  }
  function moveCmd(d, start) {
    const all = $$('[role="option"]', dlg.el), box = $('.search-input', dlg.el); if (!all.length) return box.removeAttribute('aria-activedescendant'); cmd.at = start ? 0 : (cmd.at + d + all.length) % all.length;
    all.forEach((b, i) => { b.classList.toggle('is-at', i === cmd.at); b.setAttribute('aria-selected', i === cmd.at); }); box.setAttribute('aria-activedescendant', all[cmd.at].id); if (!start) all[cmd.at].scrollIntoView({ block: 'nearest' });
  }
  function setCmd(text) { const f = $('.search-input', dlg.el); f.value = text; cmd.q = text; cmd.all = null; paintCmd(); f.focus(); f.setSelectionRange(text.length, text.length); }
  function openHit(d) {
    const find = cmd.q.replace(/\b(in|has):\S*/g, '').trim(); if (find) cmd.recent = [find, ...cmd.recent.filter((r) => r !== find)].slice(0, 5); closeDialog();
    if (d.open === 'output') return openOutput(sampleDoc);
    if (d.open === 'source') { if (T.title !== S.TITLE) openThread(rowFor('main')); return openSource(d.page, find); }
    openThread(rowFor(d.open), d.k === 'message' && find ? { q: find, at: d.find } : null); $('.scroll', main).focus?.();
  }
  function startEdit(id) { if (phoneLayout()) web.classList.add('at-home'); else if (web.classList.contains('no-side')) toggleSide(); home.edit = new Set(id ? [id] : []); renderSide(); $('.row[data-open]', side)?.focus(); say('Choose threads'); }

  /* ---------- Compare. One column per answer when there is room, the phone's layout when there isn't. ---------- */
  const listed = () => order.map((id) => C.set[id]), doneIds = () => order.filter((id) => C.set[id].state === 'done'), busy = () => listed().filter((m) => m.state === 'writing' || m.state === 'waiting').length;
  const cell = (id, state) => ({ id, state, cost: P.money(PRICE[id][C.turn.kind]), blocks: blocksFor(id, C.turn.kind, C.turn.text) });
  const combineCost = () => PRICE[C.selected][C.turn.kind] + 0.01;
  const wide = () => !phoneLayout() && (main.clientWidth - 16) / order.length >= token('--compare-column-min');
  const boxOf = (id) => $(wide() ? `.cmp-answers [data-col="${id}"]` : `#narrow [data-ans="${id}"]`, main);
  function startCompare(turn, ids, have, o) {
    closePop(true); closePanel(); o = o || {}; order = ids; C.last = [...ids]; const first = have[0] || ids[0];
    Object.assign(C, { on: true, turn, selected: first, view: first, topic: null, from: null, diffState: 'none', diff: null, late: null, touched: false, hl: null, streams: {}, set: {} });
    ids.forEach((id) => { C.set[id] = cell(id, (o.states && o.states[id]) || (have.includes(id) ? 'done' : 'waiting')); });
    if (o.ready) settled(); renderCompare(); if (o.ready) return;
    ids.filter((id) => C.set[id].state !== 'done' && C.set[id].state !== 'failed').forEach((id, i) => run(id, 400 + i * 600, 18 - i, q.get('fail') && id === 'carbon'));
  }
  /* A finished comparison, opened again. Nothing is charged twice. */
  function settled() { const ids = doneIds(); C.diff = ids.length > 1 ? P.diffFor(ids) : null; C.diffState = ids.length < 2 ? 'alone' : C.turn.kind !== 'file' || !C.diff.topics.length ? 'agree' : 'ready'; C.view = 'diff'; }
  function reopen(turn, show) { const was = turn.ans && turn.group.ids.includes(turn.ans.id) ? turn.ans.id : null; startCompare(turn, turn.group.ids, [], { ready: 1, states: turn.group.states }); if (was) C.selected = was; if (show) C.selected = C.view = show; renderCompare(); }
  function renderCompare() {
    const sc0 = C.drawn && $('.scroll', main), y = sc0 ? sc0.scrollTop : 0, w = wide(); C.drawn = true; view = 'thread';
    const parts_ = {}; Object.entries(C.streams).forEach(([id, s]) => { if (C.set[id].state === 'writing') { parts_[id] = s.part; s.stop(); } });
    web.classList.toggle('in-compare', w); web.classList.remove('at-home');
    main.innerHTML = w
      ? `${compareHeader()}<div class="scroll"><div class="cmp" style="--n:${order.length}"><svg class="warp" aria-hidden="true"></svg>${headsHTML()}<div class="cmp-diff">${diffWideHTML()}</div><div class="cmp-row cmp-answers">${order.map((id) => `<div class="col" role="group" aria-label="${MODELS[id].name}" data-col="${id}"></div>`).join('')}</div></div></div><div class="dock"><div class="toast-slot"></div>${composerHTML()}</div>`
      : `${compareHeader()}<div class="scroll"><div class="narrow" id="narrow"><div data-pane="diff"></div>${order.map((id) => `<div data-ans="${id}"></div>`).join('')}</div></div><div class="dock"><div class="toast-slot"></div><div class="choose-slot"></div></div>`;
    order.forEach((id) => { paintCol(id); if (parts_[id] != null) streamCol(id, parts_[id]); }); if (!w) paintNarrow();
    const sc = $('.scroll', main); sc.scrollTop = y;
    sc.addEventListener('scroll', () => { C.touched = C.touched || sc.scrollTop > 20; $('.cmp-heads', main)?.classList.toggle('is-scrolled', sc.scrollTop > 2); }, { passive: true });
    if (w) wireField(); renderSide(); markTopic(); requestAnimationFrame(drawWarp);
  }
  function headsHTML() {
    return `<div class="cmp-heads"><div class="cmp-row" role="radiogroup" aria-label="Reply to">${order.map((id, i) => {
      const m = C.set[id], M = MODELS[id], on = C.selected === id, t = C.topic && C.diff.topics.find((x) => x.id === C.topic), pos = t && t.positions.find((p) => p.by.some((b) => b.m === id));
      const sub = pos ? pos.w : t ? 'Doesn’t discuss it' : { done: `${M.time} · ${m.cost}`, writing: 'Writing', waiting: 'Waiting', failed: 'Failed. You weren’t charged' }[m.state];
      return `<div class="col ${m.state === 'failed' ? 'is-failed' : ''}" data-head="${id}"><div class="col-head"><button role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-act="select-col" data-model="${id}" ${m.state === 'failed' ? 'disabled' : ''}><span class="col-name">${mark(i, order.length)}${M.name}</span><span class="col-sub ${pos ? 'is-position' : ''}">${esc(sub)}</span></button>${m.state === 'done' ? P.btn('Keep', '', `data-act="keep" data-model="${id}" data-tip="Keep ${M.nick}’s answer in the thread"`) : ''}</div></div>`;
    }).join('')}</div>${C.topic ? `<div class="cmp-lock"><button class="topicbar" data-act="untopic" data-tip="Back to differences|Esc">${icon('back', 'small')}<span>Differences</span></button><strong>${esc(C.diff.topics.find((x) => x.id === C.topic).q)}</strong></div>` : ''}</div>`;
  }
  const listWords = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]);
  function diffWideHTML() {
    const done = doneIds().length, more = busy(), s = C.diffState, wait_ = (text, b) => `<div class="cmp-wait"><h2 class="visually-hidden">Differences</h2><p>${text}</p>${b || ''}</div>`;
    if (s === 'none') return wait_(`Differences appear here when ${more === 1 ? 'the last answer finishes' : `all ${P.count(order.length)} finish`}.`, done >= 2 && more ? P.btn(`Show differences now, ${done} of ${order.length}`, '', 'data-act="diff-now"') : '');
    if (s === 'working') return wait_('Finding where they differ. Each answer is below.');
    if (s === 'alone') return wait_('Differences need two answers. Try the one that failed again, or keep the answer you have.');
    const d = C.diff, n = d.topics.length, sel = MODELS[C.selected], foot = `<p class="diff-foot cmp-foot">Worked out by a small, fast model from these ${P.count(d.models.length)} answers, under $0.01. <button class="link" data-act="report-diff">Report</button></p>`;
    const agree = (title, items) => `<section class="wtopic is-agree" data-joined="${d.models.join(',')}"><h${n ? 3 : 2} class="${n ? 'topic-q' : 'diff-title'}">${title}</h${n ? 3 : 2}><ul class="agree">${items.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></section>`;
    if (s === 'agree') return `${agree('These answers agree', X.agreedOn(C.turn.kind, d))}<p class="diff-foot cmp-foot">Nothing to settle. Keep the one that reads best.</p>`;
    const late = C.late ? `<button class="add-late" data-act="add-late">${icon('plus', 'small')}<span>Add ${MODELS[C.late].name}</span><small>under $0.01</small></button>` : '';
    return `<div class="cmp-title"><h2 class="diff-title">They differ on ${P.count(n)} ${n === 1 ? 'thing' : 'things'}.</h2><button class="btn btn-main" data-act="combine">Combine with ${sel.nick}, ${P.about(combineCost())}</button></div>${late}${d.topics.map(topicWide).join('')}${agree('They agree', d.agree)}${foot}`;
  }
  /* Every column says where it stands, in words, so it can be read alone. A thread above the words ties the columns that share a position. */
  function topicWide(t) {
    const lanes = [];
    t.positions.forEach((p) => { const cols = p.by.map((b) => order.indexOf(b.m)).sort((a, b) => a - b); if (cols.length < 2) return; let k = 0; while (lanes.some((l) => l.k === k && !(cols[cols.length - 1] < l.cols[0] || cols[0] > l.cols[l.cols.length - 1]))) k++; lanes.push({ k, cols }); });
    const n = lanes.length ? Math.max(...lanes.map((l) => l.k)) + 1 : 0, said = new Set();
    const cells = order.map((id, k) => {
      const p = t.positions.find((x) => x.by.some((b) => b.m === id)), at = `grid-column:${k + 1}`;
      if (!p) return `<p class="position-none" style="${at};grid-row:1" data-none-col="${k}">${!C.diff.models.includes(id) ? (C.set[id].state === 'failed' ? 'No answer' : 'Not compared yet') : 'Doesn’t discuss it'}</p>`;
      const b = p.by.find((x) => x.m === id), again = said.has(p.w), who = p.by.length > 1 ? `<span class="visually-hidden">, ${listWords(p.by.map((x) => MODELS[x.m].nick))}</span>` : ''; said.add(p.w);
      return `<${again ? 'p aria-hidden="true"' : 'h4'} class="position-word" style="${at};grid-row:1">${esc(p.w)}${again ? '' : who}</${again ? 'p' : 'h4'}><button class="quote" style="${at};grid-row:2" data-topic="${t.id}" data-model="${id}" data-passage-ref="${b.p}" aria-label="${MODELS[id].nick}, ${esc(p.w)}: ${esc(b.quote)}. Shows this topic in every answer."><q>${esc(b.quote)}</q></button>`;
    }).join('');
    return `<section class="wtopic" data-topic-id="${t.id}"><h3 class="topic-q">${esc(t.q)}</h3>${n ? `<div class="ties" style="--lanes:${n}">${lanes.map((l) => `<i data-tie="${l.cols.join(',')}" style="--lane-at:${l.k}"></i>`).join('')}</div>` : ''}<div class="cmp-row">${cells}</div></section>`;
  }

  /* The strands: one per column, from its name down its answer. Where two agree a thread hangs between them, and passes over any it skips. */
  function drawWarp() {
    const cmp = $('.cmp', main), svg = $('.warp', main); if (!C.on || !cmp || !svg) return;
    const R = cmp.getBoundingClientRect(), sw = parseFloat(getComputedStyle(svg).strokeWidth) || 3, bend = token('--strand-bend'), x = {}, down = [], over = [], gaps = {}, lines = {};
    const rel = (e) => { const r = e.getBoundingClientRect(); return { top: r.top - R.top, bottom: r.bottom - R.top, mid: r.top - R.top + r.height / 2 }; };
    $$('.cmp-heads .col', cmp).forEach((c) => { x[c.dataset.head] = c.getBoundingClientRect().left - R.left + sw / 2 + 2; gaps[c.dataset.head] = []; lines[c.dataset.head] = []; });
    const top = rel($('.cmp-heads', cmp)).bottom + 4;
    $$('[data-none-col]', cmp).forEach((n) => { const s = rel(n.closest('.wtopic')); lines[order[+n.dataset.noneCol]].push([s.top + 6, s.bottom]); });
    $$('[data-tie]', cmp).forEach((t) => {
      const ids = t.dataset.tie.split(',').map((k) => order[+k]), r = rel(t), y = r.top, dip = r.bottom - r.top;
      ids.slice(1).forEach((id, i) => {
        const a = x[ids[i]], z = x[id], skip = order.filter((o) => x[o] > a + 1 && x[o] < z - 1), at = (px) => { const k = (px - a) / (z - a); return y + 4 * dip * k * (1 - k); };
        skip.forEach((o) => over.push(`<path class="is-gap" d="M${x[o] - bend} ${at(x[o] - bend)}L${x[o] + bend} ${at(x[o] + bend)}"/>`)); over.push(`<path d="M${a} ${y}Q${(a + z) / 2} ${y + dip * 2} ${z} ${y}"/>`);
      });
    });
    /* Where they all agree the strands become one, then part again for the answers below. */
    $$('[data-joined]', cmp).forEach((s) => {
      const ids = s.dataset.joined.split(','), r = rel(s), y1 = r.top + 2, y2 = Math.max(y1 + bend * 3, r.bottom + bend), a = x[ids[0]]; if (ids.length < 2) return;
      ids.slice(1).forEach((id) => { gaps[id].push([y1 - bend, y2 + bend]); over.push(`<path d="M${x[id]} ${y1 - bend}Q${x[id]} ${y1} ${x[id] - bend} ${y1}H${a}"/><path d="M${a} ${y2}H${x[id] - bend}Q${x[id]} ${y2} ${x[id]} ${y2 + bend}"/>`); });
    });
    const answers = $('.cmp-answers', cmp), from = rel(answers).top - bend;
    order.forEach((id) => {
      const art = $(`[data-col="${id}"] .compared`, answers), state = C.set[id].state, end = art ? rel(art).bottom - 8 : top + 40, cls = { waiting: 'is-waiting', writing: 'is-writing', failed: 'is-failed', done: '' }[state];
      const cuts = [...gaps[id].map((g) => [...g, 'gap']), ...(state === 'done' ? lines[id] : []).map((g) => [...g, 'none'])].sort((a, b) => a[0] - b[0]); let y = top;
      const seg = (a, b) => { if (b - a < 1) return; const read = C.diffState === 'ready' || C.diffState === 'agree' ? from : a; if (read > a) down.push(`<path class="${cls}" d="M${x[id]} ${a}V${Math.min(b, read)}"/>`); if (b > Math.max(a, read)) down.push(`<path class="${cls || (read > top ? 'is-quiet' : '')}" d="M${x[id]} ${Math.max(a, read)}V${b}"/>`); };
      cuts.forEach(([a, b, k]) => { seg(y, a); if (k === 'none') down.push(`<path class="is-none" d="M${x[id]} ${a + 4}V${b - 4}"/>`); y = Math.max(y, b); }); seg(y, Math.max(y, end));
    });
    svg.innerHTML = down.join('') + over.join('');
  }
  let wideAt = null;
  new ResizeObserver(() => { if (!C.on) return fitLast(); const w = wide(); if (w !== wideAt && web.classList.contains('in-compare') !== w) { wideAt = w; return renderCompare(); } wideAt = w; drawWarp(); }).observe(main);

  function markTopic() {
    $$('.passage.is-marked', main).forEach((p) => p.classList.remove('is-marked')); if (!C.topic || !C.diff) return;
    C.diff.topics.find((t) => t.id === C.topic).positions.forEach((p) => p.by.forEach((b) => { const box = boxOf(b.m); $(`[data-passage="${b.p}"]`, box || main)?.classList.add('is-marked'); }));
  }
  const glide = () => (reduce() || instant ? 'instant' : 'smooth');
  function lockTopic(topic, model, ref) {
    C.topic = topic; C.from = ref; C.selected = model; paintHeads(); markTopic(); drawWarp();
    const sc = $('.scroll', main), p = $(`[data-col="${model}"] [data-passage="${ref}"]`, main); if (p) sc.scrollTo({ top: Math.max(0, p.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientHeight * 0.4), behavior: glide() });
    say(`${C.diff.topics.find((t) => t.id === topic).q} Marked in every answer.`); $('[data-act="untopic"]', main)?.focus({ preventScroll: true });
  }
  function unlock() {
    if (!C.on || !C.topic) return false; const ref = C.from; C.topic = null;
    if (wide()) { paintHeads(); markTopic(); drawWarp(); $('.scroll', main).scrollTo({ top: 0, behavior: glide() }); $(`.quote[data-passage-ref="${ref}"]`, main)?.focus({ preventScroll: true }); }
    else { C.view = 'diff'; paintNarrow(); $(`.quote[data-passage-ref="${ref}"]`, main)?.focus(); }
    return true;
  }
  function paintHeads() { const h = $('.cmp-heads', main); if (!h) return; const at = h.contains(document.activeElement) && document.activeElement.dataset, was = at && [at.act, at.model]; h.outerHTML = headsHTML(); if (was) $(`.cmp-heads [data-act="${was[0]}"]${was[1] ? `[data-model="${was[1]}"]` : ''}`, main)?.focus({ preventScroll: true }); }
  function paintCol(id) { const b = boxOf(id); if (b) b.innerHTML = P.comparedAnswer(id, { models: listed(), os: 'ios' }); }
  function streamCol(id, from) { const el = $('.prose', boxOf(id)); if (el) C.streams[id] = P.stream(el, 18, () => finish(id), from); }
  async function run(id, delay, rate, fails) {
    const here = C.set, me = C.set[id]; await wait(delay); if (C.set !== here || !C.on || me.state !== 'waiting') return;
    me.state = 'writing'; refresh(id); streamCol(id);
    const t = setInterval(() => { if (!C.on || C.set !== here || me.state !== 'writing') return clearInterval(t); drawWarp(); }, 250);
    if (fails) { await wait(2600); if (C.set !== here || me.state !== 'writing') return; C.streams[id].stop(); me.state = 'failed'; refresh(id); say(MODELS[id].name + ' failed. The others carry on.'); settle(); }
  }
  function finish(id) { C.set[id].state = 'done'; pay(PRICE[id][C.turn.kind]); refresh(id); say(MODELS[id].name + ' finished'); settle(id); }
  function refresh(id) { paintCol(id); paintHeads(); if (wide()) { if (C.diffState === 'none') $('.cmp-diff', main).innerHTML = diffWideHTML(); drawWarp(); } else paintNarrow(); }
  function settle(id) {
    if (C.diffState === 'ready' && id && !C.diff.models.includes(id)) { C.late = id; return refreshDiff(); }
    if (busy()) return refreshDiff(); if (C.diffState !== 'ready' && C.diffState !== 'working') makeDiff();
  }
  async function makeDiff() {
    const ids = doneIds(), here = C.set; C.late = null; if (ids.length < 2) { C.diffState = 'alone'; return refreshDiff(); }
    C.diff = P.diffFor(ids); C.diffState = 'working'; if (!C.touched) C.view = 'diff'; refreshDiff(); await wait(1600); if (C.set !== here || !C.on) return;
    C.diffState = C.turn.kind !== 'file' || !C.diff.topics.length ? 'agree' : 'ready'; pay(0.004); refreshDiff(true); say(C.diffState === 'agree' ? 'These answers agree' : 'Differences ready: ' + C.diff.topics.map((t) => t.q).join(' '));
  }
  /* Differences arrive above the answers. If you are reading, your place holds and a button says they are ready. */
  function refreshDiff(arrived) {
    if (!wide()) return paintNarrow();
    const sc = $('.scroll', main), box = $('.cmp-diff', main), before = box.offsetHeight; box.innerHTML = diffWideHTML(); const grew = box.offsetHeight - before;
    if (C.touched && sc.scrollTop > 0) { sc.scrollTop += grew; if (arrived) toast('Differences are ready', 'Read them', () => sc.scrollTo({ top: 0, behavior: glide() })); }
    else if (arrived && !reduce()) $$('.cmp-title, .wtopic .topic-q, .wtopic .position-word, .wtopic .quote', box).forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 40 * Math.min(i, 6), easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }));
    paintHeads(); drawWarp();
  }
  /* Narrow screens use the phone's Compare: one answer at a time, the rail within reach. */
  function paintNarrow() {
    const box = $('#narrow', main); if (!box) return; const v = C.view, s = C.diffState, diff = $('[data-pane="diff"]', box);
    $$('[data-ans]', box).forEach((b) => { b.hidden = b.dataset.ans !== v; }); diff.hidden = v !== 'diff';
    if (v === 'diff') { diff.innerHTML = P.differences({ diff: C.diff || { models: order, topics: [], agree: [] }, models: listed(), diffState: s === 'none' ? 'waiting' : s, agree: s === 'agree' ? X.agreedOn(C.turn.kind, C.diff) : null, add: C.late }); $('.add-late', diff)?.setAttribute('data-act', 'add-late'); P.drawStrands(diff); }
    $('.choose-slot', main).innerHTML = P.choose({ view: v, diff: C.diff || P.DIFF3, models: listed(), diffState: s, selected: C.selected, topic: C.topic, combineCost: P.about(combineCost()), now: doneIds().length >= 2 && busy() && s === 'none', diffSub: s === 'ready' && v !== 'diff' && !C.topic ? 'Ready to read' : '' });
  }
  function showNarrow(id, topic, ref) { C.view = id; C.topic = topic || null; C.from = ref || null; if (id !== 'diff' && C.set[id].state !== 'failed') C.selected = id; paintNarrow(); markTopic(); const sc = $('.scroll', main), m = $(`[data-ans="${id}"] .is-marked`, main); sc.scrollTop = 0; if (topic && m) sc.scrollTop = m.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * 0.35; }
  function selectCol(id) { if (C.set[id].state === 'failed') return; C.selected = id; $$('.cmp-heads [role="radio"]', main).forEach((b) => { const on = b.dataset.model === id; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; if (on) b.focus({ preventScroll: true }); }); const c = $('[data-act="combine"]', main), f = field(); if (c) c.textContent = `Combine with ${MODELS[id].nick}, ${P.about(combineCost())}`; if (f) f.placeholder = `Reply to ${MODELS[id].nick}`; say('Replying to ' + MODELS[id].name); }

  /* Models still writing when you leave finish in the background, so they are charged like any other. */
  function endStreams() { Object.values(C.streams).forEach((s) => s.stop && s.stop()); C.on = false; C.drawn = false; listed().forEach((m) => { if (m.state === 'writing' || m.state === 'waiting') { m.state = 'done'; pay(PRICE[m.id][C.turn.kind]); } }); C.turn.group = { ids: [...order], states: Object.fromEntries(listed().map((m) => [m.id, m.state])) }; }
  function setKept(id) { const t = C.turn; if (C.on) endStreams(); if (!t.ans || t.ans.id !== id || t.ans.kind === 'combined') t.ans = makeAns(id, t.kind, 'you chose it', { text: t.text, picked: t.group.ids.length }); }
  function leave() { if (!C.on) return; if (C.turn.ans) endStreams(); else setKept(doneIds()[0] || C.selected); backToThread(); }
  function backToThread() { const i = T.turns.indexOf(C.turn); renderThread(); const sc = $('.scroll', main), a = $(`[data-turn="${i}"] .answer`, sc); if (a) sc.scrollTop = Math.max(0, a.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 60); $(`[data-turn="${i}"] .answer .branchpoint`, main)?.focus({ preventScroll: true }); return i; }
  function keep(id) { setKept(id); backToThread(); say('Kept ' + MODELS[id].name); }
  function combine() {
    const id = C.selected, ids = [...C.diff.models], was = C.turn, cost = combineCost(); let t = was; if (cannot(cost)) return; setKept(id);
    const i = T.turns.indexOf(was); if (i < T.turns.length - 1) { t = Object.assign({}, was, { branch: null }); splitAt(i, t, 'Answer'); C.turn = t; }
    const a = makeAns(id, 'combined', `combined from ${ids.length} answers`, { ids, blocks: P.combineFor(ids), cost, said: P.about(cost), secs: 10.2, before: `The ${WORDS[ids.length]} answers cost ${P.money(ids.reduce((s, x) => s + PRICE[x][t.kind], 0))} before this, and the differences under $0.01.` });
    t.ans = null; T.live = t; backToThread(); answer(t, a, { now: 1 });
  }

  function toast(text, action, fn) {
    const slot = $('.toast-slot', main); if (!slot) return; $('.toast', slot)?.remove(); slot.insertAdjacentHTML('afterbegin', `<div class="toast fade-in" role="status"><p>${text}</p>${action ? `<button>${action}</button>` : ''}</div>`);
    const t = $('.toast', slot), timer = setTimeout(() => t.remove(), 6000); if (action) $('button', t).onclick = () => { clearTimeout(timer); t.remove(); fn(); };
  }

  /* ---------- Tooltips: name and key. The first waits, the next is instant. ---------- */
  let tip = null, tipTimer = 0, warm = 0;
  function showTip(el) {
    hideTip(); if (!el.isConnected) return; const [label, key] = el.dataset.tip.split('|');
    tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('aria-hidden', 'true'); tip.innerHTML = `<span>${esc(label)}</span>${key ? `<kbd>${esc(key)}</kbd>` : ''}`; document.body.append(tip);
    const r = el.getBoundingClientRect(), x_ = r.left + r.width / 2 - tip.offsetWidth / 2; let y = r.bottom + 6; if (y + tip.offsetHeight > innerHeight - 8) y = r.top - tip.offsetHeight - 6;
    tip.style.left = Math.max(8, Math.min(x_, innerWidth - tip.offsetWidth - 8)) + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { clearTimeout(tipTimer); if (tip) { tip.remove(); tip = null; warm = performance.now(); } }
  const tipOn = (e) => { const el = e.target.closest?.('[data-tip]'); if (!el || (e.type === 'focusin' && !el.matches(':focus-visible'))) return; clearTimeout(tipTimer); const fresh = performance.now() - warm < 500 || tip; tipTimer = setTimeout(() => showTip(el), fresh ? 0 : 450); };
  if (matchMedia('(hover: hover)').matches) { web.addEventListener('mouseover', tipOn); web.addEventListener('mouseout', (e) => { if (e.target.closest?.('[data-tip]')) hideTip(); }); }
  web.addEventListener('focusin', tipOn); web.addEventListener('focusout', hideTip);
  web.addEventListener('pointerdown', (e) => { instant = false; hideTip(); if (pop && !pop.el.contains(e.target) && !pop.anchor.contains(e.target)) closePop(true); });
  web.addEventListener('mousemove', (e) => { const o = dlg && e.target.closest?.('.cmd-list [role="option"]'); if (o && !o.classList.contains('is-at') && (e.movementX || e.movementY)) { cmd.at = $$('[role="option"]', dlg.el).indexOf(o) ; moveCmd(0); } });

  /* ---------- Typing in boxes other than the composer ---------- */
  web.addEventListener('input', (e) => {
    const t = e.target, f = t.dataset.find;
    if (f === 'model') { pk.q = t.value; paintPicker(); } if (f === 'all') { cmd.q = t.value; cmd.all = null; paintCmd(); } if (f === 'source') { src.q = t.value; src.i = 1; paintSource(true); }
  });

  /* ---------- Clicks ---------- */
  const threadRow = () => allRows().find((r) => r.T === T);
  web.addEventListener('click', (e) => {
    const t = e.target, is = (s) => t.closest(s); instant = e.detail === 0; let x;
    if ((x = is('.cite'))) {
      $$('.cite.is-on').forEach((c) => c.classList.remove('is-on')); if (x.dataset.cite) { x.classList.add('is-on'); return openSource(F.CITES[x.dataset.cite]); }
      const c = ctxOf(x), from = x.dataset.from.split(',').map((i) => c.a.ids[i]); now = c; return void openPop(x, `<h2>From ${from.length === 1 ? 'one answer' : WORDS[from.length] + ' answers'}</h2><div class="sheet-body">${from.map((id) => `<button class="option" data-from-model="${id}"><span><strong>${MODELS[id].name}</strong><small>${F.plain(blocksFor(id, 'file')[0].x)}</small></span>${icon('right', 'small')}</button>`).join('')}</div>`, 'pop', 'From these answers');
    }
    if ((x = is('[data-from-model]'))) { closePop(true); return reopen(now.turn, x.dataset.fromModel); }
    if ((x = is('.filechip'))) return /interviews/.test(x.textContent) ? openSource(4) : notYet('Opening this file');
    if ((x = is('[data-star]'))) { const id = x.dataset.star; st.fav = st.fav.includes(id) ? st.fav.filter((f) => f !== id) : st.fav.concat(id); return paintPicker(); }
    if ((x = is('[data-model-id]'))) return pickModel(x.dataset.modelId);
    if ((x = is('[data-mode]'))) return chooseMode(x.dataset.mode);
    if ((x = is('[data-allow]'))) { st.allowed = st.allowed.concat(x.dataset.allow); say(COMPANIES[x.dataset.allow].name + ' allowed'); pickerShell(); return pickModel(pk.want, true); }
    if ((x = is('[data-filter]'))) { const k = x.dataset.filter; pk.filters = pk.filters.includes(k) ? pk.filters.filter((f) => f !== k) : pk.filters.concat(k); return paintPicker(); }
    if ((x = is('[data-cmd]'))) { const a = cmd.acts[+x.dataset.cmd]; closeDialog(); return a[3](); }
    if ((x = is('[data-hit]'))) return openHit(F.LIB[+x.dataset.hit]);
    if ((x = is('[data-recent]'))) return setCmd(x.dataset.recent);
    if ((x = is('[data-ins]'))) { const w = x.dataset.ins, has = cmd.q.includes(w); return setCmd(has ? cmd.q.replace(w, '').replace(/\s+/g, ' ').trim() : (cmd.q.trim() + ' ' + w + ' ').trimStart()); }
    if ((x = is('[data-more-hits]'))) { cmd.all = x.dataset.moreHits; return paintCmd(); }
    if ((x = is('[data-move]'))) { const ids = st.moving; closePop(true); return homeDo(ids, 'Move', x.dataset.move); }
    if ((x = is('.row[data-open]'))) {
      const id = x.dataset.open, r = allRows().find((y) => y.id === id) || (home.cont && home.cont.id === id ? home.cont : null); if (!r) return;
      if (home.edit && x.closest('#side')) { if (home.edit.has(id)) home.edit.delete(id); else home.edit.add(id); renderSide(); return void $(`.row[data-open="${id}"]`, side)?.focus({ preventScroll: true }); }
      if (r.T && r.T === T && view === 'thread' && !C.on) return web.classList.remove('at-home'); return openThread(r);
    }
    if (is('.project')) return notYet('Projects');
    if ((x = is('[data-leave]'))) { const id = x.dataset.leave; now.out = now.out.includes(id) ? now.out.filter((k) => k !== id) : now.out.concat(id); paintSaw(); return void $(`[data-leave="${id}"]`, panel)?.focus({ preventScroll: true }); }
    if ((x = is('[data-page-to]'))) { src.page = +x.dataset.pageTo; return paintSource(false, true); }
    if ((x = is('[data-version]'))) { const n = +x.dataset.version; closePop(); return outputMode(null, { look: n === D.versions[0].n ? null : n }); }
    if ((x = is('[data-reason]'))) { rep.reason = x.dataset.reason; return reportStep(); }
    if ((x = is('.quote'))) return wide() ? lockTopic(x.dataset.topic, x.dataset.model, x.dataset.passageRef) : showNarrow(x.dataset.model, x.dataset.topic, x.dataset.passageRef);
    if ((x = is('.opener-btn')) && x.dataset.model) return showNarrow(x.dataset.model);
    if ((x = is('.rail-item'))) return showNarrow(x.dataset.model, x.dataset.model === 'diff' ? null : C.topic);
    if ((x = is('.rail-pick'))) return void openPop(x, `<div class="sheet-body">${['diff', ...order].map((id) => `<button class="option" data-show="${id}"><span><strong>${id === 'diff' ? 'Differences' : MODELS[id].name}</strong></span></button>`).join('')}</div>`, 'pop', 'Show');
    if ((x = is('[data-show]'))) { closePop(true); return showNarrow(x.dataset.show); }
    const a = is('[data-act]'); if (!a) return; const act = a.dataset.act, inPop = pop && pop.el.contains(a), ctx = () => (inPop ? (pop.el.matches('.menu') ? menuCtx : now) : ctxOf(a));
    if (pop && pop.anchor === a) return closePop();
    switch (act) {
      case 'send': return send();
      case 'stop': return stop();
      case 'continue': { const tn = T.turns[+a.closest('[data-turn]').dataset.turn]; return tn === T.turns[T.turns.length - 1] ? carryOn(tn) : bench('Only the newest answer can carry on.'); }
      case 'ask-again': { const tn = T.turns[+a.closest('[data-turn]').dataset.turn]; renderThread(); toTurn(T.turns.length - 1); return begin(tn); }
      case 'unhide': T.turns[+a.closest('[data-turn]').dataset.turn].hidden = false; return renderThread(true);
      case 'copy': { const o = a.innerHTML; a.innerHTML = icon('check'); a.classList.add('copied'); a.setAttribute('aria-label', 'Copied'); say('Copied'); return void setTimeout(() => { a.innerHTML = o; a.classList.remove('copied'); a.setAttribute('aria-label', 'Copy answer'); }, 1400); }
      case 'receipt': return openReceipt(ctxOf(a), a);
      case 'compare': return compareFrom(ctxOf(a), a);
      case 'saw': { const c = ctx(); closePop(true); return openSaw(c); }
      case 'saw-retry': return sawRetry();
      case 'retry-with': { const c = ctx(), an = pop ? pop.anchor : a; closePop(true); if (c.canned) return bench(OLDER); return openPicker('retry', an, c); }
      case 'mode': return openPicker('mode', a);
      case 'several': pk.several = !pk.several; pk.set = pk.several ? (MODELS[pk.mode] ? [pk.mode] : ['sonnet', 'sol'].filter((id) => st.allowed.includes(MODELS[id].co))) : []; return paintPicker();
      case 'several-done': return severalDone();
      case 'filters-clear': if (dlg) return setCmd(cmd.q.replace(/\b(in|has):\S*\s*/g, '')); pk.filters = []; return paintPicker();
      case 'search-clear': { const f = $('input', a.closest('.searchbox')); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); return f.focus(); }
      case 'find-prev': return stepFind(-1, a.closest('#panel') ? src : T.find);
      case 'find-next': return stepFind(1, a.closest('#panel') ? src : T.find);
      case 'find-close': if (a.closest('#panel')) { src.q = $('.search-input', panel).value = ''; paintSource(); return $('.search-input', panel).focus(); } T.find = null; return renderThread(true);
      case 'close-panel': return closePanel();
      case 'close-dialog': case 'close-sheet': return closePop() || closeDialog();
      case 'hide-side': case 'show-side': return toggleSide();
      case 'home': web.classList.add('at-home'); return void $('[data-act="hide-home"]', side)?.focus();
      case 'hide-home': return web.classList.remove('at-home');
      case 'new': return showNew();
      case 'search': return openSearch();
      case 'temp': st.temp = !st.temp; showNew(); return say(st.temp ? 'Temporary is on' : 'Temporary is off');
      case 'account': return void openPop(a, `<h2 class="visually-hidden">Account</h2><div class="sheet-body">${S.home.account({ left: st.allowance, credit: st.credit })}</div>`, 'pop', 'Account');
      case 'edit-list': return startEdit();
      case 'edit-done': home.edit = null; renderSide(); return void $('[data-act="edit-list"]', side)?.focus();
      case 'edit-all': { const all = allRows(); home.edit = home.edit.size === all.length ? new Set() : new Set(all.map((r) => r.id)); renderSide(); return void $('[data-act="edit-all"]', side).focus(); }
      case 'edit-do': { const ids = [...home.edit], w = a.textContent.trim(); return w === 'Move' ? moveTo(ids, a) : homeDo(ids, w); }
      case 'leave': return leave();
      case 'keep': return keep(a.dataset.model || C.selected);
      case 'select-col': return selectCol(a.dataset.model);
      case 'combine': return combine();
      case 'untopic': return unlock();
      case 'diff-now': case 'add-late': return makeDiff();
      case 'again': { const id = a.dataset.model; C.set[id].state = 'waiting'; if (C.view === id) C.selected = id; if (C.diffState === 'alone') C.diffState = 'none'; refresh(id); return run(id, 300, 17); }
      case 'report-diff': return openReport({ turn: C.turn, i: T.turns.indexOf(C.turn), a: makeAns(C.selected, C.turn.kind, ''), compare: true }, true);
      case 'differences': { const c = ctxOf(a); return c.turn.group ? reopen(c.turn) : bench(OLDER); }
      case 'branch-switch': return switchBranch(+a.closest('[data-turn]').dataset.turn);
      case 'reply': { const id = C.selected, i = T.turns.indexOf(C.turn); setKept(id); T.replying = id; if (i < T.turns.length - 1) T.branching = i; backToThread(); return field().focus(); }
      case 'latest': { const sc = $('.scroll', main); return sc.scrollTo({ top: sc.scrollHeight, behavior: glide() }); }
      case 'answer-menu': { const c = ctxOf(a), save = [['Save as output', 'output', 'output'], ['Share', 'share']], end = ['-', ['Report this answer', 'report', 'report']]; return menu(a, c.compare ? [...save, ...end] : [['Retry', 'retry', 'retry', 'R'], ['Ask another model', 'compare', 'retry-with'], ['Edit your message', 'draft', 'edit', 'E'], ['Branch from here', 'branch', 'branch', 'B'], ...save, ...end], c); }
      case 'thread-menu': { const r = threadRow(); return menu(a, [['Rename', 'draft'], ['Move to project', 'folder', r ? 'thread-move' : ''], [home.pinned.includes(r) ? 'Unpin' : 'Pin', 'pin', r ? 'thread-do' : ''], ['Archive', 'archive', r ? 'thread-do' : ''], ['Export', 'share'], '-', ['Delete', 'trash', r ? 'thread-do' : '']]); }
      case 'thread-do': { const r = threadRow(), w = $('span', a).textContent; closePop(true); if (w === 'Delete' || w === 'Archive') showNew(); return homeDo([r.id], w); }
      case 'thread-move': { const an = pop.anchor, r = threadRow(); closePop(true); return moveTo([r.id], an); }
      case 'retry': { const c = menuCtx; closePop(true); return retry(c); }
      case 'edit': { const c = menuCtx; closePop(true); return startEditMessage(c.i); }
      case 'branch': { const c = menuCtx; closePop(true); return branchHere(c); }
      case 'cancel-edit': return cancelEdit();
      case 'cancel-branch': T.branching = null; sync(); return field().focus();
      case 'use-fast': st.mode = 'Fast'; sync(); return field().focus();
      case 'output': { const c = menuCtx; closePop(true); return saveOutput(c); }
      case 'report': { const c = menuCtx; return openReport(c); }
      case 'report-back': return openReport(rep.ctx, rep.diff);
      case 'report-send': return reportSend();
      case 'report-hide': { const c = rep.ctx; closeDialog(); if (c.canned || c.compare) return bench('Hiding works on answers in your own thread.'); c.turn.hidden = true; return renderThread(true); }
      case 'add': return void openPop(a, `<div class="sheet-body">${[['file', 'Upload a file', 'attach'], ['source', 'Sources in Pricing research', 'attach']].map(([i, n, k]) => `<button class="option" data-act="${k}">${icon(i)}<span><strong>${n}</strong></span></button>`).join('')}</div>`, 'pop pop-small', 'Add');
      case 'attach': closePop(true); return attach();
      case 'unfile': T.attach = null; sync(); return field().focus();
      case 'estimate': T.max = !T.max; return sync();
      case 'out-edit': return outputMode('edit', { look: null });
      case 'out-done': return doneEditing();
      case 'out-ask': return askChange();
      case 'sel-ask': return askChange(a.dataset.block);
      case 'ask-cancel': outputMode(null); return void $('[data-act="out-ask"]', panel).focus();
      case 'change-send': return sendChange();
      case 'change-keep': return keepChange();
      case 'change-undo': outputMode(null); return toast('Put back. Nothing changed.');
      case 'out-versions': return void openPop(a, `<h2>Versions</h2><div class="sheet-body">${F.versionsBody(docNow().n, D.versions)}</div>${D.versions.length > 1 ? `<div class="pk-foot">${P.btn(`See what changed since version ${since().n}`, '', 'data-act="version-compare"')}</div>` : ''}`, 'pop', 'Versions');
      case 'version-compare': closePop(true); return outputMode('diff', { from: since().n, step: -1 });
      case 'version-restore': { const n = D.mode === 'diff' ? D.from : D.look, o = D.versions.find((v) => v.n === n); addVersion(`Went back to version ${n}`, '', o.blocks); outputMode(null); return toast(`Version ${n} is back, saved as version ${D.versions[0].n}`); }
      case 'version-done': return outputMode(null);
      case 'change-prev': return stepChange(-1);
      case 'change-next': return stepChange(1);
      case 'out-share': return void openPop(a, `<h2>Share or export</h2><div class="sheet-body">${F.shareBody(true)}</div>`, 'pop', 'Share or export');
      case 'out-copy': try { navigator.clipboard?.writeText(docNow().blocks.map((b) => (b.t === 'li' ? '- ' : '') + b.x).join('\n\n')).catch(() => {}); } catch (_) {} closePop(); return toast('Copied');
      case 'fmt-undo': return void document.execCommand('undo');
      case 'fmt-bold': return void document.execCommand('bold');
      case 'fmt-heading': return void document.execCommand('formatBlock', false, getSelection().anchorNode?.parentElement?.closest('h2') ? 'p' : 'h2');
      case 'fmt-list': return void document.execCommand('insertUnorderedList');
      case 'headings': return notYet('The list of headings');
      case 'dictate': return notYet('Dictation on the web');
      default: closePop(); return notYet(a.dataset.what || a.textContent.trim().slice(0, 40));
    }
  });
  /* A tool in the toolbar must not take the cursor out of the document. */
  web.addEventListener('mousedown', (e) => { if (e.target.closest('[data-act^="fmt-"]')) e.preventDefault(); });
  const moveTo = (ids, anchor) => { st.moving = ids; openPop(anchor, `<h2>Move ${ids.length === 1 ? 'thread' : ids.length + ' threads'} to</h2><div class="sheet-body">${S.home.moveBody()}</div>`, 'pop pop-small', 'Move to project'); };
  function retry(c) { if (T.live) return bench('Stop the answer first.'); if (c.canned) return bench(OLDER); askAgain(c.i, c.a.kind === 'combined' ? Object.assign({}, c.a) : makeAns(c.a.id, c.turn.kind, c.a.why, { text: c.turn.text })); }
  function branchHere(c) { if (c.canned) return bench(OLDER); if (c.i === T.turns.length - 1) return toast('This is the latest answer. Reply to carry on from it.'); branchFrom(c.i); }

  /* ---------- Keys ---------- */
  addEventListener('keydown', (e) => {
    const mod = MAC ? e.metaKey : e.ctrlKey, at = document.activeElement, box = e.target.matches?.('textarea, input'), inDoc = e.target.closest?.('.doc[contenteditable="true"]'), typing = box || inDoc, k = e.key.toLowerCase(); instant = true;
    const take = () => e.preventDefault();
    if (mod && k === 'b') { take(); return inDoc ? void document.execCommand('bold') : dlg ? null : toggleSide(); }
    if (mod && k === 'k') { take(); return dlg && dlg.el.matches('.cmd') ? closeDialog() : openSearch(); }
    if (mod && e.shiftKey && k === 'o') { take(); closeDialog(); return showNew(); }
    if (mod && k === '/') { take(); if (dlg) return; const m = $('[data-act="mode"]', main); return pop && pop.anchor === m ? closePop() : m && openPicker('mode', m); }
    if (mod && k === '.') { take(); return stop(); }
    if (mod && e.key === 'Enter') { take(); if (dlg || pop) return; if (D && D.mode === 'ask' && panel.contains(at)) return sendChange(); if (field() && field().value.trim()) return send({ compare: true }); if (C.on) return; const el = selected(), ans = el && el.matches('.answer') ? el : $('.turn-last .answer', main); return ans && compareFrom(ctxOf(ans), $('[data-act="compare"]', ans), true); }
    if (e.key === 'Escape') {
      /* One thing at a time: menu or dialog, selected words, panel, a locked topic, choosing threads, an edit, a running answer, then the last answer. */
      take(); if (closePop() || closeDialog()) return; if (sel) return getSelection().removeAllRanges(); if (closePanel() || unlock()) return;
      if (home.edit) { home.edit = null; renderSide(); return void $('[data-act="edit-list"]', side)?.focus(); }
      if (T.editing != null) return cancelEdit(); if (T.branching != null) { T.branching = null; return sync(); } if (T.find) { T.find = null; return renderThread(true); } if (stop()) return;
      if (msgs().length && (typing || T.sel < 0)) { at?.blur?.(); return select(msgs().length - 1); } return;
    }
    if (dlg && dlg.el.matches('.cmd')) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { take(); return moveCmd(e.key === 'ArrowDown' ? 1 : -1); } if (e.key === 'Enter' && box) { take(); return $('.is-at', dlg.el)?.click(); } return; }
    if (pop) {
      const search = $('.search-input', pop.el), items = $$(search ? '.sheet-body .option:not([disabled]), .pk-foot button:not([disabled])' : 'button:not([disabled])', pop.el).filter((b) => b.offsetParent), i = items.indexOf(at);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { take(); if (search && i === 0 && e.key === 'ArrowUp') return search.focus(); return items[(i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + items.length) % items.length]?.focus(); }
      if (search && e.key === 'Enter' && at === search) { take(); if (pk.q.trim() && items[0]) items[0].click(); return; }
      if (search && at !== search && !mod && !e.altKey && e.key.length === 1 && e.key !== ' ') return search.focus(); /* typing anywhere in the list goes to its box */
      return;
    }
    if (dlg) return;
    if (at?.matches?.('.cmp-heads [role="radio"]') && /^Arrow(Left|Right)$/.test(e.key)) { take(); const on = order.filter((id) => C.set[id].state !== 'failed'); return selectCol(on[(on.indexOf(C.selected) + (e.key === 'ArrowRight' ? 1 : -1) + on.length) % on.length]); }
    if (box && e.target.matches('.field') && e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { take(); return e.target.closest('.out-ask, #panel') ? sendChange() : send(); }
    if (e.target.dataset?.find === 'source' && e.key === 'Enter') { take(); return stepFind(e.shiftKey ? -1 : 1, src); }
    if (typing || mod || e.altKey || C.on || view !== 'thread') return;
    if (k === 'j' || k === 'k') { take(); return select(T.sel < 0 ? msgs().length - 1 : T.sel + (k === 'j' ? 1 : -1)); }
    const el = selected(); if (!el || !(el === at || el.contains(at) || at === document.body)) return; if (e.key === 'Enter' && at === el) { take(); unselect(); return field()?.focus(); }
    const mine = el.matches('.you'), c = mine ? null : ctxOf(el), i = +(el.closest('[data-turn]')?.dataset.turn ?? -1);
    if (k === 'c') { take(); const b = $('[data-act="copy"]', el); if (b) return b.click(); say('Copied'); return toast('Copied your message'); }
    if (k === 'e') { take(); return startEditMessage(i); }
    if (mine) return;
    if (k === 'm') { take(); return compareFrom(c, $('[data-act="compare"]', el)); }
    if (k === 'i') { take(); return openSaw(c); }
    if (k === 'r') { take(); return retry(c); }
    if (k === 'b') { take(); return branchHere(c); }
  });

  /* ---------- Start. The address can open any state, so each one can be checked. ---------- */
  const start = q.get('view');
  if (start === 'new') showNew();
  else {
    openThread(q.get('open') ? rowFor(q.get('open')) : home.rows[2]);
    if (start === 'compare') {
      const t = T.turns[0], s = q.get('state'), ids = (q.get('models') || 'sonnet,sol,carbon').split(','), fail = q.get('fail');
      if (s === 'writing') startCompare(t, ids, ['sonnet']);
      else if (s === 'uneven') startCompare(t, ids, ['sonnet'], { states: { sonnet: 'done', sol: 'waiting', carbon: 'failed' } });
      else startCompare(t, ids, [], { ready: 1, states: Object.fromEntries(ids.map((id) => [id, fail === id || (fail && id === 'carbon') ? 'failed' : 'done'])) });
      if (q.get('topic')) document.fonts.ready.then(() => setTimeout(() => { const b = $$('.quote', main)[+q.get('topic')]; b && b.click(); }, 60));
    }
  }
  const last = () => $('.turn-last .answer', main), pnl = q.get('panel');
  if (pnl === 'saw') openSaw(ctxOf(last())); if (pnl === 'source') openSource(4, q.get('find')); if (pnl === 'output') { openOutput(sampleDoc); const m = q.get('doc'); if (m === 'edit') outputMode('edit'); if (m === 'ask') askChange(); if (m === 'change') { askChange(); outputMode('change'); } if (m === 'diff') outputMode('diff', { from: since().n, step: -1 }); }
  if (q.has('cmd')) openSearch(q.get('cmd') === '1' ? '' : q.get('cmd'));
  if (q.get('edit')) { startEdit(); home.edit = new Set(['r0', 'r1']); renderSide(); }
  if (q.get('select')) select(msgs().length - 1);
  if (q.get('home')) web.classList.add('at-home');
  document.fonts.ready.then(() => {
    P.drawStrands(main); drawWarp();
    const p = q.get('picker'); if (p === 'compare') $('.turn-last [data-act="compare"]', main).click(); else if (p) { openPicker('mode', $('[data-act="mode"]', main)); if (p === 'several') { pk.several = true; pk.set = ['sonnet', 'sol']; paintPicker(); } }
    if (q.get('receipt')) $('.turn-last .receipt', main).click(); if (q.get('menu')) $('.turn-last [data-act="answer-menu"]', main).click(); if (q.get('account')) $('[data-act="account"]', side).click();
    if (q.get('report')) { openReport(ctxOf(last())); if (q.get('report') === '2') { rep.reason = F.REASONS[0]; reportStep(); } if (q.get('report') === '3') reportSend(); }
  });
  addEventListener('resize', () => { textSize(); closePop(true); sync(); fitLast(); });
  window.Web = { st, home, get T() { return T; }, C, left };
})();
