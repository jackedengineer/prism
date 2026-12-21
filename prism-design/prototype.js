/* Prism phone prototype: Home, Thread, Compare, Differences, Picker, Search, First run, Source, Output, Report.
   Motion rules: a finger is followed exactly; letting go hands its speed to a spring; any spring can be caught. */
(function () {
  'use strict';
  const P = window.Prism, S = window.Screens, F = window.Flows, { icon, iconBtn, btn, MODELS, ANSWERS, PRICE, COMPANIES, esc } = P;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const root = $('#screen'), device = $('#device');
  const { SAMPLE, LETTER, WORDS, blocksFor, makeAns, agreedOn } = window.Samples;

  const st = {
    theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', text: 1, size: /Android/.test(navigator.userAgent) ? 412 : 393, slow: 1, offline: false, fail: false, buttons: false,
    stack: ['home'], temp: false, kbOpen: false, sheet: null, menu: null,
    allowance: 4.7, credit: 1.5, starter: false, allowed: ['anthropic', 'openai', 'google'], notify: true, fav: ['sonnet', 'sol'],
  };
  /* One wallet. Every price on every screen comes from P.plan, and every charge goes through pay(). */
  const left = () => st.allowance + st.credit;
  const dollars = (x) => '$' + Math.max(0, x).toFixed(2);
  const paidFrom = () => (st.starter ? 'Your starter credit' : st.allowance > 0.0049 ? 'This month’s allowance' : 'Credit you added');
  function pay(x) { const a = Math.min(st.allowance, x); st.allowance -= a; st.credit = Math.max(0, st.credit - (x - a)); const b = $('.balance', V.home); if (b) b.firstChild.nodeValue = dollars(left()) + ' left'; paintControls(); }
  const reduce = () => st.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const framed = () => innerWidth > 520;
  const os = () => (st.size === 393 ? 'ios' : 'android');
  const say = (t) => { $('#live').textContent = t; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms * st.slow));

  /* ---------- Spring. response in seconds, damping 1 = no overshoot. Reads and keeps velocity. ---------- */
  function spring(o) {
    const c = Object.assign({ from: 0, to: 1, velocity: 0, response: 0.3, damping: 1 }, o);
    let x = c.from, v = c.velocity, last = performance.now(), raf, done = false;
    const api = { get value() { return x; }, get velocity() { return v; }, to: c.to, stop() { done = true; cancelAnimationFrame(raf); return { value: x, velocity: v }; } };
    if (reduce() && !c.finger) { x = c.to; v = 0; done = true; c.update(x); c.done && c.done(); return api; }
    const w = (2 * Math.PI) / (c.response * st.slow);
    const tick = (now) => {
      if (done) return;
      /* Fixed 2 ms steps, so a late frame catches up instead of slowing the motion down. */
      const dt = Math.min(0.6, Math.max(0, (now - last) / 1000)), n = Math.max(1, Math.ceil(dt / 0.002)), h = dt / n; last = now;
      for (let i = 0; i < n; i++) { const a = -w * w * (x - c.to) - 2 * c.damping * w * v; v += a * h; x += v * h; }
      if (Math.abs(x - c.to) < (c.eps || 0.3) && Math.abs(v) < (c.eps || 0.3) * 40) { x = c.to; v = 0; done = true; c.update(x); c.done && c.done(); return; }
      c.update(x); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return api;
  }
  const project = (v, rate = 0.99) => (v / 1000) * rate / (1 - rate);
  const rubber = (d, size) => (d * size * 0.55) / (size + 0.55 * Math.abs(d));
  function tracker() {
    const p = [];
    return { add(x, y) { p.push([performance.now(), x, y]); if (p.length > 6) p.shift(); }, v(axis) { const a = p[0], b = p[p.length - 1]; if (!a || b[0] - a[0] < 1 || performance.now() - b[0] > 80) return 0; return ((b[axis] - a[axis]) / (b[0] - a[0])) * 1000; } };
  }
  const scale = () => { const z = root.getBoundingClientRect().width / root.offsetWidth; return z > 0.2 ? z : 1; };

  function haptic(kind, why) {
    const ms = { tap: 10, tick: 5, success: [10, 60, 14], error: [18, 40, 18] }[kind];
    if (navigator.vibrate && !framed()) navigator.vibrate(ms);
    const el = $('#haptic'); if (el) el.innerHTML = `<b>${{ tap: 'Light tap', tick: 'Selection tick', success: 'Success', error: 'Error' }[kind]}</b>${why}`;
  }

  /* ---------- Shell ---------- */
  const NAMES = ['home', 'thread', 'compare', 'search', 'source', 'output', 'first'];
  root.innerHTML = `${P.statusbar('ios')}
    ${NAMES.map((n) => `<div class="view" id="${n}" ${n === 'home' ? '' : 'hidden'}></div>`).join('')}
    <div id="keys">${P.keyboard('ios')}</div><div class="homebar"></div><div class="outside" id="outside" hidden></div>`;
  const V = Object.fromEntries(NAMES.map((n) => [n, $('#' + n)]));
  const view = () => V[st.stack[st.stack.length - 1]];
  const kb = () => $('#keys .keyboard');

  function applySettings() {
    root.dataset.theme = st.theme; root.dataset.os = os(); device.dataset.size = st.size;
    if (st.buttons && os() === 'android') root.dataset.nav = 'buttons'; else delete root.dataset.nav;
    $(':scope > .homebar', root).innerHTML = root.dataset.nav ? `${S.NAVBAR}<button data-act="back" aria-label="System back"></button><button data-act="go-home" aria-label="System home"></button>` : '';
    document.documentElement.style.colorScheme = '';
    root.style.setProperty('--text-scale', st.text); root.classList.toggle('is-large', st.text >= 1.5); root.classList.toggle('is-mid', st.text >= 1.15 && st.text < 1.5);
    $('.statusbar', root).outerHTML = P.statusbar(os()); $('#keys').innerHTML = P.keyboard(os());
    paintControls();
    requestAnimationFrame(() => { for (const k of ['home', 'thread']) if (!V[k].hidden) syncComposer(V[k]); fitDevice(); P.drawStrands(root); setKb(kbY.value || 0); });
  }
  /* Real size when there is room; otherwise the whole phone shrinks so nothing is cut off. */
  function fitDevice() {
    device.style.zoom = ''; if (!framed()) return;
    const room = innerHeight - 24 - (innerWidth <= 760 && !bar.hidden ? bar.offsetHeight : 0), need = device.offsetHeight; if (need > room) device.style.zoom = Math.max(0.6, room / need);
  }
  addEventListener('resize', () => { fitDevice(); setKb(kbY.value || 0); });

  /* ---------- The bench. Everything here belongs to the prototype, never to Prism, and sits outside the phone. ---------- */
  const CONTROLS = () => [
    ['Start from', [['sample', 'Sample question and PDF', 'Fill in'], ['first', 'First run', 'Open'], ['share', 'Sharing from another app', 'Open'], ['lock', 'The lock screen', 'Open']]],
    ['Conditions', [
      ['theme', 'Theme', st.theme === 'light' ? 'Light' : 'Dark'],
      ['text', 'Text size', st.text * 100 + '%'],
      ['size', 'Phone', { 393: 'iPhone, 393', 412: 'Android, 412', 360: 'Android, 360' }[st.size]],
      os() === 'android' && ['buttons', 'Android navigation', st.buttons ? 'Three buttons' : 'Gestures'],
      ['offline', 'Connection', st.offline ? 'Offline' : 'Online'],
      ['balance', 'Balance', dollars(left())],
      ['fail', 'Gemini 4 Carbon', st.fail ? 'Will fail' : 'Works'],
      ['slow', 'Speed', st.slow === 1 ? 'Normal' : 'Four times slower'],
      ['reduce', 'Reduced motion', st.reduce ? 'On' : 'Off'],
      ['restart', 'Start over', '']].filter(Boolean)],
  ];
  const controlsHTML = () => CONTROLS().map(([t, list]) => `<h2>${t}</h2>${list.map(([k, w, v]) => `<button data-ctl="${k}">${w}<span>${v}</span></button>`).join('')}`).join('');
  $('#panel').innerHTML = '<h1>Prism prototype</h1><p>Drag sheets, swipe back, pull the keyboard down, and catch things while they move. Answers to the pricing question are samples. Anything else gets a stand-in.</p><p class="bench-say" role="status"></p><div class="controls"></div><div class="haptics" id="haptic"></div><p><a href="index.html">All screens</a></p>';
  const bar = document.createElement('div'); bar.className = 'bench-bar'; bar.innerHTML = '<span class="bench-say" role="status">Prototype controls</span><button data-bench="open" aria-expanded="false">Controls</button><button data-bench="hide">Hide</button>';
  const tray = document.createElement('div'); tray.className = 'bench-tray'; tray.hidden = true; tray.innerHTML = '<div class="controls"></div><p>Hide removes this bar until you reload. <a href="index.html">All screens</a></p>';
  document.body.prepend(bar, tray); document.body.classList.add('has-bench');
  function paintControls() { $$('.controls').forEach((c) => { c.innerHTML = controlsHTML(); }); }
  let benchT;
  /* What a tap would lead to in the real app. Said on the bench, so nothing unfinished speaks with Prism's voice. */
  function bench(text) {
    clearTimeout(benchT); $$('.bench-say').forEach((b) => { b.textContent = text; b.classList.add('is-new'); });
    const was = bar.hidden; bar.hidden = false; document.body.classList.add('has-bench');
    benchT = setTimeout(() => { $$('.bench-say').forEach((b) => b.classList.remove('is-new')); $('.bench-say', bar).textContent = 'Prototype controls'; $('.bench-say', $('#panel')).textContent = ''; if (was) { bar.hidden = true; document.body.classList.remove('has-bench'); } }, 5000);
  }
  const notYet = (what) => bench(`${what || 'That'} comes in a later pass.`);
  function setTray(on) { tray.hidden = !on; $('[data-bench="open"]', bar).setAttribute('aria-expanded', on); $('[data-bench="open"]', bar).textContent = on ? 'Close' : 'Controls'; }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bench]'); if (b) { if (b.dataset.bench === 'open') setTray(tray.hidden); else { setTray(false); bar.hidden = true; document.body.classList.remove('has-bench'); fitDevice(); } return; }
    const c = e.target.closest('[data-ctl]'); if (c) control(c.dataset.ctl);
  });

  function control(k) {
    if (['sample', 'first', 'share', 'lock'].includes(k)) setTray(false);
    if (k === 'theme') st.theme = st.theme === 'light' ? 'dark' : 'light';
    if (k === 'text') st.text = { 1: 1.3, 1.3: 2, 2: 1 }[st.text];
    if (k === 'size') st.size = { 393: 412, 412: 360, 360: 393 }[st.size];
    if (k === 'buttons') st.buttons = !st.buttons;
    if (k === 'slow') st.slow = st.slow === 1 ? 4 : 1;
    if (k === 'fail') st.fail = !st.fail;
    if (k === 'reduce') st.reduce = !st.reduce;
    if (k === 'balance') { const low = left() > 0.2; if (st.starter) st.credit = low ? 0.1 : 1; else { st.allowance = low ? 0.1 : 4.7; st.credit = low ? 0 : 1.5; } if (view() === V.home) renderHome(); }
    if (k === 'offline') { st.offline = !st.offline; onConnection(); }
    if (k === 'restart') { try { sessionStorage.clear(); } catch (_) {} location.href = location.pathname; return; }
    if (k === 'first') return startFirst();
    if (k === 'share') return outside('share');
    if (k === 'lock') return outside('lock');
    if (k === 'sample') return fillSample();
    applySettings();
    if (k === 'size') { closeSheet(true); closeMenu(); if (!T.live && T.turns.length) renderThread(); renderHome(); if (view() === V.search) renderSearch(); if (view() === V.output) renderOutput(); if (view() === V.source) renderSource(); if (view() === V.first) renderFirst(); }
  }
  function fillSample(mode) {
    closeSheet(); closeOutside();
    if (!field()) goHome();
    const f = field(); f.value = SAMPLE; view()._file = { name: 'interviews.pdf', sub: '22 pages', done: true }; if (mode) setMode(mode); syncComposer(view()); f.focus();
  }

  /* ---------- Keyboard. On a real phone the system moves it; in the frame we draw one. ---------- */
  let kbY = { value: 0, velocity: 0, stop() { return { value: 0, velocity: 0 }; } };
  const kbH = () => (framed() ? kb().offsetHeight : 0);
  const typing = (el) => !!(el && el.matches && el.matches('textarea, input, [contenteditable="true"]'));
  function setKb(h) {
    const inset = parseFloat(getComputedStyle(root).getPropertyValue('--inset-bottom')) || 0;
    kb().style.transform = `translateY(${kbH() - h}px)`;
    $$('.foot-space', root).forEach((s) => { s.style.height = (framed() ? Math.max(inset, h) : 0) + 'px'; });
    const s = st.sheet; if (s && framed()) s.lift(Math.max(0, h - inset));
  }
  function moveKb(open, velocity) {
    st.kbOpen = open;
    const cur = kbY.stop(), sc = !st.sheet && view() === V.thread && $('.scroll', V.thread);
    let prev = cur.value;
    view().classList.toggle('has-keyboard', open);
    const reach = $('.reach', view()); if (reach) reach.hidden = open && !st.sheet;
    kbY = spring({ from: cur.value, to: open ? kbH() : 0, velocity: velocity || cur.velocity, response: 0.28, update(h) {
      setKb(h); if (sc) sc.scrollTop += h - prev; prev = h;
    } });
  }
  root.addEventListener('focusin', (e) => { if (typing(e.target) && !st.kbOpen) moveKb(true); });
  root.addEventListener('focusout', (e) => { if (typing(e.target)) setTimeout(() => { if (!(root.contains(document.activeElement) && typing(document.activeElement)) && st.kbOpen && !drag.kb) moveKb(false); }, 60); });
  if (window.visualViewport) visualViewport.addEventListener('resize', () => { if (!framed()) root.style.setProperty('--vv', visualViewport.height + 'px'); });
  $('#keys').addEventListener('pointerdown', (e) => e.preventDefault());
  /* Buttons beside a box never take the cursor out of it, so the keyboard stays until you send. */
  root.addEventListener('mousedown', (e) => { if (e.target.closest('.dock button, .picker-foot button, .searchbox button') && typing(document.activeElement)) e.preventDefault(); });

  /* ---------- Threads ---------- */
  const newThread = (o) => Object.assign({ title: '', sub: '', file: false, turns: [], before: '', live: null, pending: null, streaming: null, token: null, replying: null, editing: null, branching: null, find: null, saved: null, draft: '' }, o);
  let T = newThread();
  const mainThread = () => newThread({ title: S.TITLE, sub: 'Pricing research', file: true, turns: [{ text: SAMPLE, file: true, kind: 'file', ans: makeAns('sonnet', 'file', S.WHY, { at: '09:37' }) }] });
  /* Ready-made threads that Home and Search can open. */
  function canned(id) {
    const x = F.THREADS[id];
    if (x && x.waiting) return newThread({ title: x.title, sub: x.sub, turns: [{ text: x.you, kind: 'short', waiting: true }] });
    if (x) return newThread({ title: x.title, sub: x.sub, draft: x.draft || '', before: `<div class="turn">${P.message(x.you, { file: x.file })}<article class="answer">${P.prose(x.a)}<div class="answer-foot">${P.receipt(...x.r)}${P.actions(os())}</div></article></div>` });
    const tmp = document.createElement('div'); tmp.innerHTML = S.groups.flatMap((g) => g.items).find((s) => s.id === id).r({ os: os() });
    return newThread({ title: $('.bar-title strong', tmp).textContent, sub: $('.bar-title span', tmp)?.textContent || '', file: id === 'thread-summary', before: `<div class="turn">${$('.thread', tmp).innerHTML}</div>` });
  }

  /* ---------- Composer ---------- */
  const draft = { mode: 'Auto', max: false };
  const field = (v) => $('textarea.field', v || view());
  const kindNow = (v) => (v._file ? 'file' : v === V.thread && (T.file || T.turns.slice(0, T.editing == null ? undefined : T.editing).some((t) => t.file)) ? 'follow' : 'short');
  const planNow = (v) => P.plan(draft.mode, kindNow(v), st.allowed);
  const modeName = () => (Array.isArray(draft.mode) ? `${draft.mode.length} models` : MODELS[draft.mode] ? MODELS[draft.mode].nick : draft.mode);
  function setMode(m) { draft.mode = m; $$('.mode > span', root).forEach((s) => { s.textContent = modeName(); }); }
  function dockHTML(kind) {
    const c = P.composer({ live: 1, placeholder: kind === 'home' ? (st.temp ? 'Ask without saving' : 'Ask anything') : 'Reply', mode: modeName(), send: 'off', estimate: ' ', cls: st.temp ? 'temp' : '' });
    return `<div class="dock"><div class="toast-slot"></div>${kind === 'thread' && T.find ? F.findBar(T.find) : ''}${c}${kind === 'home' ? S.home.reach(st.temp) : ''}</div><div class="foot-space"></div>`;
  }
  function noteFor(v, has) {
    const n = P.note;
    if (!st.allowed.length) return F.first.noNote();
    if (v === V.thread && T.editing != null) return n('inline', 'draft', '<strong>Editing your message.</strong> The old version stays as a branch.', btn('Cancel', 'btn-quiet', 'data-act="edit-cancel"'));
    if (v === V.thread && T.branching != null) return n('inline', 'branch', 'Branching from an earlier answer. What came after it stays.', btn('Cancel', 'btn-quiet', 'data-act="branch-cancel"'));
    const p = has && planNow(v);
    if (st.starter && left() < 0.0005) return F.first.spent();
    if (p && p.cost > left() + 1e-9) {
      const fast = P.plan('Fast', kindNow(v), st.allowed), can = fast.cost <= left();
      return n('stop', 'alert', `This would cost ${p.estimate} and you have ${dollars(left())} left.${can ? ` Fast would cost ${fast.estimate}.` : ''}`, (can ? btn('Use Fast', '', 'data-act="use-fast"') : '') + btn('Add credit', can ? 'btn-quiet' : '', 'data-act="none" data-what="Plans and credit"'));
    }
    if (v === V.thread && T.replying) return n('', 'branch', `Replying to <strong>${MODELS[T.replying].name}</strong>. Sending keeps this answer.`);
    if (st.offline) return n('', 'offline', 'You’re offline. This will send when you reconnect.');
    if (st.temp && v === V.home) return n('', 'temp', '<strong>Not saved to your account,</strong> not searchable and not added to memory. Leaving deletes it. So does an hour without use.');
    return '';
  }
  function syncComposer(v) {
    const f = field(v); if (!f) return;
    const box = f.closest('.composer-box'), c = f.closest('.composer'), dock = f.closest('.dock'), has = f.value.trim().length > 0, doc = v === V.output;
    f.style.height = 'auto';
    const cap = Math.round((root.clientHeight - (st.kbOpen ? kbH() : 0)) * 0.4);
    f.style.maxHeight = cap + 'px'; f.style.height = Math.min(f.scrollHeight, cap) + 'px';
    const send = $('.send', box);
    if (doc) { send.disabled = !has; return; }
    const lines = f.scrollHeight / parseFloat(getComputedStyle(f).lineHeight);
    let x = $('.expand-btn', box);
    if (lines > 4.2 || dock.classList.contains('is-full')) { if (!x) { box.insertAdjacentHTML('afterbegin', iconBtn('expand', 'Write full screen', 'expand-btn', 'data-act="expand"')); } } else if (x) x.remove();
    const note = noteFor(v, has);
    if (c._note !== note) { c._note = note; $('.note', c)?.remove(); c.insertAdjacentHTML('afterbegin', note); }
    c.classList.toggle('temp', st.temp);
    const p = planNow(v), ready = !v._file || v._file.done;
    if (!send.classList.contains('is-stop')) send.disabled = !has || !ready || !st.allowed.length || p.cost > left() + 1e-9;
    const est = $('.estimate', box); if (est) { est.textContent = has ? (draft.max ? p.upTo : p.estimate) : ''; est.hidden = !has || T.live && v === V.thread; est.setAttribute('aria-label', `${draft.max ? p.upTo : p.estimate}. Tap to show ${draft.max ? 'the usual price' : 'the most it could cost'}`); }
    let chips = $('.chips', box);
    if (v._file) {
      const fl = v._file, html = `<span class="chip">${icon('file', 'small')}<span><strong>${fl.name}</strong><small>${fl.sub}</small></span>${iconBtn('close', 'Remove ' + fl.name, '', 'data-act="unfile"')}${fl.done ? '' : `<progress max="100" value="${fl.p}"></progress>`}</span>`;
      if (!chips) { box.insertAdjacentHTML('afterbegin', '<div class="chips"></div>'); chips = $('.chips', box); } chips.innerHTML = html;
    } else if (chips) chips.remove();
    if (v === V.home) try { sessionStorage.setItem('prism-draft-home', f.value); } catch (_) {}
    if (v === V.thread && T.editing == null) T.draft = f.value;
  }
  const syncNotes = () => ['home', 'thread'].forEach((k) => syncComposer(V[k]));
  root.addEventListener('input', (e) => { if (e.target.matches('textarea.field')) syncComposer(e.target.closest('.view')); });

  /* ---------- Home ---------- */
  const OPENS = ['thread-code', 'thread-enterprise', 'thread-summary', 'thread-long'], AREA = ['Mobile app rewrite', 'Pricing research', 'Pricing research', 'Mobile app rewrite'];
  const home = {
    cont: { id: 'main', open: 'main' }, edit: null,
    pinned: S.home.PINNED.map((r, i) => Object.assign({}, r, { id: 'p' + i, open: 'thread-offer', area: 'Hiring' })),
    rows: S.home.RECENT.map((r, i) => Object.assign({}, r, { id: 'r' + i, open: OPENS[i], area: AREA[i] })),
  };
  const allRows = () => [...home.pinned, ...home.rows];
  /* What a row says comes from the state of its thread, so the two can't disagree. */
  function rowLook(r) {
    const t = r.T, o = { id: r.id, title: esc(t ? t.title : r.title), time: r.time };
    if (!t) return Object.assign(o, { sub: r.sub, icon: r.icon, cls: r.cls });
    const last = t.turns[t.turns.length - 1], area = r.area || t.sub || 'No project';
    if (t.live) return Object.assign(o, { icon: 'writing', sub: 'Answering' });
    if (last && last.waiting) return Object.assign(o, { icon: 'clock', sub: 'Waiting to send' });
    if (last && last.ans && last.ans.stopped) return Object.assign(o, { icon: 'alert', sub: 'You stopped this. Open to continue' });
    if (r.unread) return Object.assign(o, { cls: 'is-unread', sub: 'New answer' });
    if (t.draft) return Object.assign(o, { icon: 'draft', sub: 'Draft: ' + esc(t.draft) });
    return Object.assign(o, { sub: area });
  }
  function renderHome() {
    const H = S.home, ed = home.edit, row = (r) => S.row(Object.assign(rowLook(r), ed ? { pick: ed.has(r.id) } : {})), sc0 = $('.scroll', V.home)?.scrollTop || 0;
    const part = (title, list) => (list.length ? `<h2>${title}</h2>${list.map(row).join('')}` : '');
    const recent = home.rows.length ? `<div class="rows">${ed ? part('Recent', home.rows) : `<div class="home-head"><h2>Recent</h2><button class="text-btn" data-act="edit-list" aria-label="Edit recent threads">Edit</button></div>${home.rows.map(row).join('')}`}</div>` : '';
    const body = ed ? part('Pinned', home.pinned) + recent : !st.allowed.length ? '' : `${home.cont ? H.cont : ''}${part('Pinned', home.pinned)}${st.starter ? '' : H.projects}${recent}`;
    const inner = !ed && !st.allowed.length ? F.first.noHome() : !ed && st.starter && !allRows().length ? H.empty : `<div class="home">${body}</div>`;
    const all = ed && ed.size && [...ed].every((id) => home.pinned.some((r) => r.id === id));
    V.home.innerHTML = `${ed ? H.editBar(ed.size, { os: os() }) : H.bar(dollars(left()))}<div class="scroll">${inner}</div>${ed ? `<div class="dock"><div class="toast-slot"></div>${H.editActions(ed.size).replace('<span>Pin</span>', `<span>${all ? 'Unpin' : 'Pin'}</span>`)}</div><div class="foot-space"></div>` : dockHTML('home')}<div class="view-shade"></div>`;
    $('.scroll', V.home).scrollTop = sc0;
    try { const d = sessionStorage.getItem('prism-draft-home'); if (d && field(V.home)) field(V.home).value = d; } catch (_) {}
    syncComposer(V.home); setKb(kbY.value || 0);
  }
  /* Rows slide from where they were to where they are now, whatever changed. */
  function homeChange(fn) {
    const tops = () => new Map($$('.row[data-open]', V.home).map((r) => [r.dataset.open, r.getBoundingClientRect().top / scale()])), was = tops();
    fn(); renderHome(); if (reduce()) return;
    const now = tops(), moved = $$('.row[data-open]', V.home).filter((r) => was.has(r.dataset.open) && Math.abs(was.get(r.dataset.open) - now.get(r.dataset.open)) > 1).map((r) => [r, was.get(r.dataset.open) - now.get(r.dataset.open)]);
    if (moved.length) spring({ from: 1, to: 0, response: 0.3, eps: 0.002, update: (k) => moved.forEach(([r, d]) => { r.style.transform = k ? `translateY(${d * k}px)` : ''; }) });
  }
  const DONE = { Pin: 'Pinned', Unpin: 'Unpinned', Archive: 'Archived', Delete: 'Deleted', Move: 'Moved' };
  function homeDo(ids, what, to) {
    const before = { pinned: [...home.pinned], rows: [...home.rows] }, has = (r) => ids.includes(r.id), chosen = allRows().filter(has), areas = chosen.map((r) => r.area);
    if (!chosen.length) return;
    homeChange(() => {
      home.edit = null;
      if (what === 'Move') chosen.forEach((r) => { r.area = to; if (!r.T) { r.sub = to; r.icon = ''; } });
      else { home.pinned = home.pinned.filter((r) => !has(r)); home.rows = home.rows.filter((r) => !has(r)); }
      if (what === 'Pin') home.pinned = chosen.concat(home.pinned);
      if (what === 'Unpin') home.rows = chosen.concat(home.rows);
    });
    const one = chosen.length === 1 && esc(chosen[0].T ? chosen[0].T.title : chosen[0].title), name = one ? `“${one.length > 26 ? one.slice(0, 24).trim() + '…' : one}”` : `${chosen.length} threads`;
    toast(`${DONE[what]} ${name}${to ? ' to ' + to : ''}`, () => homeChange(() => { Object.assign(home, before); chosen.forEach((r, i) => { r.area = areas[i]; }); }));
    haptic('tap', 'The rows change as your finger lifts.'); say(`${DONE[what]} ${chosen.length}`);
  }
  function startEdit(id) { home.edit = new Set(id ? [id] : []); renderHome(); say(id ? '1 selected' : 'Choose threads'); }

  const streamInto = (el, rate, done, from) => P.stream(el, rate / st.slow, done, from);

  /* ---------- Thread ---------- */
  const proseOf = (a) => P.prose(a.blocks, a.ids ? { n: a.ids.length, models: a.ids } : {});
  function turnHTML(t, i) {
    const b = t.branch, n = b ? b.list.length : 0;
    const point = n > 1 ? P.branchPoint(Math.min(b.at, 3), Math.min(n, 4), `${b.word} ${b.at + 1} of ${n}`, { act: 'branch-switch', sub: n === 2 ? 'See the other' : 'See the next' }) : '';
    return `<div class="turn ${i === T.turns.length - 1 ? 'turn-last' : ''}" data-turn="${i}">${point}${P.message(t.text, { file: t.file && S.FILE, cls: `${t.waiting ? 'is-waiting' : ''} ${T.editing === i ? 'is-editing' : ''}`, state: t.waiting ? icon('clock', 'small') + 'Waiting to send' : '' })}${t.ans || t.live || t.empty ? `<article class="answer">${answerHTML(t)}</article>` : ''}</div>`;
  }
  const groupPoint = (t) => (t.group && t.group.ids.length > 1 && t.ans ? P.branchPoint(Math.max(0, t.group.ids.indexOf(t.ans.kind === 'combined' ? t.group.ids[0] : t.ans.id)), t.group.ids.length, t.ans.kind === 'combined' ? `Combined from ${t.ans.ids.length} answers` : `${t.group.ids.indexOf(t.ans.id) + 1} of ${t.group.ids.length}`) : '');
  const footInner = (a) => P.receipt(a.id, a.why, P.money(a.cost)) + P.actions(os());
  const footHTML = (a) => `<div class="answer-foot">${footInner(a)}</div>`;
  const stoppedHTML = () => `<div class="inline-error is-calm">${icon('alert', 'small')}<p>You stopped this answer. What arrived is kept.</p>${btn('Continue, under $0.01', '', 'data-act="continue"')}</div>`;
  function answerHTML(t) {
    const a = t.ans;
    if (t.empty) return `<div class="inline-error is-calm">${icon('alert', 'small')}<p>You stopped before the answer started. You weren’t charged.</p>${btn('Ask again', '', 'data-act="ask-again"')}</div>`;
    if (!a) return '';
    if (t.hidden) return '<p class="quiet-line">You hid this answer. <button class="link" data-act="unhide">Show it</button></p>';
    return `${groupPoint(t)}<div class="body" ${a.stopped ? `data-part="${a.part}"` : ''}>${proseOf(a)}</div>${a.stopped ? stoppedHTML() : ''}${footHTML(a)}`;
  }
  function renderThread() {
    const v = V.thread, keep = $('.scroll', v)?.scrollTop;
    v.innerHTML = `${P.header({ title: st.temp ? 'Temporary thread' : T.title, sub: st.temp ? 'Deleted when you leave' : T.sub, subIcon: st.temp ? 'temp' : '' }, os())}<div class="scroll"><div class="thread">${T.before}${T.turns.map(turnHTML).join('')}</div></div>${dockHTML('thread')}<div class="view-shade"></div>`;
    $$('.body[data-part]', v).forEach((b) => P.stream(b, 1, null, +b.dataset.part).stop());
    if (T.draft) field(v).value = T.draft;
    setKb(kbY.value || 0); syncComposer(v); fitTurn();
    if (keep) $('.scroll', v).scrollTop = keep;
    P.drawStrands(v); watchScroll(); if (T.find) markFind(true);
  }
  function fitTurn() {
    const sc = $('.scroll', V.thread); if (!sc) return;
    sc.style.setProperty('--turn-min', sc.clientHeight + (kbY.to ? 0 : kbY.value || 0) - 8 + 'px');
  }
  function watchScroll() {
    const sc = $('.scroll', V.thread), bar_ = $('.bar', V.thread);
    const on = () => {
      bar_.classList.toggle('is-scrolled', sc.scrollTop > 4);
      const last = $('.turn-last .answer', sc), slot = $('.toast-slot', V.thread); if (!last || !slot) return;
      const below = last.getBoundingClientRect().bottom / scale() - sc.getBoundingClientRect().bottom / scale() > 60;
      const b = $('.latest', slot);
      if (below && !b && !T.find) slot.insertAdjacentHTML('beforeend', `<button class="latest fade-in" data-act="latest">${icon('latest', 'small')}Latest</button>`);
      if (!below && b) b.remove();
    };
    sc.addEventListener('scroll', on, { passive: true }); T.checkLatest = on;
  }
  const toTurn = (i) => { const sc = $('.scroll', V.thread), t = $(`[data-turn="${i}"]`, sc); if (t) sc.scrollTop = t.offsetTop - 4; };

  /* ---------- Versions. Editing, asking again and branching all leave the old words where they were. ---------- */
  function splitAt(i, turn, word) {
    const tail = T.turns.slice(i), b = (tail[0] && tail[0].branch) || { list: [tail], at: 0 };
    b.list[b.at] = tail; if (tail[0]) tail[0].branch = b;
    b.list.push([turn]); b.at = b.list.length - 1; b.word = b.word && b.word !== word ? 'Version' : word; turn.branch = b;
    T.turns = T.turns.slice(0, i).concat(turn);
  }
  function switchBranch(i) {
    if (T.live) return; const b = T.turns[i].branch; b.list[b.at] = T.turns.slice(i); b.at = (b.at + 1) % b.list.length;
    T.turns = T.turns.slice(0, i).concat(b.list[b.at]); renderThread(); toTurn(i);
    drawIn($$(`[data-turn="${i}"] > .branchpoint path`, V.thread), 320); haptic('tick', 'Moving between versions.'); say(`${b.word} ${b.at + 1} of ${b.list.length}`);
    $(`[data-turn="${i}"] > .branchpoint`, V.thread)?.focus({ preventScroll: true });
  }
  function startEditMessage(i) {
    if (T.live) return bench('Stop the answer first, then edit.');
    const t = T.turns[i]; if (!t) return bench('In this prototype you can edit messages you sent yourself.');
    T.saved = { text: field(V.thread).value, file: V.thread._file }; T.editing = i; T.branching = null; T.replying = null;
    V.thread._file = t.file ? { name: 'interviews.pdf', sub: '22 pages', done: true } : null;
    renderThread(); const f = field(V.thread); f.value = t.text; syncComposer(V.thread); f.focus(); f.setSelectionRange(f.value.length, f.value.length);
    requestAnimationFrame(() => toTurn(i)); say('Editing your message');
  }
  function stopEditMessage() {
    const s = T.saved || { text: '' }; T.editing = null; T.saved = null; V.thread._file = s.file || null; T.draft = s.text;
    renderThread(); field(V.thread).value = s.text; syncComposer(V.thread); document.activeElement.blur && document.activeElement.blur(); if (st.kbOpen) moveKb(false);
  }
  /* The same question again, with another model or without one of its sources. */
  function askAgain(i, a, o) {
    if (a.cost > left() + 1e-9) { closeSheet(); return toast(`That would cost ${P.about(a.cost)} and you have ${dollars(left())} left.`); }
    const t = T.turns[i], turn = Object.assign({ text: t.text, file: t.file, kind: t.kind }, o);
    closeSheet(); splitAt(i, turn, 'Answer'); renderThread(); toTurn(i); answer(turn, a);
  }

  async function send(v) {
    const f = field(v), text = f.value.trim(); if (!text || (T.live && v === V.thread)) return;
    const fromHome = v === V.home, p = planNow(v); if (!st.allowed.length || p.cost > left() + 1e-9) return;
    if (T.live) finishNow();
    settlePop();
    const keepReply = T.replying; T.replying = null;
    const turn = { text, file: !!v._file, kind: kindNow(v), waiting: st.offline, p };
    /* Named from your own words straight away. A short title replaces it once the answer is in. */
    if (fromHome) {
      T = newThread({ title: text === SAMPLE ? S.TITLE : text.replace(/\s+/g, ' ').slice(0, 60), sub: v._file ? 'Pricing research' : '' });
      if (!st.temp) { const row = { id: 't' + Date.now(), time: 'Now', T }; home.rows.forEach((r) => { if (r.time === 'Now') r.time = '09:41'; }); home.rows.unshift(row); T.row = row; if (text === SAMPLE) home.cont = null; }
    }
    /* A thread you write in is the newest one again. */
    else if (T.row && home.rows.includes(T.row) && T.row.time !== 'Now') { home.rows.forEach((r) => { if (r.time === 'Now') r.time = '09:41'; }); T.row.time = 'Now'; home.rows = [T.row, ...home.rows.filter((r) => r !== T.row)]; }
    if (keepReply) setKept(keepReply);
    if (T.editing != null) { const s = T.saved; splitAt(T.editing, turn, 'Version'); T.editing = null; T.draft = (s && s.text) || ''; v._file = null; }
    else if (T.branching != null) { splitAt(T.branching + 1, turn, 'Version'); T.branching = null; T.draft = ''; }
    else { T.turns.push(turn); T.draft = ''; }
    f.value = ''; v._file = null; draft.max = false;
    v.querySelector('.dock').classList.remove('is-full');
    if (fromHome) try { sessionStorage.removeItem('prism-draft-home'); } catch (_) {}
    const composerTop = f.getBoundingClientRect().top / scale();
    V.thread.hidden = false; renderThread();
    if (fromHome) { V.thread.style.transform = ''; st.stack = ['home', 'thread']; V.thread.classList.add('fade-in'); stackUp(); }
    if (st.stack.includes('compare')) { st.stack = st.stack.filter((x) => x !== 'compare'); V.compare.hidden = true; }
    f.blur(); document.activeElement.blur && document.activeElement.blur(); if (st.kbOpen) moveKb(false); else fitTurn();
    /* Your message leaves the box and settles near the top. Nothing scrolls after this. */
    const sc = $('.scroll', V.thread), you = $('.turn-last .you', sc);
    sc.scrollTop = 0; const top = you.parentElement.offsetTop - 4; sc.scrollTop = top;
    const from = Math.min(360, composerTop - you.getBoundingClientRect().top / scale());
    if (reduce()) you.classList.add('fade-in');
    else spring({ from, to: 0, response: 0.34, update: (y) => { you.style.transform = y ? `translateY(${y}px)` : ''; } });
    setTimeout(() => { fitTurn(); sc.scrollTop = you.parentElement.offsetTop - 4; }, 320 * st.slow);
    drawIn($$('.turn-last > .branchpoint path', V.thread), 320, 120);
    renderHomeLater();
    if (st.offline) return syncNotes();
    begin(turn);
  }
  let homeTimer; const renderHomeLater = () => { clearTimeout(homeTimer); homeTimer = setTimeout(renderHome, 420 * st.slow); };
  function begin(turn) {
    const p = turn.p || P.plan('Auto', turn.kind, st.allowed);
    if (p.ids.length > 1) { setTimeout(() => { if (view() === V.thread) startCompare(turn, p.ids, []); }, 520 * st.slow); return; }
    const down = st.fail && p.id === 'carbon';
    if (down) { const id = P.plan('Balanced', turn.kind, st.allowed).id; return answer(turn, makeAns(id, turn.kind, 'Carbon was unavailable', { text: turn.text, said: p.estimate, fallback: 'Gemini 4 Carbon' })); }
    answer(turn, makeAns(p.id, turn.kind, p.why, { text: turn.text }));
  }

  async function answer(turn, a, o) {
    o = o || {}; const me = T, token = (T.token = {}), gone = () => T !== me || me.token !== token;
    T.live = turn; T.pending = a; turn.empty = false; turn.live = true; stopButton(true); renderHome();
    if (!o.from && !o.now) { await wait(700); if (gone()) return; }
    const box = $('.turn-last', V.thread); if (!box) return;
    let art = $('.answer', box);
    if (!art) { art = document.createElement('article'); art.className = 'answer'; box.append(art); }
    turn.ans = a; const point = groupPoint(turn); turn.ans = null;
    const doing = a.kind === 'file' ? 'Reading 22 pages' : a.kind === 'combined' ? `Reading ${a.ids.length} answers` : '';
    art.innerHTML = `${point}${doing && !o.from ? `<p class="working fade-in">${icon('source', 'small')}<span>${doing}</span></p>` : ''}<div class="body"></div>`;
    P.drawStrands(art); if (a.kind === 'combined') drawIn($$('path', art), 320);
    if (!o.from) { await wait(doing ? 900 : 250); if (gone()) return; }
    const body = $('.body', art); body.innerHTML = proseOf(a);
    T.streaming = streamInto(body, 22, () => {
      settleAnswer(me, turn, a, o.from ? 0.002 : a.cost); stopButton(false); $('.working', art)?.remove();
      body.insertAdjacentHTML('afterend', `<div class="answer-foot fade-in">${footInner(a)}</div>`);
      T.checkLatest && T.checkLatest(); say(a.kind === 'combined' ? 'Combined answer ready' : 'Answer ready');
      if (a.kind === 'combined') haptic('success', 'The combined answer is ready while you watch.');
      if (st.notify === null && a.secs >= 8) art.insertAdjacentHTML('afterend', F.first.notifyAsk(Math.round(a.secs)));
      arrived('Your answer is ready');
    }, o.from);
  }
  /* Charged once, when the answer is in. A stopped answer is charged when it stops. */
  function settleAnswer(t, turn, a, cost) {
    t.streaming = null; t.live = null; t.pending = null; t.token = null; turn.live = false; turn.ans = a; a.stopped = false; pay(cost);
    if (t.row && view() !== V.thread) t.row.unread = true;
    renderHome();
  }
  function finishNow() { if (!T.live) return; const t = T, turn = T.live, a = T.pending; if (T.streaming) T.streaming.stop(); if (a) { settleAnswer(t, turn, a, a.cost); renderThread(); } }
  function stopButton(on) {
    const b = $('.send', V.thread); if (!b) return;
    b.outerHTML = on ? `<button class="send is-stop" data-act="stop" aria-label="Stop answering">${icon('stop')}</button>` : `<button class="send" data-act="send" aria-label="Send">${icon('send')}</button>`;
    const mic = $('[data-act="dictate"]', V.thread); if (mic) mic.hidden = on;
    syncComposer(V.thread);
  }
  function stop() {
    const turn = T.live, a = T.pending, s = T.streaming; if (!turn) return; const part = s ? s.part : 0; if (s) s.stop();
    if (!s || part < 0.02) { T.live = T.pending = T.streaming = T.token = null; turn.live = false; turn.ans = null; turn.empty = true; }
    else { settleAnswer(T, turn, a, a.cost); a.stopped = true; a.part = part; }
    const i = T.turns.indexOf(turn), keep = $('.scroll', V.thread).scrollTop, art = $(`[data-turn="${i}"] .answer`, V.thread);
    if (art) { art.innerHTML = answerHTML(turn); $$('.body[data-part]', art).forEach((b) => P.stream(b, 1, null, +b.dataset.part).stop()); P.drawStrands(art); } else { renderThread(); }
    $('.scroll', V.thread).scrollTop = keep; stopButton(false); renderHome(); say('Stopped');
  }
  function onConnection() {
    const t = T.turns[T.turns.length - 1];
    if (!st.offline && t && t.waiting) { t.waiting = false; renderThread(); toTurn(T.turns.length - 1); begin(t); }
    syncNotes();
  }
  function goThread(r, find) {
    if (T.live && r.T !== T) finishNow();
    const same = r.T === T;
    if (!r.T) { r.T = r.open === 'main' ? mainThread() : canned(r.open); r.T.row = r; if (r.id === 'main') { home.cont = null; Object.assign(r, { time: '09:37' }); const at = home.rows.findIndex((x) => x.time !== 'Now' && !(/:/.test(x.time) && x.time > r.time)); home.rows.splice(at < 0 ? home.rows.length : at, 0, r); } }
    T = r.T; r.unread = false; T.find = find ? { q: find.q, at: find.at, i: 1, n: 0 } : null; V.thread._file = null;
    if (!(same && T.live)) { renderThread(); if (!find) $('.scroll', V.thread).scrollTop = T.turns.length > 1 ? 1e6 : 0; }
    pushView('thread'); if (find) markFind(true); renderHomeLater();
    const last = T.turns[T.turns.length - 1]; if (last && last.waiting && !st.offline) setTimeout(() => { if (view() === V.thread && last.waiting) onConnection(); }, 700 * st.slow);
  }
  const rowBy = (id) => allRows().find((r) => r.id === id) || (home.cont && home.cont.id === id ? home.cont : null);
  /* A thread search can reach even when Home doesn't list it. */
  const extra = {};
  const rowFor = (open) => allRows().find((r) => r.open === open) || (home.cont && home.cont.open === open ? home.cont : null) || (extra[open] = extra[open] || { id: open, open, time: '' });
  function goHome() { closeMenu(); closeSheet(true); settlePop(); NAMES.forEach((n) => { V[n].hidden = n !== 'home'; clean(V[n]); }); C.on = false; st.stack = ['home']; home.edit = null; if (document.activeElement) document.activeElement.blur(); renderHome(); }

  /* ---------- Finding words inside a thread you landed in ---------- */
  function markFind(jump) {
    const sc = $('.scroll', V.thread), q = T.find.q.trim(), box = $('.thread', sc);
    $$('mark.found', box).forEach((m) => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); });
    const low = box.textContent.toLowerCase(), words = low.includes(q.toLowerCase()) ? [q] : q.split(/\s+/).filter((w) => w && !/^(in|has):/.test(w));
    if (!words.length) return;
    const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi'), walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.visually-hidden, button:not(.passage), svg, math') ? 2 : 1) }), nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    nodes.forEach((n) => { let m, at = 0; const bits = []; re.lastIndex = 0; while ((m = re.exec(n.nodeValue))) { bits.push(n.nodeValue.slice(at, m.index)); const k = document.createElement('mark'); k.className = 'found'; k.textContent = m[0]; bits.push(k); at = m.index + m[0].length; } if (bits.length) { bits.push(n.nodeValue.slice(at)); n.replaceWith(...bits); } });
    const all = $$('mark.found', box); T.find.n = all.length; if (jump && T.find.at) { const i = all.findIndex((m) => m.closest('p, li')?.textContent.includes(T.find.at)); if (i >= 0) T.find.i = i + 1; T.find.at = null; }
    all.forEach((m, i) => m.classList.toggle('is-here', i === T.find.i - 1));
    const b = $('.findbar', V.thread); if (b) b.outerHTML = F.findBar(T.find);
    const here = all[T.find.i - 1]; if (here) sc.scrollTop += (here.getBoundingClientRect().top - sc.getBoundingClientRect().top) / scale() - sc.clientHeight * 0.35;
  }
  function stepFind(d) { const f = view() === V.source ? src : T.find; if (!f || !f.n) return; f.i = ((f.i - 1 + d + f.n) % f.n) + 1; if (f === src) paintSource(true); else markFind(); haptic('tick', 'Next match.'); say(`${f.i} of ${f.n}`); }

  /* ---------- Compare ---------- */
  const C = { on: false };
  let order = [];
  const compareShell = (hideDiff) => `${P.header({ title: `${order.length} answers`, sub: T.title, backLabel: 'Leave compare' }, os())}<div class="panes"><div class="pane" id="p-diff" ${hideDiff ? 'hidden' : ''}><div class="scroll"></div></div><div class="pane" id="p-ans" ${hideDiff ? '' : 'hidden'}><div class="scroll"></div></div></div><div class="dock-slot"><div class="dock"></div><div class="foot-space"></div></div><div class="view-shade"></div>`;
  const cell = (id, state) => ({ id, state, cost: P.money(PRICE[id][C.turn.kind]), blocks: blocksFor(id, C.turn.kind, C.turn.text) });
  const doneIds = () => order.filter((id) => C.set[id].state === 'done');
  function startCompare(turn, ids, have) {
    settlePop(); order = ids; const first = have[0] || ids[0];
    Object.assign(C, { on: true, turn, view: first, selected: first, topic: null, diffState: 'none', touched: false, seen: false, late: null, diff: null, scroll: {}, streams: {}, quote: null, set: {} });
    ids.forEach((id) => { C.set[id] = cell(id, have.includes(id) ? 'done' : 'waiting'); });
    closeSheet(); V.compare.innerHTML = compareShell(true);
    V.compare.hidden = false; V.compare.style.transform = ''; st.stack.push('compare'); stackUp(); V.compare.classList.add('fade-in');
    const sc = $('#p-ans .scroll'); sc.innerHTML = order.map((id) => `<div data-ans="${id}" hidden></div>`).join('');
    order.forEach(paintAnswer);
    sc.addEventListener('scroll', () => { C.scroll[C.view] = sc.scrollTop; }, { passive: true });
    ['pointerdown', 'wheel'].forEach((e) => sc.addEventListener(e, () => { C.touched = true; }, { passive: true }));
    showAnswer(first); setKb(kbY.value || 0);
    /* The row rises from where the composer was. */
    const ch = $('.dock-slot .dock', V.compare);
    spring({ from: ch.offsetHeight, to: 0, response: 0.32, update: (y) => { ch.style.transform = y ? `translateY(${y}px)` : ''; } });
    ids.filter((id) => !have.includes(id)).forEach((id, i) => run(id, 500 + i * 650, 17 - i, st.fail && id === 'carbon'));
  }
  const listed = () => order.map((id) => C.set[id]);
  function paintAnswer(id) {
    const box = $(`[data-ans="${id}"]`, V.compare); if (!box) return;
    box.innerHTML = P.comparedAnswer(id, { models: listed(), os: os() });
  }
  async function run(id, delay, rate, fails) {
    const me = C.set[id], here = C.set; await wait(delay); if (C.set !== here || !C.on || me.state !== 'waiting') return;
    me.state = 'writing'; paintAnswer(id); paintDock();
    const prose = $(`[data-ans="${id}"] .prose`, V.compare);
    C.streams[id] = streamInto(prose, rate, () => finish(id));
    if (fails) { await wait(2600); if (C.set !== here || me.state !== 'writing') return; C.streams[id].stop(); me.state = 'failed'; paintAnswer(id); haptic('error', 'One model failed. The others carry on.'); say(MODELS[id].name + ' failed'); settle(); }
  }
  function finish(id) {
    C.set[id].state = 'done'; pay(PRICE[id][C.turn.kind]); const keep = C.view === id ? C.scroll[id] : 0; paintAnswer(id); if (keep) $('#p-ans .scroll').scrollTop = keep;
    say(MODELS[id].name + ' finished'); settle(id);
  }
  function settle(id) {
    const left_ = listed().filter((m) => m.state === 'writing' || m.state === 'waiting').length;
    if (C.diffState === 'ready' && id && !C.diff.models.includes(id)) { C.late = id; paintDock(); paintDiff(); return; }
    if (left_) { paintDock(); if (C.view === 'diff' && C.diffState === 'waiting') paintDiff(); return; }
    if (C.diffState !== 'ready' && C.diffState !== 'working') makeDiff();
  }
  async function makeDiff() {
    const ids = doneIds(); C.late = null;
    if (ids.length < 2) { C.diffState = 'alone'; paintDock(); if (C.view === 'diff') paintDiff(); return; }
    C.diff = P.diffFor(ids); C.diffState = 'working'; paintDock();
    /* Differences becomes the first thing to read, unless you are already reading. Then it waits for you. */
    if (!C.touched || C.view === 'diff') showDiff();
    const here = C.set; await wait(1900); if (C.set !== here || !C.on) return;
    const old = C.view === 'diff' ? strandEnds() : null;
    C.diffState = C.turn.kind !== 'file' || !C.diff.topics.length ? 'agree' : 'ready'; pay(0.004); if (C.view === 'diff') C.seen = true; paintDock(); paintDiff();
    if (old && C.diffState === 'ready') resolve(old);
    say(C.diffState === 'agree' ? 'These answers agree' : 'Differences ready: ' + C.diff.topics.map((t) => t.q).join(', ')); arrived('Your comparison is ready');
  }
  const agreed = () => agreedOn(C.turn.kind, C.diff);
  const combineCost = () => PRICE[C.selected][C.turn.kind] + 0.01;
  function paintDock() {
    const d = $('.dock-slot .dock', V.compare), done = doneIds().length, more = listed().some((m) => ['waiting', 'writing'].includes(m.state));
    const el = document.createElement('div'), part = C.diff && C.diff.models.length < order.length;
    el.innerHTML = P.choose({ view: C.view, diff: C.diff || P.DIFF3, models: listed(), diffState: C.diffState === 'waiting' ? 'none' : C.diffState, selected: C.selected, topic: C.topic, combineCost: P.about(combineCost()), now: done >= 2 && more && C.diffState === 'none', diffSub: C.diffState === 'ready' && C.view !== 'diff' && !C.seen ? 'Ready to read' : part && C.diffState === 'ready' ? `${C.diff.models.length} of ${order.length}` : '' });
    d.replaceChildren(el.firstChild);
  }
  function paintDiff() {
    const sc = $('#p-diff .scroll'), keep = sc.scrollTop;
    if (C.diffState === 'none') C.diffState = 'waiting';
    sc.innerHTML = P.differences({ diff: C.diff || { models: order, topics: [], agree: [] }, models: listed(), diffState: C.diffState, agree: C.diffState === 'agree' ? agreed() : null, add: C.late });
    $('.add-late', sc)?.setAttribute('data-act', 'add-late');
    P.drawStrands(sc); sc.scrollTop = keep;
    if (C.quote) $(`.quote[data-passage-ref="${C.quote}"]`, sc)?.classList.add('was-open');
  }
  function showDiff() {
    C.view = 'diff'; C.topic = null; $('#p-diff').hidden = false; paintDiff(); $('#p-ans').hidden = true; $('#p-ans').style.transform = ''; paintDock(); if (C.diffState === 'ready') C.seen = true;
  }
  function showAnswer(id, topic) {
    C.view = id; if (C.set[id].state !== 'failed') C.selected = id; C.topic = topic || null;
    $$('[data-ans]', V.compare).forEach((b) => { b.hidden = b.dataset.ans !== id; });
    $$('.passage.is-marked', V.compare).forEach((p) => p.classList.remove('is-marked'));
    $('#p-ans').hidden = false; if (!topic) { $('#p-diff').hidden = true; $('#p-ans').style.transform = ''; }
    const sc = $('#p-ans .scroll'); sc.scrollTop = C.scroll[id] || 0;
    if (topic) {
      const hit = C.diff.topics.find((t) => t.id === topic).positions.flatMap((p) => p.by).find((b) => b.m === id);
      if (hit) { const p = $(`[data-ans="${id}"] [data-passage="${hit.p}"]`, V.compare); if (!p) return paintDock(); p.classList.add('is-marked'); const y = (p.getBoundingClientRect().top - sc.getBoundingClientRect().top) / scale() + sc.scrollTop; sc.scrollTop = Math.max(0, y - sc.clientHeight * 0.35); C.quote = hit.p; }
    }
    paintDock();
  }
  let paneAnim;
  function openPassage(m, topic) {
    showAnswer(m, topic); $('#p-diff').hidden = false;
    const p = $('#p-ans'); paneAnim && paneAnim.stop();
    paneAnim = spring({ from: p.offsetWidth * 0.5, to: 0, response: 0.3, update: (x) => { p.style.transform = x ? `translateX(${x}px)` : ''; } });
    p.classList.remove('fade-in'); void p.offsetWidth; p.classList.add('fade-in');
  }
  function closePassage(from, velocity) {
    const p = $('#p-ans'), w = p.offsetWidth; paintDiffMarks();
    C.view = 'diff'; C.topic = null; paintDock();
    paneAnim && paneAnim.stop();
    paneAnim = spring({ from: from || 0, to: w, velocity: velocity || 0, response: 0.28, update: (x) => { p.style.transform = `translateX(${x}px)`; }, done: () => { p.hidden = true; p.style.transform = ''; } });
  }
  function paintDiffMarks() { $$('.quote.was-open', V.compare).forEach((q) => q.classList.remove('was-open')); if (C.quote) $(`.quote[data-passage-ref="${C.quote}"]`, V.compare)?.classList.add('was-open'); }

  /* The one rich animation: separate strands slide together where the answers agree, and the words arrive with them. */
  const nums = (d) => d.match(/-?[\d.]+/g).map(Number);
  function strandEnds() {
    const svg = $('#p-diff .openers svg.strands'); if (!svg) return null;
    return { top: svg.getBoundingClientRect().top / scale(), d: $$('path', svg).map((p) => nums(p.getAttribute('d'))) };
  }
  function drawIn(paths, ms, delay) {
    if (reduce()) return;
    paths.forEach((p) => { const dash = p.classList.contains('is-none'); p.animate(dash ? [{ opacity: 0 }, { opacity: 0.8 }] : [{ strokeDasharray: '1', strokeDashoffset: 1 }, { strokeDasharray: '1', strokeDashoffset: 0 }], { duration: ms * st.slow, delay: (delay || 0) * st.slow, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'backwards' }); });
  }
  function resolve(old) {
    const sc = $('#p-diff .scroll'), topics = $$('.topic', sc); if (reduce() || C.diff.models.length !== old.d.length) { sc.classList.remove('fade-in'); void sc.offsetWidth; sc.classList.add('fade-in'); return; }
    const svg = $('svg.strands', topics[0]), paths = $$('path', svg), shift = old.top - svg.getBoundingClientRect().top / scale();
    const ends = paths.map((p) => nums(p.getAttribute('d')));
    const ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2), t0 = performance.now(), ms = 420 * st.slow;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms), e = ease(t);
      paths.forEach((p, i) => {
        const a = old.d[i], b = ends[i], m = b.map((v, k) => { const yish = k === 1 || k === 2 || k === 4 || k === 6; return (a[k] + (yish ? shift : 0)) * (1 - e) + v * e; });
        p.setAttribute('d', `M${m[0]} ${m[1]}V${m[2]}Q${m[3]} ${m[4]} ${m[5]} ${m[6]}H${m[7]}`);
      });
      if (t < 1) requestAnimationFrame(step); else P.drawStrands(sc);
    };
    requestAnimationFrame(step);
    const opt = (delay, dur) => ({ duration: dur * st.slow, delay: delay * st.slow, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' });
    $('.diff-title', sc).animate([{ opacity: 0 }, { opacity: 1 }], opt(0, 180));
    topics.forEach((t, i) => {
      $('.topic-q', t).animate([{ opacity: 0 }, { opacity: 1 }], opt(i ? i * 70 : 260, 200)); /* the first waits for the strands to clear its line */
      $$('.position', t).forEach((p, j) => [...p.children].forEach((c, k) => c.animate([{ opacity: 0, transform: k ? 'none' : 'translateX(12px)' }, { opacity: 1, transform: 'none' }], opt(150 + i * 90 + j * 50 + (k ? 60 : 0), 260))));
      if (i) drawIn($$('path', t), 360, 100 + i * 90);
    });
  }

  /* Models still writing when you leave finish in the background, so they are charged like any other. */
  function endStreams() {
    Object.values(C.streams || {}).forEach((s) => s.stop && s.stop()); C.on = false;
    listed().forEach((m) => { if (m.state === 'writing' || m.state === 'waiting') { m.state = 'done'; pay(PRICE[m.id][C.turn.kind]); } });
    C.turn.group = { ids: order.slice(), states: Object.fromEntries(listed().map((m) => [m.id, m.state])) };
  }
  function setKept(id) {
    const t = C.turn; if (!t) return; if (C.on) endStreams();
    if (!t.ans || t.ans.id !== id || t.ans.kind === 'combined') t.ans = makeAns(id, t.kind, 'you chose it', { text: t.text, picked: t.group.ids.length });
  }
  /* Left without choosing: the answer you started with stays, or the first one that finished. */
  function parkCompare() { if (C.on) endStreams(); if (!C.turn.ans) setKept(doneIds()[0] || C.selected); }
  function leaveCompare() {
    const i = T.turns.indexOf(C.turn);
    st.stack = st.stack.filter((v) => v !== 'compare'); renderThread(); V.thread.hidden = false; V.thread.style.transform = '';
    const sc = $('.scroll', V.thread), art = $(`[data-turn="${i}"] .answer`, sc);
    if (art) sc.scrollTop = Math.max(0, art.parentElement.offsetTop + art.offsetTop - 70);
    const ch = $('.dock-slot .dock', V.compare), h = ch ? ch.offsetHeight : 0;
    spring({ from: 0, to: h + 40, response: 0.26, update: (y) => { if (ch) ch.style.transform = `translateY(${y}px)`; } });
    V.compare.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140 * st.slow, easing: 'ease-out', fill: 'forwards' }).finished.then((a) => { V.compare.hidden = true; a.cancel(); });
    drawIn($$(`[data-turn="${i}"] .answer .strands-side path`, V.thread), 360, 60);
  }
  function keep() { haptic('tap', 'Keep this: same instant as the change.'); setKept(C.selected); leaveCompare(); say('Kept ' + MODELS[C.selected].name); renderHome(); }
  function combine() {
    const id = C.selected, ids = C.diff.models.slice(), was = C.turn, cost = combineCost(); let t = was;
    if (cost > left()) return toast(`Combining would cost ${P.about(cost)} and you have ${dollars(left())} left.`);
    setKept(id);
    const i = T.turns.indexOf(was); if (i < T.turns.length - 1) { t = Object.assign({}, was, { branch: null }); splitAt(i, t, 'Answer'); C.turn = t; }
    const a = makeAns(id, 'combined', `combined from ${ids.length} answers`, { ids, blocks: P.combineFor(ids), cost, said: P.about(cost), secs: 10.2, before: `The ${WORDS[ids.length]} answers cost ${P.money(ids.reduce((s, x) => s + PRICE[x][t.kind], 0))} before this, and the differences under $0.01.` });
    t.ans = null; t.live = true; T.live = t; leaveCompare(); answer(t, a, { now: 1 });
  }
  function reopen(turn, show) {
    settlePop(); closeSheet(); C.turn = turn; order = turn.group.ids;
    Object.assign(C, { on: true, streams: {}, scroll: {}, seen: true, late: null, topic: null, quote: null, touched: true, view: 'diff', set: {} });
    order.forEach((id) => { C.set[id] = cell(id, turn.group.states[id]); }); const ids = doneIds();
    C.diff = ids.length > 1 ? P.diffFor(ids) : null; C.diffState = ids.length < 2 ? 'alone' : turn.kind !== 'file' || !C.diff.topics.length ? 'agree' : 'ready';
    C.selected = turn.ans && order.includes(turn.ans.id) ? turn.ans.id : ids[0] || order[0];
    V.compare.innerHTML = compareShell(false);
    $('#p-ans .scroll').innerHTML = order.map((id) => `<div data-ans="${id}" hidden></div>`).join(''); order.forEach(paintAnswer);
    const sc = $('#p-ans .scroll'); sc.addEventListener('scroll', () => { C.scroll[C.view] = sc.scrollTop; }, { passive: true });
    V.compare.hidden = false; st.stack.push('compare'); stackUp(); V.compare.classList.remove('fade-in'); void V.compare.offsetWidth; V.compare.classList.add('fade-in'); setKb(0); paintDiff(); paintDock(); drawIn($$('#p-diff path'), 360);
    if (show) showAnswer(show);
  }

  /* ---------- Sheets ---------- */
  function openSheet(title, body, o) {
    closeMenu(); closeSheet(true); o = o || {};
    const from = document.activeElement; if (st.kbOpen) from.blur();
    const scrim = document.createElement('div'); scrim.className = 'scrim';
    const el = document.createElement('div'); el.className = 'sheet ' + (o.cls || ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', title);
    el.innerHTML = `<div class="grabber" aria-hidden="true"></div><div class="sheet-head"><h2 tabindex="-1">${title}</h2>${iconBtn('close', 'Close', 'sheet-close', 'data-act="close-sheet"')}</div><div class="sheet-body">${body}</div><div class="sheet-foot" ${o.foot ? '' : 'hidden'}>${o.foot || ''}</div>`;
    root.append(scrim, el);
    const full = Math.round(root.clientHeight * 0.92), natural = Math.min(o.peek ? ($(o.peek, el).getBoundingClientRect().top - el.getBoundingClientRect().top) / scale() + 34 : el.offsetHeight, full);
    const H = o.expand || o.full ? full : natural; el.style.height = H + 'px';
    const detents = o.expand ? [0, full - natural] : [0];
    const s = (st.sheet = { el, scrim, H, y: H, detents, from, at: detents[detents.length - 1], o });
    s.fill = (b, f) => { const bd = $('.sheet-body', el), y = bd.scrollTop; if (b != null) { bd.innerHTML = b; bd.scrollTop = y; } if (f != null) { const ft = $('.sheet-foot', el); ft.hidden = !f; ft.innerHTML = f; } };
    s.lift = (x) => { if (!el.contains(document.activeElement)) x = 0; el.style.height = Math.min(full, H + x) + 'px'; el.style.paddingBottom = x ? `calc(var(--inset-bottom) + ${x}px)` : ''; };
    s.paint = (y) => { s.y = y; el.style.transform = `translateY(${y < 0 ? -rubber(-y, H) : y}px)`; const low = s.detents[s.detents.length - 1]; scrim.style.opacity = Math.max(0, Math.min(1, 1 - (y - low) / (H - low))); o.onY && o.onY(y, low); };
    s.go = (to, v, flick) => { s.anim && s.anim.stop(); s.at = to === H ? s.at : to; s.anim = spring({ from: s.y, to, velocity: v || 0, response: 0.3, damping: flick ? 0.86 : 1, update: s.paint, done: () => { if (to === H) remove(s); } }); };
    s.paint(H); if (reduce()) { s.paint(s.at); el.classList.add('fade-in'); scrim.classList.add('fade-in'); } else s.go(s.at);
    scrim.addEventListener('pointerdown', () => closeSheet());
    $('h2', el).focus({ preventScroll: true });
    /* Drag from the handle, or from the content when it is already at its top. */
    let d = null; const body_ = $('.sheet-body', el);
    el.addEventListener('pointerdown', (e) => { if (d || e.target.closest('input, textarea, .fchips')) return; s.anim && s.anim.stop(); d = { y: e.clientY, start: s.y, t: tracker(), on: !!e.target.closest('.grabber, .sheet-head') && !e.target.closest('button'), body: !!e.target.closest('.sheet-body') }; d.t.add(0, e.clientY); });
    const move = (e) => {
      if (!el.isConnected) return off(); if (!d) return; const dy = (e.clientY - d.y) / scale(); d.t.add(0, e.clientY);
      if (!d.on) { if (Math.abs(dy) < 8) return; if (d.body && (body_.scrollTop > 0 || (dy < 0 && s.y <= 0))) { d = null; return; } d.on = true; d.y = e.clientY - Math.sign(dy) * 8; swallow = Infinity; if (typing(document.activeElement)) document.activeElement.blur(); }
      s.paint(d.start + (e.clientY - d.y) / scale());
    };
    const up = () => {
      if (!d) return; const was = d; d = null; if (!was.on) { if (s.y !== s.at) s.go(s.at); return; }
      if (swallow === Infinity) swallow = performance.now();
      const v = was.t.v(2) / scale(), end = s.y + project(v), stops = [...s.detents, H], to = stops.reduce((a, b) => (Math.abs(b - end) < Math.abs(a - end) ? b : a));
      if (to !== H) { if (to !== s.at) haptic('tap', 'The sheet settled at a new height.'); s.go(to, v, Math.abs(v) > 300); } else { st.sheet = null; o.onClose && o.onClose(); s.go(H, v); say('Closed'); }
    };
    const ev = [['pointermove', move], ['pointerup', up], ['pointercancel', up]], off = () => ev.forEach(([n, f]) => removeEventListener(n, f));
    ev.forEach(([n, f]) => addEventListener(n, f));
    body_.style.touchAction = 'pan-y'; return s;
  }
  function remove(s) { s.el.remove(); s.scrim.remove(); if (st.sheet === s) st.sheet = null; }
  function closeSheet(now) {
    const s = st.sheet; if (!s) return; st.sheet = null; s.o.onClose && s.o.onClose(); if (s.el.contains(document.activeElement)) document.activeElement.blur();
    if (now || reduce()) remove(s); else { s.go(s.H); s.scrim.style.pointerEvents = 'none'; s.el.style.pointerEvents = 'none'; }
    if (!now && s.from && s.from.focus && s.from.isConnected && !typing(s.from)) s.from.focus({ preventScroll: true });
  }

  /* ---------- Menus. iPhone grows one from its button; Android lays it over the button. ---------- */
  function openMenu(btn_, items, below) {
    closeMenu(); const r = btn_.getBoundingClientRect(), R = root.getBoundingClientRect(), k = scale(), droid = os() === 'android';
    const m = document.createElement('div'); m.className = 'menu pop'; m.setAttribute('role', 'menu');
    m.innerHTML = items.map((i) => (i === '-' ? '<hr>' : `<button role="menuitem" data-menu="${i[2] || ''}" ${i[3] || ''}><span>${i[0]}</span>${icon(i[1], 'small')}</button>`)).join('');
    const guard = document.createElement('div'); guard.className = 'scrim'; guard.style.background = 'none'; guard.addEventListener('pointerdown', (e) => { e.preventDefault(); closeMenu(); });
    root.append(guard, m); st.menu = { m, guard, btn: btn_ }; btn_.setAttribute('aria-expanded', 'true');
    const top = (r.top - R.top) / k, h = m.offsetHeight, w = m.offsetWidth, L = (r.left - R.left) / k, bw = r.width / k, bh = r.height / k, floor = root.clientHeight - h - 40;
    const wide = bw > w, x = Math.max(12, Math.min(droid && !wide ? L + bw - w : L - (wide ? -12 : 24), root.clientWidth - w - 12));
    const up = droid ? top > floor : !below && top - h - 8 > 60;
    const y = droid ? (wide ? Math.min(top + bh / 2, floor) : Math.min(top, floor)) : up ? top - h - 6 : Math.min(top + bh + 6, floor);
    m.style.left = x + 'px'; m.style.top = Math.max(44, y) + 'px';
    m.style.transformOrigin = `${L - x + bw / 2}px ${up ? '100%' : '0'}`;
    $('button', m).focus({ preventScroll: true });
  }
  function closeMenu() { if (!st.menu) return; const { m, guard, btn: b } = st.menu; st.menu = null; guard.remove(); m.remove(); if (b.isConnected) { if (b.hasAttribute('aria-haspopup')) b.setAttribute('aria-expanded', 'false'); else b.removeAttribute('aria-expanded'); b.focus({ preventScroll: true }); } }

  let toastT;
  function toast(text, undo, life) {
    clearTimeout(toastT); $$('.toast', root).forEach((t) => t.remove());
    const slot = $('.toast-slot', view()) || $('.toast-slot', V.home); slot.insertAdjacentHTML('beforeend', `<div class="toast" role="status"><p>${text}</p>${undo ? '<button>Undo</button>' : ''}</div>`);
    const t = slot.lastChild, y = t.offsetHeight + 12;
    if (!reduce()) spring({ from: y, to: 0, response: 0.3, update: (v) => { t.style.transform = `translateY(${v}px)`; t.style.opacity = 1 - v / y; } });
    toastT = setTimeout(() => t.remove(), life || (undo ? 6000 : 4000));
    if (undo) $('button', t).onclick = () => { clearTimeout(toastT); t.remove(); undo(); };
  }

  /* ---------- Back: one thing at a time ---------- */
  /* The arrow on screen leaves the screen. The phone's own Back undoes one thing at a time, the keyboard first. */
  function back(arrow) {
    if (!$('#outside').hidden) return closeOutside();
    const sys = $('.sysbox', root); if (sys) return systemAnswer(false);
    if (st.menu) return closeMenu();
    if (st.sheet) return closeSheet();
    const full = $('.dock.is-full', view()); if (full) return toggleFull(full);
    const top = st.stack[st.stack.length - 1];
    if (top === 'thread' && T.editing != null) return stopEditMessage();
    if (top === 'search') return popView(0, 0);
    if (st.kbOpen || typing(document.activeElement)) { document.activeElement.blur(); if (top === 'output') outputMode(null); if (!arrow || top === 'output') return; }
    if (top === 'first') return firstBack();
    if (top === 'output' && (D.mode || D.look != null)) return outputMode(null);
    if (top === 'home' && home.edit) { home.edit = null; return renderHome(); }
    if (top === 'compare' && C.topic) return closePassage();
    if (top !== 'home') return popView(0, 0);
  }
  /* Whatever is on top of the stack is drawn on top. */
  const stackUp = () => { st.stack.forEach((n, i) => { V[n].style.zIndex = i; V[n].hidden = false; }); onlyTop(); };
  /* A screen that is covered can't be reached by a screen reader or the keyboard. */
  function onlyTop() { const v = view(); NAMES.forEach((n) => { const off = V[n] !== v; if (V[n].inert !== off) V[n].inert = off; }); }
  for (const e of ['click', 'pointerup', 'keyup']) addEventListener(e, () => setTimeout(onlyTop));
  let pop = null;
  const under = () => V[st.stack[st.stack.length - 2]];
  /* x is how far the front screen has moved. On iPhone it leaves to the right. On Android it shrinks, from whichever edge you pull, and shows what is behind. */
  function place(v, u, x, dir) {
    const w = root.clientWidth, p = Math.max(0, Math.min(1, x / w)), shade = $('.view-shade', u);
    v.classList.add('is-front');
    if (os() === 'ios') { v.style.transform = `translateX(${x}px)`; u.style.transform = `translateX(${-(1 - p) * w * 0.28}px)`; }
    else {
      v.style.transform = `translateX(${p * w * 0.3 * (dir || 1)}px) scale(${1 - Math.min(0.1, p * 0.2)})`; v.style.opacity = p > 0.5 ? 2 - 2 * p : 1;
      v.style.borderRadius = p ? '28px' : ''; v.style.overflow = 'hidden'; u.style.transform = '';
    }
    if (shade) shade.style.opacity = (1 - p) * 0.5;
  }
  function clean(...views) {
    for (const e of views) {
      if (!e) continue;
      for (const k of ['transform', 'opacity', 'borderRadius', 'overflow', 'pointerEvents']) e.style[k] = '';
      e.classList.remove('is-front', 'fade-in'); const s = $('.view-shade', e); if (s) s.style.opacity = 0;
    }
  }
  /* A new screen never waits for the old one to finish leaving. */
  function settlePop() { if (!pop) return; const p = pop; pop = null; p.spring.stop(); p.end(); }
  function popView(from, velocity, dir) {
    if (st.stack.length < 2) return;
    const v = view(), u = under(), w = root.clientWidth;
    if (pop && pop.v !== v) settlePop(); else if (pop) { pop.spring.stop(); pop = null; }
    if (v === V.compare) { parkCompare(); renderThread(); toTurn(T.turns.indexOf(C.turn)); }
    if (v === V.thread) { if (T.editing != null) stopEditMessage(); if (!st.temp) renderHome(); }
    u.hidden = false; st.stack.pop(); onlyTop(); document.activeElement.blur && document.activeElement.blur();
    const end = () => {
      v.hidden = true; clean(v, u);
      if (v === V.thread && st.temp) { const t = T; st.temp = false; T = newThread(); renderHome(); toast('Temporary thread deleted', () => { T = t; st.temp = true; renderThread(); pushView('thread'); }, 10000); }
    };
    if (reduce()) { end(); u.classList.add('fade-in'); return; }
    v.style.pointerEvents = 'none';
    const me = (pop = { v, u, leaving: true, end, dir });
    me.spring = spring({ from, to: w, velocity, response: 0.34, update: (x) => place(v, u, x, dir), done: () => { if (pop === me) pop = null; end(); } });
  }
  function pushView(name, o) {
    settlePop(); document.activeElement.blur && document.activeElement.blur();
    const v = V[name]; v.hidden = false; syncComposer(v);
    if (view() !== v) { const at = st.stack.indexOf(name); if (at > 0) { st.stack.splice(at, 1); } st.stack.push(name); }
    stackUp();
    P.drawStrands(v);
    if (reduce() || (o && o.fade)) { v.classList.remove('fade-in'); void v.offsetWidth; v.classList.add('fade-in'); return; }
    if (os() === 'android') { v.animate([{ opacity: 0, transform: 'translateX(48px)' }, { opacity: 1, transform: 'none' }], { duration: 260 * st.slow, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }); return; }
    const u = under(), me = (pop = { v, u, end: () => clean(v, u) });
    me.spring = spring({ from: root.clientWidth, to: 0, response: 0.36, update: (x) => place(v, u, x), done: () => { if (pop === me) pop = null; me.end(); } });
  }

  /* ---------- Finger: swipe back, row swipe, keyboard pull ---------- */
  const drag = { kb: false };
  let g = null;
  /* Android goes back from either edge, so a pull that starts at the right edge belongs to the system. */
  const fromRight = (p) => os() === 'android' && !st.buttons && st.stack.length > 1 && (root.getBoundingClientRect().right - p.x) / scale() < 28;
  const canScrollX = (t) => { const b = t.closest('.code pre, .table-scroll'); return b && b.scrollLeft > 0 ? b : null; };
  root.addEventListener('pointerdown', (e) => {
    if (g || st.sheet || st.menu || !$('#outside').hidden || e.target.closest('.keyboard, .sysbox')) return;
    const row = !home.edit && e.target.closest('#home .row:not(.continue)'), you = !e.target.closest('button') && e.target.closest('#thread .you, .view .thread .you');
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: tracker(), row, target: e.target, at: performance.now(), mode: null, kbStart: kbY.value, inField: !!e.target.closest('textarea') };
    g.t.add(e.clientX, e.clientY);
    /* Catch a screen mid-flight, arriving or leaving. A tap on what is already uncovered goes through to it. */
    if (pop && (e.clientX - root.getBoundingClientRect().left) / scale() >= pop.spring.value) {
      const p = pop; pop = null; g.mode = 'back'; g.base = p.spring.stop().value; g.x0 = 0; g.v = p.v; g.u = p.u; if (p.leaving) { st.stack.push(p.v.id); if (p.v === V.compare) order.forEach(paintAnswer); }
    }
    if (row) g.hold = setTimeout(() => { if (g && !g.mode) { g.mode = 'menu'; if (os() === 'android') { haptic('tap', 'Long press starts choosing threads.'); swallow = performance.now() + 400; startEdit(row.dataset.open); } else { haptic('tap', 'Long press opens the row’s menu.'); rowMenu(row); } } }, 480);
    if (you) g.hold = setTimeout(() => { if (g && !g.mode) { g.mode = 'menu'; haptic('tap', 'Long press opens your message’s menu.'); openMenu(you, [['Copy', 'copy', 'copy-you'], ['Edit', 'draft', 'edit-you']], true); st.menu.you = you; } }, 480);
  });
  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id || g.mode === 'menu') return;
    const k = scale(), dx = (e.clientX - g.x) / k, dy = (e.clientY - g.y) / k; g.t.add(e.clientX, e.clientY);
    if (!g.mode) {
      if (Math.hypot(dx, dy) < 10) return; clearTimeout(g.hold);
      if (Math.abs(dx) > Math.abs(dy) * 1.2 && !g.inField) {
        if (g.row && !fromRight(g) && (dx < 0 || +g.row.dataset.x)) { g.mode = 'row'; g.base = +g.row.dataset.x || 0; openRow(g.row); }
        else if ((dx > 0 ? !canScrollX(g.target) : fromRight(g)) && st.stack.length > 1 && view() !== V.first && !(view() === V.output && D.mode === 'edit')) { g.dir = dx > 0 ? 1 : -1; g.mode = C.topic && view() === V.compare ? 'pane' : 'back'; g.base = 0; if (g.mode === 'back') { g.v = view(); g.u = under(); g.u.hidden = false; document.activeElement.blur && document.activeElement.blur(); } else paintDiffMarks(); }
        else { g = null; return; }
      } else if (st.kbOpen && dy > 0 && framed()) g.mode = 'kb';
      else { g.mode = 'scroll'; }
      g.x0 = dx; g.y0 = dy;
    }
    if (g.mode === 'back') place(g.v, g.u, Math.max(0, g.base + (dx - g.x0) * (g.dir || 1)), g.dir);
    if (g.mode === 'pane') $('#p-ans').style.transform = `translateX(${Math.max(0, dx - g.x0)}px)`;
    if (g.mode === 'row') { let x = g.base + dx - g.x0; const w = 160; x = x > 0 ? rubber(x, w) : x < -w ? -w - rubber(-x - w, w) : x; g.row.style.transform = `translateX(${x}px)`; g.row.dataset.x = x; }
    if (g.mode === 'kb') { /* The keyboard follows once the finger reaches it. */ const R = root.getBoundingClientRect(), h = (R.bottom - e.clientY) / k; kbY.stop(); drag.kb = true; const to = Math.min(kbH(), h); if (to < kbH()) { kbY = { value: to, velocity: 0, stop() { return { value: to, velocity: 0 }; } }; setKb(to); } }
  });
  const up = (e) => {
    if (!g || e.pointerId !== g.id) return; clearTimeout(g.hold); const was = g; g = null; const k = scale(), w = root.clientWidth;
    const vx = was.t.v(1) / k, vy = was.t.v(2) / k, dx = (e.clientX - was.x) / k - (was.x0 || 0);
    if (was.mode && was.mode !== 'scroll') { swallow = performance.now(); }
    if (was.mode === 'back') { const s = was.dir || 1, x = Math.max(0, was.base + dx * s); if (x + project(vx * s) > w / 2) popView(x, vx * s, s); else { const me = (pop = { v: was.v, u: was.u, end: () => clean(was.v, was.u) }); me.spring = spring({ from: x, to: 0, velocity: vx * s, response: 0.3, update: (y) => place(was.v, was.u, y, s), done: () => { if (pop === me) pop = null; me.end(); } }); } }
    if (was.mode === 'pane') { const x = Math.max(0, dx); if (x + project(vx) > w / 2) closePassage(x, vx); else paneAnim = spring({ from: x, to: 0, velocity: vx, update: (y) => { $('#p-ans').style.transform = y ? `translateX(${y}px)` : ''; } }); }
    if (was.mode === 'row') { const x = +was.row.dataset.x || 0, to = x + project(vx) < -80 ? -160 : 0; spring({ from: x, to, velocity: vx, response: 0.3, damping: 0.9, update: (y) => { was.row.style.transform = y ? `translateX(${y}px)` : ''; was.row.dataset.x = y; } }); }
    if (was.mode === 'kb') { drag.kb = false; const cur = kbY.value; if (cur < kbH() && (vy > 250 || cur < kbH() / 2)) { document.activeElement.blur(); moveKb(false, -vy); } else if (cur < kbH()) moveKb(true, -vy); }
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', (e) => { if (g && g.mode === 'kb') return; up(e); });
  let swallow = 0;
  root.addEventListener('click', (e) => {
    const stop = () => { e.stopPropagation(); e.preventDefault(); };
    if (performance.now() - swallow < 60 && !e.target.closest('.menu')) return stop();
    /* With a row swiped open, the next tap elsewhere only closes it. The composer still takes the tap. */
    const open = [...root.querySelectorAll('#home .row')].find((r) => +r.dataset.x < -1);
    if (open && !e.target.closest('.swipe-actions')) { shutRow(open); if (!e.target.closest('.dock')) stop(); }
  }, true);
  function shutRow(r) { spring({ from: +r.dataset.x, to: 0, response: 0.3, update: (y) => { r.style.transform = y ? `translateX(${y}px)` : ''; r.dataset.x = y; } }); }

  function openRow(row) {
    $$('#home .row').forEach((r) => { if (r !== row && +r.dataset.x) { r.dataset.x = 0; r.style.transform = ''; } });
    if (row.parentElement.classList.contains('swipe')) return;
    const w = document.createElement('div'); w.className = 'swipe'; row.before(w);
    w.innerHTML = `<div class="swipe-actions"><button data-row="pin">${icon('pin', 'small')}${home.pinned.some((r) => r.id === row.dataset.open) ? 'Unpin' : 'Pin'}</button><button data-row="archive">${icon('archive', 'small')}Archive</button></div>`; w.append(row);
  }
  /* ---------- Android press: colour spreads from the finger ---------- */
  root.addEventListener('pointerdown', (e) => {
    if (os() !== 'android' || reduce()) return;
    const b = e.target.closest('.btn, .row, .option, .task, .project, .hit, .company, .text-btn, .fchip, .mode, .rail-item, .reply, .filechip, .menu button, .edit-actions button'); if (!b || b.disabled) return;
    const r = b.getBoundingClientRect(), k = scale(), x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k, d = Math.hypot(Math.max(x, r.width / k - x), Math.max(y, r.height / k - y)) * 2;
    b.classList.add('has-ripple'); const i = document.createElement('i'); i.className = 'ripple'; i.style.cssText = `width:${d}px;height:${d}px;left:${x - d / 2}px;top:${y - d / 2}px`; b.append(i);
    i.animate([{ transform: 'scale(0.15)' }, { transform: 'scale(1)' }], { duration: 260 * st.slow, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });
    const off = () => { removeEventListener('pointerup', off); removeEventListener('pointercancel', off); i.animate([{ opacity: 0.12 }, { opacity: 0 }], { duration: 180 * st.slow, fill: 'forwards' }).finished.then(() => { i.remove(); if (!$('.ripple', b)) b.classList.remove('has-ripple'); }); };
    addEventListener('pointerup', off); addEventListener('pointercancel', off);
  });

  /* ---------- Small actions ---------- */
  function toggleFull(dock) {
    const on = dock.classList.toggle('is-full'), b = $('.expand-btn', dock); if (b) { b.innerHTML = icon(on ? 'collapse' : 'expand'); b.setAttribute('aria-label', on ? 'Shrink' : 'Write full screen'); }
    const sp = $('.foot-space', dock.parentElement); dock.style.bottom = on ? sp.offsetHeight + 'px' : ''; const f = $('textarea', dock); if (!on) syncComposer(dock.closest('.view')); f.focus();
  }
  let dict;
  function dictate(b) {
    const v = b.closest('.view'), f = field(v), row = b.closest('.composer-row'), words = 'Ask the three finance leads whether a cap would be enough'.split(' '); let i = 0;
    const old = row.innerHTML; row.innerHTML = `${iconBtn('close', 'Cancel dictation', '', 'data-act="dict-cancel"')}<span class="listening">Listening</span><span class="grow"></span><button class="text-btn is-solid" data-act="dict-done">${icon('stop')}<span>Done</span></button>`;
    const start = f.value ? f.value + ' ' : '';
    const t = setInterval(() => { if (i < words.length) { f.value = start + words.slice(0, ++i).join(' '); f.style.height = 'auto'; f.style.height = f.scrollHeight + 'px'; } }, 260 * st.slow);
    dict = (keepIt) => { clearInterval(t); row.innerHTML = old; if (!keepIt) f.value = start.trim(); syncComposer(v); dict = null; };
  }
  function attach() {
    closeSheet(); const w = view(); w._file = { name: 'interviews.pdf', p: 5, sub: '0.2 of 4.2 MB' };
    const iv = setInterval(() => { const fl = w._file; if (!fl || fl.done) return clearInterval(iv); fl.p += 12; fl.sub = `${Math.min(4.2, fl.p * 0.042).toFixed(1)} of 4.2 MB`; if (fl.p >= 100) { fl.done = true; fl.sub = '22 pages'; clearInterval(iv); } syncComposer(w); }, 180); syncComposer(w);
  }

  /* ---------- Which answer a tap is about ---------- */
  const { textOf, countWords } = F;
  function ctxOf(el) {
    if (el.closest('#compare')) { const id = C.view === 'diff' ? C.selected : C.view; return { turn: C.turn, i: T.turns.indexOf(C.turn), a: makeAns(id, C.turn.kind, 'you chose it', { text: C.turn.text }), compare: true }; }
    const box = el.closest('[data-turn]'); if (box) { const t = T.turns[+box.dataset.turn]; return { turn: t, i: +box.dataset.turn, a: t.ans }; }
    /* A ready-made thread: read the answer back from the screen. */
    const art = el.closest('.answer'), r = $('.receipt', art); if (!r) return { canned: true, turn: { text: '', kind: 'short' }, a: makeAns('sonnet', 'short', 'Short question') };
    const name = $('.r-model', r).textContent.trim(), id = Object.keys(MODELS).find((k) => MODELS[k].name === name || name.endsWith(MODELS[k].short)) || 'sonnet';
    const cost = $('.r-cost', r).textContent, n = cost[0] === '$' ? +cost.slice(1) : 0.004, why = $('.r-why', r).textContent.trim().split(', ');
    return { canned: true, turn: { text: $('.you p', art.parentElement)?.textContent || '', kind: 'short' }, a: { id, kind: 'canned', cost: n, said: P.about(n), why, secs: parseFloat(MODELS[id].time), blocks: [{ t: 'p', x: $('.prose', art).textContent }] } };
  }

  /* ---------- A5. Picker ---------- */
  const pk = {};
  function openPicker(why, ctx) {
    const list = Array.isArray(draft.mode);
    Object.assign(pk, { why, ctx, q: '', filters: [], several: why === 'compare' || (why === 'mode' && list), open: why !== 'mode' || list, have: null, single: why !== 'mode', exact: why !== 'mode' || !!(field() && (field().value.trim() || view()._file)), retry: why === 'retry', mode: why === 'mode' && !list ? draft.mode : '', down: st.fail ? ['carbon'] : [] });
    pk.kind = ctx ? ctx.turn.kind : kindNow(view()); pk.set = why === 'mode' ? (list ? [...draft.mode] : []) : [];
    if (why === 'compare') { pk.have = ctx.turn.group ? ctx.turn.group.ids.filter((id) => ctx.turn.group.states[id] === 'done') : [ctx.a.id]; pk.set = [...pk.have]; if (!ctx.turn.group) ['sol', 'carbon', 'sonnet'].forEach((id) => { if (pk.set.length < 3 && !pk.set.includes(id) && st.allowed.includes(MODELS[id].co)) pk.set.push(id); }); }
    if (why !== 'mode') openSheet(why === 'compare' ? 'Compare with' : 'Ask another model', F.pickerBody(pkOpts()), { foot: F.pickerFoot(pkOpts()), full: 1 });
    else if (pk.open) openSheet('Answer with', F.pickerBody(pkOpts()), { foot: F.pickerFoot(pkOpts()), full: 1 });
    /* Half height first. As the sheet rises, the same list grows under it. */
    else openSheet('Answer with', F.pickerBody(pkOpts()), { expand: 1, onY: (y, low) => { const open = y < low - 6 || pk.several || !!pk.q; if (low > 0 && open !== pk.open) { pk.open = open; paintPicker(); } } });
  }
  const pkOpts = () => Object.assign({}, pk, { live: 1, fav: st.fav, allowed: st.allowed, typed: !!(field() && field().value.trim()) });
  function paintPicker() {
    const s = st.sheet; if (!s) return; const foot = $('.sheet-foot', s.el), box = $('.searchbox', foot), keepBox = box && box.contains(document.activeElement);
    s.fill(F.pickerBody(pkOpts()));
    const html = F.pickerFoot(pkOpts()), tmp = document.createElement('div'); tmp.innerHTML = html; foot.hidden = !html;
    if (!box) { foot.innerHTML = html; return; }
    const side = $('.fchips', foot)?.scrollLeft; if (keepBox) { $('.searchbox [data-act="search-clear"]', foot).hidden = !pk.q; const pf = $('.picker-foot', foot); [...pf.children].forEach((c) => { if (c !== box) c.remove(); }); [...$('.picker-foot', tmp).children].forEach((c) => { if (!c.matches('.searchbox')) pf.insertBefore(c, box); }); } else foot.innerHTML = html;
    if (side) $('.fchips', foot).scrollLeft = side;
  }
  function pickModel(id, sure) {
    const M = MODELS[id];
    if (!sure && !st.allowed.includes(M.co)) { pk.want = id; const why = pk.why, ctx = pk.ctx, keepPk = Object.assign({}, pk); openSheet(`Use ${COMPANIES[M.co].name}?`, F.askCompany(M.co, id)); Object.assign(pk, keepPk, { why, ctx }); return; }
    if (pk.several) { pk.set = pk.set.includes(id) ? pk.set.filter((x) => x !== id) : pk.set.length < 4 ? F.ORDER.filter((x) => pk.set.includes(x) || x === id) : pk.set; if (pk.have) pk.set = [...pk.have, ...pk.set.filter((x) => !pk.have.includes(x))]; haptic('tick', 'Ticking a model.'); if (st.sheet && $('.pick', st.sheet.el)) return paintPicker(); const set = pk.set, why = pk.why; openPicker(why, pk.ctx); pk.several = true; pk.open = true; pk.set = set; return paintPicker(); }
    haptic('tap', 'A mode or model was chosen.');
    if (pk.why === 'retry') { const c = pk.ctx; if (c.canned || c.i < 0) { closeSheet(); return bench('This thread is a picture of an older one. Try it on the pricing question.'); } const kind = c.turn.kind, a = makeAns(id, kind, 'you chose it', { text: c.turn.text }); if (a.cost > left()) { closeSheet(); return toast(`That would cost ${P.about(a.cost)} and you have ${dollars(left())} left.`); } if (c.compare) popView(0, 0); return askAgain(c.i, a); }
    setMode(id); closeSheet(); syncNotes();
  }
  function severalDone() {
    if (pk.why === 'compare') {
      const c = pk.ctx, more = pk.set.filter((x) => !pk.have.includes(x)), cost = P.plan(more, pk.kind).cost;
      if (cost > left()) { closeSheet(); return toast(`That would cost ${P.about(cost)} and you have ${dollars(left())} left.`); }
      return startCompare(c.turn, pk.set, pk.have);
    }
    setMode([...pk.set]); const v = view(), go = field(v) && field(v).value.trim(); closeSheet(); syncComposer(v); if (go) send(v);
  }
  function compareFrom(ctx) {
    if (T.live) return bench('Wait for this answer, or stop it, then compare.');
    if (ctx.canned) return bench('This thread is a picture of an older one. Compare works on the pricing question.');
    openPicker('compare', ctx);
  }

  /* ---------- B2 and B1. Receipt, and what the model saw ---------- */
  const sawOf = (turn, a) => window.Samples.sawOf(turn, a, T.turns), receiptOf = (ctx) => window.Samples.receiptOf(ctx.turn, ctx.a, T.turns);
  let now = null; /* the answer an open sheet is about */
  function openReceipt(ctx) { now = ctx; openSheet('Receipt', F.receiptBody(receiptOf(ctx), { left: dollars(left()), from: paidFrom() }), { foot: F.receiptFoot() }); }
  function openSaw(ctx) { now = ctx; ctx.out = []; ctx.saw = sawOf(ctx.turn, ctx.a); openSheet(`What ${MODELS[ctx.a.id].short} saw`, F.sawBody(ctx.saw, []), { foot: F.sawFoot(ctx.saw, []) }); }
  function sawRetry() {
    const c = now, t = c.turn; if (c.canned) { closeSheet(); return bench('This thread is a picture of an older one. Try it on the pricing question.'); }
    const noPdf = c.out.includes('pdf'), names = { pdf: 'the PDF', ins: 'the instructions', rec: 'earlier messages' }, why = 'without ' + c.out.map((x) => names[x]).join(' or ');
    const a = makeAns(c.a.id, noPdf ? 'nofile' : t.kind, why, { text: t.text }); if (c.compare) popView(0, 0); askAgain(c.i, a, noPdf ? { file: false, kind: 'short' } : null);
  }

  /* ---------- B8. Source ---------- */
  const src = { q: '', i: 1, n: 0, page: 4 };
  function peekSource(cite) {
    const page = F.PAGES.find((p) => p.n === (F.CITES[cite.dataset.cite] || 4)), x = page.x.map((s) => s.replace(/\[\[(.*?)\]\]/, '<mark class="is-cited">$1</mark>'));
    cite.classList.add('is-on');
    openSheet(`interviews.pdf, page ${page.n}`, `<p class="passage-text">${x[0]}</p><p class="peek-open"><button class="btn" data-act="open-source" data-page="${page.n}">Open page ${page.n}</button></p><div class="more-page">${x.slice(1).map((p) => `<p class="passage-text">${p}</p>`).join('')}</div>`, { expand: 1, peek: '.more-page', onClose: () => cite.classList.remove('is-on') });
  }
  function openSource(page, q) { closeSheet(); Object.assign(src, { q: q || '', i: 1, page: page || 4 }); renderSource(); pushView('source'); paintSource(!!q, true); }
  function renderSource() {
    V.source.innerHTML = `${S.srcHead({ os: os() }).replace('data-act="none"', 'data-act="none" data-what="The phone’s own PDF viewer"')}<div class="scroll"></div><div class="dock is-search">${F.sourceDock(Object.assign({ live: 1 }, src))}</div><div class="foot-space"></div><div class="view-shade"></div>`; setKb(kbY.value || 0); paintSource(!!src.q, true);
  }
  function paintSource(jump, page) {
    const sc = $('.scroll', V.source), y = sc.scrollTop; src.n = F.countIn(src.q); sc.innerHTML = F.sourceBody(src); sc.scrollTop = y;
    const d = $('.src-dock', V.source), box = $('.searchbox', d), tmp = document.createElement('div'); tmp.innerHTML = F.sourceDock(Object.assign({ live: 1 }, src));
    [...d.children].forEach((c) => { if (c !== box) c.remove(); }); d.insertBefore($('.src-dock', tmp).firstElementChild, box); $('[data-act="search-clear"]', box).hidden = !src.q;
    const at = jump && $('mark.is-here', sc) ? $('mark.is-here', sc) : page ? $(`[data-page="${src.page}"] mark`, sc) : null;
    if (at) sc.scrollTop += (at.getBoundingClientRect().top - sc.getBoundingClientRect().top) / scale() - sc.clientHeight * 0.3;
  }

  /* ---------- B3. Output ---------- */
  let D = null;
  const sampleDoc = { title: F.OUT.title, versions: F.OUT.versions.map((v) => Object.assign({}, v)), mode: null, look: null };
  const docNow = () => (D.look != null ? D.versions.find((v) => v.n === D.look) : D.versions[0]);
  function openOutput(doc) { closeSheet(); D = doc; D.mode = null; D.look = null; renderOutput(); pushView('output'); }
  function saveOutput(ctx) {
    if (!ctx.turn || ctx.a.kind === 'canned') return bench('This thread is a picture of an older one. Save an answer to the pricing question.');
    const doc = ctx.a.doc || (ctx.a.doc = { title: ctx.turn.file ? 'Pricing recommendation' : T.title, versions: [{ n: 1, what: `Saved from ${MODELS[ctx.a.id].nick}’s answer`, when: 'Today, 09:41', cost: '', blocks: F.toBlocks(ctx.a.blocks) }] });
    openOutput(doc); say('Saved as output'); toast('Saved. The answer stays in its thread too.');
  }
  function outputMode(m, o) { D.mode = m; if (!m) D.look = null; Object.assign(D, o || {}); renderOutput(); }
  function renderOutput() {
    const v = docNow(), m = D.mode, sc0 = $('.scroll', V.output)?.scrollTop || 0, when = v.when.replace('Today, ', '');
    const sub = m === 'edit' ? 'Saving as you type' : m === 'change' ? 'One change to check' : m === 'writing' ? 'Rewriting one passage' : m === 'diff' ? 'Comparing versions' : D.look != null ? `Version ${v.n}, from ${when}` : `Version ${v.n}, saved ${when}`;
    let body, dock, cls = '';
    if (m === 'diff') { const was = D.versions.find((x) => x.n === D.from); body = F.versionDiff(was.blocks, D.versions[0].blocks); dock = F.versionBar({ from: D.from, to: D.versions[0].n, n: F.versionDiffCount() }); }
    else {
      body = F.outputBody({ blocks: v.blocks, edit: m === 'edit', change: m === 'change' ? D.target : null, better: D.better, select: m === 'ask' || m === 'writing' ? D.target : null });
      dock = m === 'edit' ? F.outputTools() : m === 'ask' ? F.outputAsk({ quote: D.quote, live: 1 }) : D.look != null ? `<div class="out-dock">${btn(`Go back to version ${v.n}`, 'grow-btn', 'data-act="version-restore"')}${btn('Done', '', 'data-act="version-done"')}</div>` : F.outputDock(); cls = m === 'edit' ? 'is-tools' : '';
    }
    V.output.innerHTML = `${S.outHead({ os: os() }, sub, esc(D.title))}<div class="scroll">${body}</div><div class="dock ${cls}"><div class="toast-slot"></div>${dock}</div><div class="foot-space"></div><div class="view-shade"></div>`;
    $('.scroll', V.output).scrollTop = sc0; setKb(kbY.value || 0); syncComposer(V.output);
    if (m === 'ask') { field(V.output).focus(); show('.selection'); }
    if (m === 'change') show('.change'); if (m === 'diff') show('ins, del');
    if (m === 'edit') { const doc = $('.doc', V.output); doc.focus(); const r = document.createRange(); r.selectNodeContents(doc.firstElementChild); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  function show(sel) { const sc = $('.scroll', V.output), e = $(sel, sc); if (e) requestAnimationFrame(() => { sc.scrollTop += (e.getBoundingClientRect().top - sc.getBoundingClientRect().top) / scale() - sc.clientHeight * 0.25; }); }
  function addVersion(what, cost, blocks) { D.versions.unshift({ n: D.versions[0].n + 1, what, when: 'Today, 09:41', cost, blocks }); }
  function doneEditing() {
    const was = docNow().blocks, keepBold = (e) => [...e.childNodes].map((n) => (n.nodeType === 3 ? n.nodeValue : /^(B|STRONG)$/.test(n.nodeName) || (n.style && /bold|[67]00/.test(n.style.fontWeight)) ? `**${n.textContent}**` : n.nodeName === 'BR' ? '' : n.textContent)).join('').trim();
    let n = 0; const flat = [...$('.doc', V.output).children].flatMap((e) => (/^(UL|OL)$/.test(e.nodeName) ? [...e.children].map((l) => [l, 'li']) : [[e, /^H\d/.test(e.nodeName) ? 'h' : 'p']])), used = new Set();
    const blocks = flat.map(([e, t]) => { let id = e.dataset.block; if (!id || used.has(id)) id = 'n' + Date.now() + n++; used.add(id); return { id, t, x: keepBold(e) }; }).filter((b) => b.x);
    const same = blocks.length === was.length && blocks.every((b, i) => b.x === was[i].x && b.t === was[i].t);
    if (!same && blocks.length) { const first = blocks.find((b) => { const o = was.find((w) => w.id === b.id); return !o || o.x !== b.x || o.t !== b.t; }); addVersion(`You edited “${(first ? first.x : blocks[0].x).replace(/\*\*/g, '').slice(0, 24).trim()}…”`, '', blocks); }
    document.activeElement.blur(); outputMode(null); if (!same) toast(`Saved as version ${D.versions[0].n}`);
  }
  function askChange() {
    const s = getSelection(), el = s && !s.isCollapsed && s.anchorNode && s.anchorNode.parentElement.closest('[data-block]'), blocks = docNow().blocks;
    const b = (el && blocks.find((x) => x.id === el.dataset.block)) || blocks.find((x) => /finance lead/i.test(x.x)) || blocks.find((x) => x.t !== 'h');
    const parts = b.x.match(/[^.?!]+[.?!]+/g) || [b.x];
    outputMode('ask', { target: b.id, quote: b.x.slice(0, 46).trim() + (b.x.length > 46 ? '…' : ''), better: /finance lead/i.test(b.x) ? F.OUT.better : parts.length > 1 ? parts[0].trim() : b.x.split(',')[0].replace(/[.]?$/, '.') });
  }
  async function sendChange() {
    document.activeElement.blur(); outputMode('writing'); const d = D; $('.out-dock', V.output).insertAdjacentHTML('beforebegin', '<p class="quiet-line">Rewriting the marked passage.</p>'); await wait(1500); if (D !== d || D.mode !== 'writing') return; pay(0.004); outputMode('change'); say('One change to check');
  }
  function keepChange() { const b = docNow().blocks, t = b.find((x) => x.id === D.target); addVersion(`Sonnet rewrote “${t.x.slice(0, 22).trim()}…”`, 'under $0.01', b.map((x) => (x.id === t.id ? Object.assign({}, x, { x: D.better }) : x))); haptic('tap', 'The change goes in as your finger lifts.'); outputMode(null); toast(`Saved as version ${D.versions[0].n}`); }

  const since = () => D.versions[Math.min(D.versions.length - 1, 2)];
  const openVersions = () => openSheet('Versions', F.versionsBody(docNow().n, D.versions), { foot: D.versions.length > 1 ? `<button class="btn" data-act="version-compare">See what changed since version ${since().n}</button>` : '' });

  /* ---------- B11. Report ---------- */
  const rep = {};
  function openReport(ctx, diff) { Object.assign(rep, { ctx, diff, reason: '' }); openSheet(diff ? 'Report these differences' : 'Report this answer', F.reportBody('')); }
  function reportStep() {
    const { ctx, diff } = rep, said = diff ? C.diff.topics.map((t) => `${t.q} ${t.positions.map((p) => `${p.w}: ${p.by.map((b) => MODELS[b.m].nick).join(', ')}`).join('. ')}.`).join(' ') : '';
    openSheet(diff ? 'Report these differences' : 'Report this answer', F.reportMore({ reason: rep.reason, you: ctx.turn.text, model: ctx.a.id, blocks: ctx.a.blocks, file: ctx.turn.kind !== 'short', live: 1, said: said && esc(said), label: diff && 'Differences shown' }), { foot: F.reportFoot(), full: 1 });
  }
  function reportSend() { openSheet(st.offline ? 'Report saved' : 'Report sent', F.reportThanks({ offline: st.offline }), { foot: rep.diff ? '<button class="btn" data-act="close-sheet">Done</button>' : F.reportThanksFoot() }); haptic('success', 'The report was sent.'); }

  /* ---------- A6. Search ---------- */
  const sr = { q: '', filters: [], recent: [...F.RECENT_SEARCHES], all: null };
  function openSearch() { Object.assign(sr, { q: '', filters: [], all: null }); renderSearch(); pushView('search', { fade: 1 }); $('.search-input', V.search).focus(); }
  function renderSearch() {
    V.search.innerHTML = `<h1 class="visually-hidden">Search</h1><div class="scroll"><div class="search"></div></div><div class="dock is-search">${F.searchFoot(Object.assign({ live: 1, os: os() }, sr))}</div><div class="foot-space"></div><div class="view-shade"></div>`; setKb(kbY.value || 0); paintSearch();
  }
  function paintSearch() {
    $('.search', V.search).innerHTML = F.searchBody(sr); $('.scroll', V.search).scrollTop = 0;
    $('.searchbox [data-act="search-clear"]', V.search).hidden = !sr.q; $$('.fchip', V.search).forEach((c) => { const on = sr.filters.includes(c.dataset.filter); if ((c.getAttribute('aria-pressed') === 'true') !== on) { const tmp = document.createElement('div'); tmp.innerHTML = F.fchip($('span', c).textContent, on, `data-filter="${c.dataset.filter}"`); c.replaceWith(tmp.firstChild); } });
    const n = $$('.hit', V.search).length; clearTimeout(sr.t); sr.t = setTimeout(() => { if (sr.q) say(n ? `${n} results` : 'Nothing found'); }, 500);
  }
  function openHit(d) {
    const q = sr.q.replace(/\b(in|has):\S*/g, '').trim(); if (q) sr.recent = [q, ...sr.recent.filter((r) => r !== q)].slice(0, 5);
    if (d.open === 'output') return openOutput(sampleDoc);
    if (d.open === 'source') return openSource(d.page, q);
    goThread(rowFor(d.open), d.k === 'thread' || !q ? null : { q, at: d.find });
  }

  /* ---------- A7. First run ---------- */
  const fr = { step: 'welcome', on: [], code: '', email: '', wrong: false };
  function startFirst() {
    closeOutside(); goHome(); Object.assign(st, { starter: true, allowance: 0, credit: 1, allowed: [], notify: null, temp: false }); T = newThread(); Object.assign(home, { cont: null, pinned: [], rows: [], edit: null }); V.home._file = V.thread._file = null; setMode('Auto');
    try { sessionStorage.removeItem('prism-draft-home'); } catch (_) {}
    Object.assign(fr, { step: 'welcome', on: [], code: '', email: '', wrong: false }); renderHome(); V.first.hidden = false; renderFirst(); st.stack = ['home', 'first']; V.first.style.zIndex = 2;
  }
  function renderFirst() {
    const c = { os: os() }, head = `<header class="bar">${iconBtn(os() === 'android' ? 'backAndroid' : 'back', 'Back', '', 'data-act="back"')}</header>`;
    const [top, body, foot] = {
      welcome: ['', F.first.welcome(c), F.first.welcomeFoot(c)],
      email: [head, F.first.email({ live: 1, value: fr.email }), '<button class="btn btn-main" data-act="first-email"><span>Continue</span></button>'],
      code: [head, F.first.code({ value: fr.code, wrong: fr.wrong, live: 1 }), ''],
      companies: ['', F.first.companies({ on: fr.on }), ''],
    }[fr.step];
    V.first.innerHTML = `${top}<div class="scroll"><div class="first-step">${body}</div></div>${foot ? `<div class="dock first-dock">${foot}</div>` : ''}<div class="foot-space"></div><div class="view-shade"></div>`;
    setKb(kbY.value || 0); P.drawStrands(V.first);
    if (fr.step === 'welcome') drawIn($$('.strands path', V.first), 700);
  }
  function firstTo(step) { closeSheet(true); $$('.bench-say').forEach((b) => { if (b.classList.contains('is-new')) b.textContent = ''; }); fr.step = step; renderFirst(); const s = $('.first-step', V.first); s.classList.add('fade-in'); if (step === 'email') $('input', V.first).focus(); else if (step === 'code') $('.code-input', V.first).focus(); else if (document.activeElement) document.activeElement.blur(); }
  function firstBack() { if (fr.step === 'code') return firstTo('email'); if (fr.step === 'email') { firstTo('welcome'); return signIn(); } if (fr.step === 'companies') return firstDone([]); }
  const signIn = () => openSheet('Sign in or create an account', F.first.signin({ os: os() }, { offline: st.offline }));
  /* Closing, going back and Not now all mean the same thing: nothing was allowed. */
  function firstDone(list) {
    st.allowed = list; closeSheet(true); st.stack = ['home']; renderHome(); V.home.hidden = false; say(list.length ? 'Allowed ' + list.map((c) => COMPANIES[c].name).join(', ') : 'No company was allowed');
    V.first.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 * st.slow, easing: 'ease-out' }).finished.then(() => { V.first.hidden = true; });
    if (!st.allowed.length) haptic('tap', 'Nothing was allowed, so nothing can be sent.');
  }
  function sample(k) {
    if (k === 'output') return openOutput(sampleDoc);
    const t = mainThread(), turn = t.turns[0]; T = t; st.sample = true;
    if (k === 'compare') turn.group = { ids: ['sonnet', 'sol', 'carbon'], states: { sonnet: 'done', sol: 'done', carbon: 'done' } };
    renderThread(); $('.scroll', V.thread).scrollTop = 0; pushView('thread'); if (k === 'compare') { settlePop(); reopen(turn); } else bench('Tap a small number to check the passage it came from.');
  }
  function systemAnswer(yes) {
    const s = $('.sysbox', root); if (!s) return; s.previousElementSibling.remove(); s.remove(); st.notify = yes;
    const box = $('.ask-notify', V.thread); if (box) { box.innerHTML = `<p class="quiet-line">${yes ? 'You’ll be told when an answer is ready.' : 'No notifications. New answers are marked with a dot on Home.'}</p>`; }
  }

  /* ---------- Outside Prism: the lock screen and another app. Drawn over the phone, closed from the bench. ---------- */
  const out = { kind: null };
  function outside(kind) {
    closeMenu(); closeSheet(true); if (document.activeElement) document.activeElement.blur(); out.kind = kind; const o = $('#outside'); o.hidden = false;
    if (kind === 'lock') {
      o.innerHTML = F.lockScreen({ os: os() }, []); const last = T.turns[T.turns.length - 1];
      const some = T.turns.length || home.cont; if (some && !T.live && !C.on) setTimeout(() => { if (out.kind === 'lock') arrived(last && last.waiting ? 'Not sent yet. Open Prism to send it.' : 'Your answer is ready'); }, 900 * st.slow);
      bench(!some ? 'Nothing has been asked yet, so nothing will arrive. Tap the screen to unlock.' : st.notify === false ? 'You said no to notifications, so nothing will arrive. Tap the screen to unlock.' : `Tap the notification to open it, or the screen to unlock.${st.notify ? '' : ' Shown as if you had allowed notifications.'}`);
    } else { sharePaint(!st.allowed.length ? 'setup' : left() < 0.02 ? 'low' : 'ready'); bench('The grey app is somebody else’s. Cancel goes back to Prism.'); }
  }
  function closeOutside() { const o = $('#outside'); if (o.hidden) return; o.hidden = true; o.innerHTML = ''; out.kind = null; }
  function sharePaint(state) { const o = $('#outside'); o.innerHTML = `${F.hostApp()}${F.shareSheet(state, { os: os() })}`; $$('button', o).forEach((b) => { const w = b.textContent.trim(); if (/Cancel|Open Prism/.test(w)) b.dataset.act = 'outside-close'; if (b.matches('.send')) { b.dataset.act = 'share-send'; b.disabled = state !== 'ready'; } if (/Add credit/.test(w)) b.dataset.what = 'Plans and credit'; }); }
  async function shareSend() {
    if (st.offline) { sharePaint('saved'); await wait(2600); if (out.kind === 'share') { closeOutside(); goHome(); } return; }
    sharePaint('uploading'); await wait(1500); if (out.kind !== 'share') return; sharePaint('sent'); pay(0.02); say('Sent');
    const r = { id: 's' + Date.now(), open: 'thread-shared', title: F.THREADS['thread-shared'].title, cls: 'is-unread', sub: 'New answer', time: 'Now' }; home.rows.unshift(r); await wait(2200); if (out.kind === 'share') { closeOutside(); goHome(); }
  }
  /* Something finished while the phone was locked. */
  function arrived(text) {
    if (out.kind !== 'lock' || st.notify === false) return; const p = $('.pushes', $('#outside')), tmp = document.createElement('div');
    tmp.innerHTML = F.noteCard([st.temp ? '' : esc((T.turns.length && T.title) || S.TITLE), text], 'now'); tmp.firstChild.classList.add('fade-in'); p.prepend(tmp.firstChild); haptic('success', 'A notification arrived.');
  }
  function openPush() {
    closeOutside(); if (view() === V.compare) return; if (!T.turns.length && home.cont) return goThread(home.cont);
    if (view() !== V.thread) { if (T.row) return goThread(T.row); renderThread(); pushView('thread'); } toTurn(T.turns.length - 1);
  }

  /* ---------- Typing in boxes other than the composer ---------- */
  root.addEventListener('input', (e) => {
    const t = e.target, find = t.dataset.find;
    if (find === 'model') { pk.q = t.value; if (!pk.open) pk.open = true; paintPicker(); }
    if (find === 'all') { sr.q = t.value; sr.all = null; paintSearch(); }
    if (find === 'source') { src.q = t.value; src.i = 1; paintSource(true); }
    if (t.dataset.first === 'email') fr.email = t.value;
    if (t.dataset.first === 'code') {
      fr.code = t.value = t.value.replace(/\D/g, '').slice(0, 6); fr.wrong = false;
      const cells = $$('.codebox i', V.first); cells.forEach((c, i) => { c.textContent = fr.code[i] || ''; c.classList.toggle('is-next', i === fr.code.length); }); $('.codebox', V.first).classList.remove('is-wrong'); $('.first .inline-error', V.first)?.remove();
      if (fr.code.length === 6) setTimeout(() => { if (fr.code === '000000') { fr.wrong = true; renderFirst(); fr.code = ''; $('.code-input', V.first).focus(); say('That code doesn’t match'); } else firstTo('companies'); }, 260 * st.slow);
    }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset.first === 'email') { e.preventDefault(); firstTo('code'); }
    if (D && D.mode === 'edit' && (e.metaKey || e.ctrlKey) && e.key === 'b') { e.preventDefault(); document.execCommand('bold'); }
  });

  /* ---------- Taps ---------- */
  function menuPick(menu) {
    const k = menu.dataset.menu, open = st.menu, { row, you, ctx } = open, done = (w) => { menu.innerHTML = `<span>${w}</span>${icon('check', 'small')}`; say(w); setTimeout(() => { if (st.menu === open) closeMenu(); }, 700); };
    if (k === 'copy-you') { try { navigator.clipboard?.writeText($('p', you).textContent).catch(() => {}); } catch (_) {} return done('Copied'); }
    closeMenu();
    switch (k) {
      case 'pin': return homeDo([row], home.pinned.some((r) => r.id === row) ? 'Unpin' : 'Pin');
      case 'archive': return homeDo([row], 'Archive');
      case 'delete': return homeDo([row], 'Delete');
      case 'move': st.moving = [row]; return openSheet('Move thread to', S.home.moveBody());
      case 'edit-you': { const box = you.closest('[data-turn]'); return box ? startEditMessage(+box.dataset.turn) : bench('In this prototype you can edit messages you sent yourself.'); }
      case 'edit-message': return ctx.canned ? bench('In this prototype you can edit messages you sent yourself.') : startEditMessage(ctx.i);
      case 'retry': if (ctx.canned) return bench('This thread is a picture of an older one. Try it on the pricing question.'); if (ctx.compare) return bench('Retry inside a comparison comes in a later pass.'); return askAgain(ctx.i, ctx.a.kind === 'combined' ? Object.assign({}, ctx.a) : makeAns(ctx.a.id, ctx.turn.kind, ctx.a.why, { text: ctx.turn.text }));
      case 'retry-with': return openPicker('retry', ctx);
      case 'branch': if (ctx.canned || ctx.compare) return bench('Branching works on messages you sent yourself.'); if (ctx.i === T.turns.length - 1) return toast('This is the latest answer. Reply to carry on from it.'); T.branching = ctx.i; syncComposer(V.thread); return field(V.thread).focus();
      case 'output': return saveOutput(ctx);
      case 'report': return openReport(ctx);
      case 'out-versions-menu': return openVersions();
      case 'share': return bench('Share opens the phone’s own share sheet.');
      case 'thread-delete': case 'thread-archive': { const r = T.row; if (!r) return notYet(); popView(0, 0); return void setTimeout(() => homeDo([r.id], k === 'thread-delete' ? 'Delete' : 'Archive'), reduce() ? 0 : 380 * st.slow); }
      default: return notYet($('span', menu)?.textContent);
    }
  }
  const ROW_MENU = (pinned) => [['Rename', 'draft'], ['Move to project', 'folder', 'move'], [pinned ? 'Unpin' : 'Pin', 'pin', 'pin'], ['Archive', 'archive', 'archive'], '-', ['Delete', 'trash', 'delete', 'class="is-danger"']];
  function rowMenu(row) { const id = row.dataset.open; openMenu(row, ROW_MENU(home.pinned.some((r) => r.id === id)), true); st.menu.row = id; }

  root.addEventListener('click', (e) => {
    const t = e.target;
    const menu = t.closest('[data-menu]'); if (menu) return menuPick(menu);
    const is = (sel) => t.closest(sel);
    let x;
    if ((x = is('.push'))) return openPush();
    if (is('.lock')) return closeOutside();
    if ((x = is('.cite'))) {
      if (x.dataset.cite) return peekSource(x);
      const ids = ctxOf(x).a.ids, from = x.dataset.from.split(',').map((i) => ids[i]), turn = ctxOf(x).turn;
      now = { turn }; return openSheet(`From ${from.length === 1 ? 'one answer' : WORDS[from.length] + ' answers'}`, from.map((id) => `<button class="option" data-from-model="${id}"><span><strong>${MODELS[id].name}</strong><small>${F.plain(blocksFor(id, 'file')[0].x)}</small></span>${icon('right', 'small')}</button>`).join(''));
    }
    if ((x = is('[data-from-model]'))) return reopen(now.turn, x.dataset.fromModel);
    if ((x = is('.filechip'))) return /interviews/.test(x.textContent) ? openSource(4) : notYet('Opening this file');
    /* Picker */
    if ((x = is('[data-star]'))) { const id = x.dataset.star; st.fav = st.fav.includes(id) ? st.fav.filter((f) => f !== id) : st.fav.concat(id); haptic('tap', 'Favourite changed.'); paintPicker(); return void $(`[data-star="${id}"]`, root)?.focus({ preventScroll: true }); }
    if ((x = is('[data-model-id]'))) return pickModel(x.dataset.modelId);
    if ((x = is('[data-mode]'))) { setMode(x.dataset.mode); haptic('tap', 'A mode was chosen.'); closeSheet(); return syncNotes(); }
    if ((x = is('[data-allow]'))) { st.allowed = st.allowed.concat(x.dataset.allow); say(COMPANIES[x.dataset.allow].name + ' allowed'); closeSheet(true); return pickModel(pk.want, true); }
    if ((x = is('[data-filter]'))) { const o = x.closest('#search') ? sr : pk, k = x.dataset.filter; o.filters = o.filters.includes(k) ? o.filters.filter((f) => f !== k) : o.filters.concat(k); return o === sr ? paintSearch() : paintPicker(); }
    /* Search */
    if ((x = is('[data-hit]'))) return openHit(F.LIB[+x.dataset.hit]);
    if ((x = is('[data-recent]'))) { const f = $('.search-input', V.search); sr.q = f.value = x.dataset.recent; return paintSearch(); }
    if ((x = is('[data-more-hits]'))) { sr.all = x.dataset.moreHits; return paintSearch(); }
    /* Home */
    if ((x = is('[data-row]'))) { const id = $('.row', x.closest('.swipe')).dataset.open; return homeDo([id], x.dataset.row === 'archive' ? 'Archive' : home.pinned.some((r) => r.id === id) ? 'Unpin' : 'Pin'); }
    if ((x = is('[data-move]'))) { const ids = st.moving; closeSheet(); return homeDo(ids, 'Move', x.dataset.move); }
    if ((x = is('[data-task]'))) { const k = x.dataset.task; if (k === 'letter') { const f = field(V.home); f.value = LETTER; syncComposer(V.home); return f.focus(); } return fillSample(k === 'compare' ? ['sonnet', 'sol', 'carbon'].filter((id) => st.allowed.includes(MODELS[id].co)).slice(0, 4) : 'Auto'); }
    if ((x = is('[data-sample]'))) return sample(x.dataset.sample);
    if ((x = is('#home .row'))) {
      const id = x.dataset.open;
      if (home.edit) { if (home.edit.has(id)) home.edit.delete(id); else home.edit.add(id); haptic('tick', 'Ticking a thread.'); renderHome(); return void $(`.row[data-open="${id}"]`, V.home)?.focus({ preventScroll: true }); }
      return goThread(rowBy(id));
    }
    if (is('.project')) return notYet('Projects');
    /* First run */
    if ((x = is('[data-company]'))) { const c = x.dataset.company; fr.on = F.FIRST.filter((k) => (k === c ? !fr.on.includes(c) : fr.on.includes(k))); x.setAttribute('aria-checked', fr.on.includes(c)); haptic('tick', 'A switch moved.'); $('[data-act="first-allow"] span', V.first).textContent = F.allowLabel(fr.on); return; }
    /* What the model saw */
    if ((x = is('[data-leave]'))) { const id = x.dataset.leave; now.out = now.out.includes(id) ? now.out.filter((k) => k !== id) : now.out.concat(id); st.sheet.fill(F.sawBody(now.saw, now.out), F.sawFoot(now.saw, now.out)); return void $(`[data-leave="${id}"]`, root)?.focus({ preventScroll: true }); }
    /* Source and output */
    if ((x = is('[data-page-to]'))) { src.page = +x.dataset.pageTo; return paintSource(false, true); }
    if ((x = is('[data-version]'))) { const n = +x.dataset.version; closeSheet(); return outputMode(null, { look: n === D.versions[0].n ? null : n }); }
    if ((x = is('[data-reason]'))) { rep.reason = x.dataset.reason; return reportStep(); }
    /* Compare */
    if ((x = is('.quote'))) return x.closest('#first') ? null : openPassage(x.dataset.model, x.dataset.topic);
    if ((x = is('.opener-btn')) && x.dataset.model) return showAnswer(x.dataset.model);
    if ((x = is('.rail-item'))) { const id = x.dataset.model; if (id === C.view) return; haptic('tick', 'Moving between answers.'); if (id === 'diff') return C.topic ? closePassage() : showDiff(); return showAnswer(id, C.topic); }
    if (is('.rail-pick')) return openSheet('Show', ['diff', ...order].map((id) => `<button class="option" data-show="${id}"><span><strong>${id === 'diff' ? 'Differences' : MODELS[id].name}</strong><small>${id === 'diff' ? (C.diffState === 'ready' ? `${C.diff.topics.length} topics` : C.diffState === 'agree' ? 'They agree' : 'Not ready yet') : { done: `${MODELS[id].time}, ${C.set[id].cost}`, writing: 'Writing', waiting: 'Waiting', failed: 'Failed' }[C.set[id].state]}</small></span></button>`).join(''));
    if ((x = is('[data-show]'))) { closeSheet(); return x.dataset.show === 'diff' ? showDiff() : showAnswer(x.dataset.show); }
    const act = is('[data-act]'); if (!act) return;
    const v = act.closest('.view') || view();
    switch (act.dataset.act) {
      case 'back': return back(true);
      case 'go-home': return goHome();
      case 'close-sheet': return closeSheet();
      case 'outside-close': { const set = out.kind === 'share' && /Open Prism/.test(act.textContent); closeOutside(); if (set) { goHome(); startCompanies(); } return; }
      case 'share-send': return shareSend();
      case 'send': return send(v);
      case 'stop': return stop();
      case 'continue': { const i = +act.closest('[data-turn]').dataset.turn, tn = T.turns[i], a = tn.ans; if (i !== T.turns.length - 1) return bench('Only the newest answer can carry on.'); return answer(tn, a, { from: a.part }); }
      case 'ask-again': { const tn = T.turns[+act.closest('[data-turn]').dataset.turn]; tn.empty = false; renderThread(); toTurn(T.turns.length - 1); return begin(tn); }
      case 'unhide': { T.turns[+act.closest('[data-turn]').dataset.turn].hidden = false; return renderThread(); }
      case 'compare': return compareFrom(ctxOf(act));
      case 'receipt': return openReceipt(ctxOf(act));
      case 'saw': return openSaw(now);
      case 'saw-retry': return sawRetry();
      case 'retry-with': return openPicker('retry', now);
      case 'mode': return openPicker('mode');
      case 'all-models': { const s = st.sheet; pk.open = true; paintPicker(); haptic('tap', 'The sheet opened to full height.'); return s.go(0); }
      case 'several': pk.several = !pk.several; pk.set = pk.several ? (MODELS[pk.mode] ? [pk.mode] : ['sonnet', 'sol'].filter((id) => st.allowed.includes(MODELS[id].co))) : []; return paintPicker();
      case 'several-done': return severalDone();
      case 'filters-clear': if (v === V.search && !st.sheet) { sr.filters = []; sr.q = sr.q.replace(/\b(in|has):\S*\s*/g, ''); $('.search-input', V.search).value = sr.q; return paintSearch(); } pk.filters = []; return paintPicker();
      case 'search-clear': { const f = $('input', act.closest('.searchbox')); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); return f.focus(); }
      case 'search': return openSearch();
      case 'find-prev': return stepFind(-1);
      case 'find-next': return stepFind(1);
      case 'find-close': if (v === V.source) { src.q = ''; $('.search-input', V.source).value = ''; return paintSource(); } $('.findbar', V.thread)?.remove(); $$('mark.found', V.thread).forEach((m) => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); }); T.find = null; return;
      case 'open-source': return openSource(+act.dataset.page);
      case 'start-compare': return severalDone();
      case 'keep': return keep();
      case 'combine': return combine();
      case 'untopic': return closePassage();
      case 'diff-now': return makeDiff();
      case 'add-late': return makeDiff();
      case 'again': { const id = act.dataset.model; C.set[id].state = 'waiting'; if (C.view === id) C.selected = id; paintAnswer(id); paintDock(); if (C.diffState === 'alone') C.diffState = 'none'; return run(id, 300, 17); }
      case 'report-diff': return openReport({ turn: C.turn, a: makeAns(C.selected, C.turn.kind, '') }, true);
      case 'differences': { const c = ctxOf(act); return c.turn.group ? reopen(c.turn) : bench('This thread is a picture of an older one.'); }
      case 'branch-switch': return switchBranch(+act.closest('[data-turn]').dataset.turn);
      case 'reply': { const i = T.turns.indexOf(C.turn), id = C.selected; setKept(id); T.replying = id; if (i < T.turns.length - 1) T.branching = i; st.stack = st.stack.filter((n) => n !== 'compare'); V.compare.hidden = true; V.thread.hidden = false; renderThread(); const sc = $('.scroll', V.thread), a = $(`[data-turn="${i}"] .answer`, sc); sc.scrollTop = Math.max(0, a.parentElement.offsetTop + a.offsetTop - 70); P.drawStrands(V.thread); return field(V.thread).focus(); }
      case 'edit-cancel': return stopEditMessage();
      case 'branch-cancel': T.branching = null; return syncComposer(V.thread);
      case 'use-fast': setMode('Fast'); return syncNotes();
      case 'edit-list': return startEdit();
      case 'edit-done': home.edit = null; return renderHome();
      case 'edit-all': { const all = allRows(); home.edit = home.edit.size === all.length ? new Set() : new Set(all.map((r) => r.id)); return renderHome(); }
      case 'edit-do': { const ids = [...home.edit], w = act.textContent.trim(); if (w === 'Move') { st.moving = ids; return openSheet(`Move ${ids.length} thread${ids.length === 1 ? '' : 's'} to`, S.home.moveBody()); } return homeDo(ids, w); }
      case 'add': return v === V.output ? notYet('Adding a file to a change') : openSheet('Add', [['camera', 'Camera'], ['photo', 'Photos'], ['file', 'Files'], ['source', 'Sources in Pricing research']].map(([i, n]) => `<button class="option" data-act="${i === 'file' || i === 'source' ? 'attach' : 'none'}" data-what="${n}">${icon(i)}<span><strong>${n}</strong></span></button>`).join(''));
      case 'attach': return attach();
      case 'unfile': v._file = null; return syncComposer(v);
      case 'estimate': draft.max = !draft.max; return syncComposer(v);
      case 'expand': return toggleFull(act.closest('.dock'));
      case 'dictate': return dictate(act);
      case 'dict-done': return dict && dict(true);
      case 'dict-cancel': return dict && dict(false);
      case 'temp': st.temp = !st.temp; act.setAttribute('aria-checked', st.temp); field(V.home).placeholder = st.temp ? 'Ask without saving' : 'Ask anything'; return syncNotes();
      case 'account': return openSheet('Account', S.home.account({ left: st.allowance, credit: st.credit, starter: st.starter }));
      case 'copy': { const b = act, old = b.innerHTML; b.innerHTML = icon('check'); b.classList.add('copied', 'fade-in'); b.setAttribute('aria-label', 'Copied'); say('Copied'); return void setTimeout(() => { b.innerHTML = old; b.classList.remove('copied', 'fade-in'); b.setAttribute('aria-label', 'Copy answer'); }, 1400); }
      case 'thread-menu': return view() === V.thread ? openMenu(act, [['Rename', 'draft'], ['Move to project', 'folder'], ['Pin', 'pin'], ['Archive', 'archive', 'thread-archive'], ['Export', 'share'], '-', ['Delete', 'trash', 'thread-delete', 'class="is-danger"']], true) : notYet('This menu');
      case 'answer-menu': { const c = ctxOf(act); openMenu(act, c.compare ? [['Save as output', 'output', 'output'], ['Share', 'share', 'share'], '-', ['Report this answer', 'report', 'report']] : [['Retry', 'retry', 'retry'], ['Ask another model', 'compare', 'retry-with'], ['Edit your message', 'draft', 'edit-message'], ['Branch from here', 'branch', 'branch'], ['Save as output', 'output', 'output'], ['Share', 'share', 'share'], '-', ['Report this answer', 'report', 'report']]); st.menu.ctx = c; return; }
      case 'latest': { const sc = $('.scroll', V.thread), a = $('.turn-last .answer', sc), from = sc.scrollTop, to = Math.min(sc.scrollHeight - sc.clientHeight, a.parentElement.offsetTop + a.offsetTop + a.offsetHeight - sc.clientHeight + 16); return void spring({ from, to, response: 0.4, update: (y) => { sc.scrollTop = y; } }); }
      case 'first-signin': return signIn();
      case 'first-way': return act.dataset.way === 'email' ? firstTo('email') : (bench(`${act.dataset.way} shows its own sign-in here.`), firstTo('companies'));
      case 'first-email': if (!fr.email) { fr.email = 'm@example.com'; } firstTo('code'); return bench('Any six digits work. 000000 shows a wrong code.');
      case 'first-resend': return bench('A new code would be on its way.');
      case 'first-details': return openSheet('How each company treats your messages', F.first.details(), { full: 1 });
      case 'first-allow': return firstDone(fr.on.length ? fr.on : [...F.FIRST]);
      case 'first-no': return firstDone([]);
      case 'first-companies': return startCompanies();
      case 'notify-yes': root.insertAdjacentHTML('beforeend', F.systemAsk({ os: os() })); return void $('.sysbox button', root).focus();
      case 'notify-no': st.notify = false; return $('.ask-notify', V.thread)?.remove();
      case 'sys-yes': return systemAnswer(true);
      case 'sys-no': return systemAnswer(false);
      case 'report-back': return openReport(rep.ctx, rep.diff);
      case 'report-send': return reportSend();
      case 'report-hide': { closeSheet(); const c = rep.ctx; if (c.canned || c.compare) return bench('Hiding works on answers in your own thread.'); c.turn.hidden = true; const y = $('.scroll', V.thread).scrollTop; renderThread(); $('.scroll', V.thread).scrollTop = y; return; }
      case 'out-edit': return outputMode('edit', { look: null });
      case 'out-done': return doneEditing();
      case 'out-ask': return askChange();
      case 'ask-cancel': document.activeElement.blur(); return outputMode(null);
      case 'change-send': return sendChange();
      case 'change-keep': return keepChange();
      case 'change-undo': outputMode(null); return toast('Put back. Nothing changed.');
      case 'out-versions': return openVersions();
      case 'version-compare': closeSheet(); return outputMode('diff', { from: since().n, step: -1 });
      case 'version-restore': { const n = D.mode === 'diff' ? D.from : D.look, o = D.versions.find((x) => x.n === n); addVersion(`Went back to version ${n}`, '', o.blocks); outputMode(null); return toast(`Version ${n} is back, saved as version ${D.versions[0].n}`); }
      case 'version-done': return outputMode(null);
      case 'change-prev': case 'change-next': { const list = $$('ins, del', V.output).filter((e, i, all) => !i || e.parentElement !== all[i - 1].parentElement); D.step = ((D.step || 0) + (act.dataset.act === 'change-next' ? 1 : -1) + list.length) % list.length; const sc = $('.scroll', V.output); sc.scrollTop += (list[D.step].getBoundingClientRect().top - sc.getBoundingClientRect().top) / scale() - sc.clientHeight * 0.3; return; }
      case 'out-share': return openSheet('Share or export', F.shareBody());
      case 'out-copy': { const txt = docNow().blocks.map((b) => (b.t === 'li' ? '- ' : '') + b.x).join('\n\n'); try { navigator.clipboard?.writeText(txt).catch(() => {}); } catch (_) {} closeSheet(); return toast('Copied'); }
      case 'out-menu': return openMenu(act, [['Versions', 'versions', 'out-versions-menu'], ['Rename', 'draft'], ['Move to project', 'folder'], '-', ['Delete', 'trash', '', 'class="is-danger"']], true);
      case 'fmt-undo': return void document.execCommand('undo');
      case 'fmt-bold': return void document.execCommand('bold');
      case 'fmt-heading': { const b = getSelection().anchorNode?.parentElement?.closest('h2'); return void document.execCommand('formatBlock', false, b ? 'p' : 'h2'); }
      case 'fmt-list': return void document.execCommand('insertUnorderedList');
      default: return notYet(act.dataset.what || act.textContent.trim().slice(0, 40));
    }
  });
  function startCompanies() { Object.assign(fr, { step: 'companies', on: [] }); V.first.hidden = false; renderFirst(); V.first.style.zIndex = 5; if (view() !== V.first) st.stack.push('first'); $('.first-step', V.first).classList.add('fade-in'); }

  addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); if (!tray.hidden) return setTray(false); back(); } });

  renderHome(); applySettings();
  if (new URLSearchParams(location.search).has('first')) startFirst();
  document.fonts.ready.then(() => P.drawStrands(root));
  window.Proto = { st, home, get T() { return T; }, C, back, left, control, draft };
})();
