/* Every phone screen in the second batch. Same shape as screens.js, added in front of the first batch. */
(function () {
  'use strict';
  const P = window.Prism, S = window.Screens, F = window.Flows;
  const { icon, iconBtn, btn, note, composer, header, message, prose, ANSWERS, USER_TEXT } = P;
  const { phone, dock, sheet, th, ask, foot, WHY, TITLE } = S, H = S.home;

  const under = (c) => `<div class="thread">${ask}<article class="answer">${prose(ANSWERS.sonnet)}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`;
  const overThread = (over, c) => th({ body: under, c: c || {}, over });
  const overHome = (over) => phone({ head: H.bar(), body: `<div class="home">${H.cont}${H.pinned}${H.projects}${H.recent()}</div>`, dock: dock(composer({}) + H.reach()), over });

  /* ---------- A5 ---------- */
  const pick = (o, extra) => (c) => sheet('Answer with', F.pickerBody(o), F.pickerFoot(o) || '', Object.assign({ tall: !!o.open, keys: o.caret ? c.os : '' }, extra));
  const picker = [
    { id: 'picker', name: 'Model picker, half height', note: 'Most people stop here. Choosing a row closes the sheet.', r: overHome(pick({})) },
    { id: 'picker-all', name: 'Pulled up, or All models tapped', note: 'The same sheet, taller. The four modes stay at the top and the models follow. The search box sits at the bottom, next to the thumb.', r: overHome(pick({ open: 1, mode: 'sonnet' }, { at: '.picker-several' })) },
    { id: 'picker-search', name: 'Finding a model', note: 'Names, companies and tasks all match. The list changes with every letter.', r: overHome(pick({ open: 1, q: 'careful', caret: 1 })) },
    { id: 'picker-filter', name: 'Filtered', note: 'Two filters on. Each one narrows the list.', r: overHome(pick({ open: 1, filters: ['pdfs', 'private'] })) },
    { id: 'picker-none', name: 'Nothing matches', note: '', r: overHome(pick({ open: 1, q: 'llama', caret: 1 })) },
    { id: 'picker-several', name: 'Comparing several', note: 'The button adds up the price for this message, not a typical one.', r: overThread(pick({ open: 1, several: 1, exact: 1, set: ['sonnet', 'sol', 'carbon'] })) },
    { id: 'picker-four', name: 'Four chosen, and one model down', note: 'Four is the limit, so the rest can’t be ticked. A model that isn’t answering says so before you choose it.', r: overThread(pick({ open: 1, several: 1, exact: 1, set: ['sonnet', 'sol', 'carbon', 'haiku'], down: ['luna'] })) },
    { id: 'picker-company', name: 'A company you haven’t allowed', note: 'Asked once, when you choose it. Closing this isn’t a yes.', r: overHome(sheet('Use Mistral?', F.askCompany('mistral', 'mistral'))) },
  ];

  /* ---------- A6 ---------- */
  /* No top bar: the way out sits beside the box, so results get the height and the thumb gets every control. */
  const searchHead = () => '<h1 class="visually-hidden">Search</h1>';
  const searching = (o) => phone({ head: searchHead, body: `<div class="search">${F.searchBody(o)}</div>`, dock: (c) => dock(F.searchFoot(Object.assign({ caret: 1, os: c.os }, o)), 'is-search'), keys: 1 });
  const landed = (c) => `<div class="thread">${ask}<article class="answer">${prose(ANSWERS.sonnet).replace('Three finance leads said', 'Three <mark class="is-here">finance lead</mark>s said')}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`;
  const search = [
    { id: 'search', name: 'Search, before typing', note: 'The box, the filters and the latest searches sit just above the keyboard, so one thumb reaches all of them.', r: searching({}) },
    { id: 'search-results', name: 'Results', note: 'The matching sentence comes first, then where it is. Results change with every letter.', r: searching({ q: 'finance lead' }) },
    { id: 'search-filter', name: 'Filtered', note: '', r: searching({ q: 'month', filters: ['project', 'file'] }) },
    { id: 'search-none', name: 'Nothing found', note: '', r: searching({ q: 'tariff model' }) },
    { id: 'search-none-filter', name: 'Nothing found with filters on', note: 'The way out is a button, because the filter is often the reason.', r: searching({ q: 'overlap', filters: ['project'] }) },
    { id: 'search-partial', name: 'New phone, still copying', note: 'The only loading Search ever shows. Results so far are usable.', r: searching({ q: 'month', partial: 'Older threads are still being copied to this phone. These results go back to 1 October.' }) },
    { id: 'search-landed', name: 'Landing on the passage', note: 'The thread opens at the match. The bar counts matches in this thread and steps between them.', r: th({ body: landed, dock: dock(F.findBar({ q: 'finance lead', i: 1, n: 2 }) + composer({ placeholder: 'Reply' })) }) },
  ];

  /* ---------- A7 ---------- */
  const firstBar = (c, label) => `<header class="bar">${iconBtn(c.os === 'android' ? 'backAndroid' : 'back', label || 'Back', '', 'data-act="back"')}</header>`;
  const sheetWelcome = (over) => phone({ body: F.first.welcome, dock: (c) => `<div class="dock first-dock">${F.first.welcomeFoot(c)}</div>`, over });
  const firstHome = (o) => phone(Object.assign({ head: H.bar('$1.00'), body: F.first.noHome() }, o));
  const opus = (c) => `<div class="thread">${message(USER_TEXT, { file: S.FILE })}<article class="answer">${prose(ANSWERS.opus)}${foot(c, 'opus', 'You chose Deep', '$0.15')}</article>${F.first.notifyAsk(31)}</div>`;
  const firstRun = [
    { id: 'first-welcome', name: 'Welcome', note: 'One sentence and a way in. The drawing is real: three answers, two positions.', r: sheetWelcome() },
    { id: 'first-signin', name: 'Sign in', note: 'The age and terms line sits under the buttons, not behind them. In the app these are Apple’s and Google’s own buttons.', r: sheetWelcome((c) => sheet('Sign in or create an account', F.first.signin(c))) },
    { id: 'first-signin-offline', name: 'Sign in, offline', note: '', r: sheetWelcome((c) => sheet('Sign in or create an account', F.first.signin(c, { offline: 1 }))) },
    { id: 'first-code', name: 'Email code', note: 'Filled in by the keyboard when the phone offers it. The sixth digit continues by itself.', r: phone({ head: (c) => firstBar(c), body: F.first.code({ value: '4170' }), keys: 1 }) },
    { id: 'first-code-wrong', name: 'Wrong code', note: '', r: phone({ head: (c) => firstBar(c), body: F.first.code({ value: '417025', wrong: 1 }), keys: 1 }) },
    { id: 'first-ai', name: 'Permission for AI companies', star: 1, note: 'Every company by name, every switch off. The button says exactly what a tap agrees to. On a small phone or with large text both buttons come after what is sent, never sent and training, so nobody can agree before passing them. Swiping away or going back counts as Not now.', r: phone({ body: F.first.companies() }) },
    { id: 'first-ai-one', name: 'Allowing only one', note: 'The button names what you chose. Each company is recorded by itself.', r: phone({ body: F.first.companies({ on: ['anthropic'] }) }) },
    { id: 'first-ai-details', name: 'The details, one tap away', note: 'Times and terms come from each contract. The ones shown are samples.', r: phone({ body: F.first.companies(), over: sheet('How each company treats your messages', F.first.details(), '', { tall: 1 }) }) },
    { id: 'first-ai-no', name: 'After Not now', note: 'Prism still opens. There is something to read, a draft can be written, and nobody is asked again until they try to send.', r: firstHome({ dock: dock(composer({ note: F.first.noNote() })) }) },
    { id: 'first-home', name: 'Home, ready to type', note: 'Starter credit sits where the balance always will.', r: S.groups.find((g) => g.id === 'home').items.find((s) => s.id === 'home-empty').r },
    { id: 'first-notify', name: 'Asking about notifications', note: 'Only after an answer long enough to leave. It sits under the answer and never covers it.', r: th({ at: 'end', body: opus, c: {} }) },
    { id: 'first-notify-system', name: 'The phone’s own question', note: 'Shown only after Notify me, so a no there is rare. If refused, the unread dot in Home does the same job.', r: th({ at: 'end', body: opus, c: {}, over: F.systemAsk }) },
    { id: 'first-spent', name: 'Starter credit used up', note: '', r: phone({ head: H.bar('$0.00'), body: `<div class="home">${H.recent({ rows: [{ title: TITLE, sub: 'Pricing research', time: '09:37' }] })}</div>`, dock: dock(composer({ text: 'What should the cap be?', send: 'off', note: F.first.spent() })) }) },
  ];

  /* ---------- B1, B2 ---------- */
  const details = [
    { id: 'receipt', name: 'Receipt', note: 'Opened from the line under an answer. What you were told, what you paid and what’s left sit together.', r: overThread(sheet('Receipt', F.receiptBody('plain'), F.receiptFoot())) },
    { id: 'receipt-combined', name: 'Receipt for a combined answer', note: '', r: overThread(sheet('Receipt', F.receiptBody('combined'), F.receiptFoot())) },
    { id: 'receipt-fallback', name: 'Another model stepped in', note: '', r: overThread(sheet('Receipt', F.receiptBody('fallback'), F.receiptFoot())) },
    { id: 'receipt-key', name: 'Paid with your own key', note: '', r: overThread(sheet('Receipt', F.receiptBody('key'), F.receiptFoot())) },
    { id: 'saw', name: 'What the model saw', note: 'In the order it read them, each with its share. The line under each row is that share.', r: overThread(sheet('What Sonnet 5.5 saw', F.sawBody('first'), F.sawFoot('first'))) },
    { id: 'saw-later', name: 'A long thread, with older messages shortened', note: 'Said at the top, before the list.', r: overThread(sheet('What Sonnet 5.5 saw', F.sawBody('later'), F.sawFoot('later'))) },
    { id: 'saw-without', name: 'Leaving something out', note: 'Nothing is deleted. The next answer simply doesn’t get it.', r: overThread(sheet('What Sonnet 5.5 saw', F.sawBody('later', ['pdf']), F.sawFoot('later', ['pdf']))) },
  ];

  /* ---------- B8 ---------- */
  const srcHead = (c, sub) => `<header class="bar">${iconBtn(c.os === 'android' ? 'backAndroid' : 'back', 'Back to the thread', '', 'data-act="back"')}<span class="as-heading" role="heading" aria-level="1"><span class="bar-title"><strong>interviews.pdf</strong><span>${sub || '22 pages, added by you'}</span></span></span><button class="text-btn" data-act="none">${icon('external', 'small')}<span>Original</span></button></header>`;
  const source = [
    { id: 'source', name: 'Source', note: 'The page as text, opened at the passage the answer quotes. The chips jump between the passages it used.', r: phone({ head: srcHead, body: F.sourceBody(), dock: dock(F.sourceDock(), 'is-search') }) },
    { id: 'source-search', name: 'Searching inside it', note: '', r: phone({ head: srcHead, body: F.sourceBody({ q: 'month', i: 2 }), dock: dock(F.sourceDock({ q: 'month', i: 2, caret: 1 }), 'is-search'), keys: 1 }) },
    { id: 'source-none', name: 'Nothing inside matches', note: '', r: phone({ head: srcHead, body: F.sourceBody({ q: 'refund' }), dock: dock(F.sourceDock({ q: 'refund', caret: 1 }), 'is-search'), keys: 1 }) },
    { id: 'source-gone', name: 'The file was deleted', note: 'The quoted words stay with the answer, so it can still be checked.', r: phone({ head: (c) => srcHead(c, 'Deleted 14 December').replace(/<button class="text-btn"[\s\S]*?<\/button>/, ''), body: `<div class="pages"><p class="notice is-flush">You deleted this file on 14 December. Prism keeps only the passages your answers quote.</p>${F.PAGES.map((p) => `<section class="page"><p class="page-n">Page ${p.n}</p><p>${p.x[0].match(/\[\[(.*?)\]\]/)[1].replace(/^/, '<mark class="is-cited">')}</mark></p></section>`).join('')}</div>` }) },
  ];

  /* ---------- B3 ---------- */
  const outHead = (c, sub, title) => `<header class="bar">${iconBtn(c.os === 'android' ? 'backAndroid' : 'back', 'Back', '', 'data-act="back"')}<span class="as-heading" role="heading" aria-level="1"><span class="bar-title"><strong>${title || F.OUT.title}</strong><span>${sub || 'Version 4, saved 09:40'}</span></span></span>${iconBtn(c.os === 'android' ? 'moreAndroid' : 'more', 'Output menu', '', 'data-act="out-menu"')}</header>`;
  const out = (o) => phone(Object.assign({ head: (c) => outHead(c, o.sub), body: F.outputBody(o), dock: dock(F.outputDock()) }, o));
  const output = [
    { id: 'output', name: 'Output, reading', note: 'A document, not a message. It opens with the thing you most often do next: ask for a change.', r: out({}) },
    { id: 'output-edit', name: 'Editing', note: 'It saves as you type. A new version is made when you press Done.', r: out({ edit: 0, caretAt: 'a', sub: 'Saving as you type', dock: dock(F.outputTools(), 'is-tools'), keys: 1 }) },
    { id: 'output-select', name: 'Text selected', note: 'Ask for a change joins the phone’s own text menu.', r: out({ select: 'e', over: (c) => `<div class="menu text-menu" style="top:43%"><button><span>Copy</span></button><button><span>Ask for a change</span></button>${c.os === 'android' ? `<button aria-label="More">${icon('moreAndroid', 'small')}</button>` : '<button><span>Look up</span></button>'}</div>` }) },
    { id: 'output-ask', name: 'Asking for a change', note: 'Only the marked passage will be rewritten.', r: out({ at: '140', select: 'e', dock: dock(F.outputAsk({ text: F.OUT.ask })), keys: 1 }) },
    { id: 'output-change', name: 'The change, before you take it', note: 'Old and new together, marked by a line through and a line under, not by colour.', r: out({ at: '190', change: 'e', sub: 'One change to check' }) },
    { id: 'output-versions', name: 'Versions', note: 'Each one says what changed, who changed it and what it cost.', r: out({ over: sheet('Versions', F.versionsBody(4), '<button class="btn" data-act="version-compare">See what changed since version 2</button>') }) },
    { id: 'output-diff', name: 'What changed', note: '', r: phone({ head: (c) => outHead(c, 'Comparing versions'), body: F.versionDiff(), dock: dock(F.versionBar()) }) },
    { id: 'output-share', name: 'Share or export', note: 'Send with another app opens the phone’s own share sheet.', r: out({ over: sheet('Share or export', F.shareBody()) }) },
  ];

  /* ---------- B9 ---------- */
  const share = [['ready', 'Ready', 'The file is already there. Type, then Send.'], ['uploading', 'Sending', 'It never says Sent until Prism’s server has it.'], ['sent', 'Sent', 'Closes by itself after a moment.'], ['saved', 'Offline', ''], ['low', 'Low balance', ''], ['failed', 'Upload failed', ''], ['setup', 'Signed out, or no company allowed', '']]
    .map(([k, name, n]) => ({ id: 'share-' + k, name, note: n, r: (c) => `${F.hostApp()}${F.shareSheet(k, c)}${k === 'ready' ? P.keyboard(c.os).replace('class="keyboard', 'class="keyboard is-over') : ''}`, cls: k === 'ready' ? 'has-keys' : '' }));

  /* ---------- B10 ---------- */
  const notify = [
    { id: 'push', name: 'On the lock screen', note: 'The thread’s title and what happened. Never anything else.', r: (c) => F.lockScreen(c, ['answer']) },
    { id: 'push-all', name: 'All four messages', note: '', r: (c) => F.lockScreen(c, ['comparison', 'unsent', 'answer', 'stopped']) },
    { id: 'push-temp', name: 'From a temporary thread', note: 'No title, because nothing about a temporary thread leaves the phone.', r: (c) => F.lockScreen(c, ['temp']) },
    { id: 'open-first', name: 'The moment it opens', note: 'Your question is there at once. Nothing else is said for two seconds.', r: th({ body: `<div class="thread">${ask}</div>`, c: {} }) },
    { id: 'open-quiet', name: 'After two seconds', note: 'One quiet line.', r: th({ body: `<div class="thread">${ask}<article class="answer"><p class="quiet-line">Getting your answer. It’s finished and saved.</p></article></div>`, c: {} }) },
    { id: 'open-answer', name: 'The answer, from its first word', note: 'Always the start, never the end.', r: th({ body: under, c: {} }) },
  ];

  /* ---------- B11 ---------- */
  const report = [
    { id: 'report', name: 'Report, the reason', note: 'Two taps from any answer: More, then Report.', r: overThread(sheet('Report this answer', F.reportBody())) },
    { id: 'report-more', name: 'A note, and exactly what will be sent', note: '', r: overThread(sheet('Report this answer', F.reportMore(), F.reportFoot(), { tall: 1 })) },
    { id: 'report-thanks', name: 'Thank you', note: 'It says who reads it, when they’ll reply, and what can be done now.', r: overThread(sheet('Report sent', F.reportThanks(), F.reportThanksFoot())) },
    { id: 'report-offline', name: 'Reported while offline', note: '', r: overThread(sheet('Report saved', F.reportThanks({ offline: 1 }), F.reportThanksFoot())) },
  ];

  /* ---------- Hard cases: real-looking content chosen to break the layout ---------- */
  const LONG_FILE = 'Northwind_customer_churn_review_Q3_2026_final_v12_signed.pdf', LONG60 = 'Should enterprise buyers pay per seat, by usage, or by both?', ARABIC = 'كيف نسعّر المنتج للشركات الكبيرة؟';
  const manyFiles = { model: 'sonnet', kind: 'follow', short: '214 earlier messages were shortened to fit. You still have the originals.', items: [
    { id: 'ins', name: 'Instructions from Pricing research', sub: '“Be direct. Quote the notes when you can.”', words: 240, icon: 'folder' },
    { id: 'big', name: LONG_FILE, sub: 'All 412 pages', words: 161400, icon: 'file' },
    { id: 'f2', name: 'Northwind_customer_churn_review_Q3_2026_final_v11.pdf', sub: 'All 1 page', words: 310, icon: 'file' },
    { id: 'mem', name: 'Memory: prefers short answers', sub: 'Remembered 2 December', words: 9, icon: 'remember' },
    { id: 'sum', name: '214 earlier messages, shortened', sub: 'Read the short version', words: 900, icon: 'collapse', link: 1 },
    { id: 'rec', name: '1 recent message', sub: 'In full, with your question', words: 2, icon: 'draft', fixed: 1 }] };
  manyFiles.items[2].sub = '1 page';
  const bigReceipt = { id: 'opus', by: 'You chose it. It read a 412-page source and three others.', time: '4 minutes 12 seconds, at 09:37', rows: [['Read 162,861 words, most at a lower price', 1.732], ['Looked up 14 web pages', 0.07], ['Wrote 3,904 words', 0.078]], total: 1.88, said: 'about $1.60, up to $2.10' };
  const hard = [
    { id: 'hard-search', name: 'Search: long titles, a long file name, Arabic', note: 'The page number and the end of the file name always stay.', r: searching({ q: 'price', hits: [
      { k: 'thread', t: LONG60.replace('pay', 'pay a price'), p: 1, d: '30 September' },
      { k: 'message', t: LONG60, x: 'We looked at every price page published by the eleven companies in the sample, and nine of them hide the enterprise price.', p: 2, d: '30 September' },
      { k: 'message', t: ARABIC, x: 'اكتب السعر price في أول سطر من الصفحة.', p: 0, d: 'Tuesday' },
      { k: 'source', t: LONG_FILE, page: 388, x: 'The price went up twice in one quarter and nobody told us.', p: 0, d: 'Today' }] }) },
    { id: 'search-new', name: 'Search in a new account', note: '', r: searching({ recent: [] }) },
    { id: 'hard-saw', name: 'What the model saw: one huge file', note: 'Shares below 1% say so instead of rounding to nothing.', r: overThread(sheet('What Sonnet 5.5 saw', F.sawBody(manyFiles), F.sawFoot(manyFiles), { tall: 1 })) },
    { id: 'hard-receipt', name: 'Receipt: it cost more than you were told', note: 'Said plainly, with both numbers.', r: overThread(sheet('Receipt', F.receiptBody(bigReceipt, { left: '$4.32' }), F.receiptFoot())) },
    { id: 'hard-output', name: 'Output: 60-character title, Arabic paragraph', note: '', r: phone({ head: (c) => outHead(c, 'Version 12, saved 30 September', LONG60), body: F.outputBody({ blocks: [{ id: 'a', t: 'p', x: 'By usage.' }, { id: 'b', t: 'p', x: 'ادفعوا حسب الاستخدام، مع حد أدنى شهري قدره 20 دولارًا وسقف يحدده العميل.' }, { id: 'c', t: 'h', x: 'What finance leads, founders and engineers each said about unpredictable bills' }, { id: 'd', t: 'p', x: 'See https://northwind.example/pricing/enterprise/annual-commitment-and-overage-terms-2026 for the terms.' }] }), dock: dock(F.outputDock()) }) },
    { id: 'hard-share', name: 'Sharing a file with a long name', note: '', r: (c) => `${F.hostApp()}${F.shareSheet('ready', c, [LONG_FILE, '412 pages', 'about $0.40'])}${P.keyboard(c.os).replace('class="keyboard', 'class="keyboard is-over')}`, cls: 'has-keys' },
    { id: 'hard-push', name: 'Notifications with long titles', note: '', r: (c) => F.lockScreen(c, [[LONG60, 'Your comparison is ready'], [ARABIC, 'Your answer is ready'], ['Hi', 'Your answer stopped early']]) },
    { id: 'hard-report', name: 'Reporting a long answer with a long note', note: '', r: overThread(sheet('Report this answer', F.reportMore({ reason: 'Shares someone’s private details', note: 'It gave a home address for somebody who works with me, and it repeated it when I asked it to stop. I don’t know where it found the address. It isn’t in anything I attached.', answer: 'opus', model: 'opus' }), F.reportFoot(), { tall: 1 })) },
  ];

  /* ---------- Android: the same screens, with Android's own behaviour ---------- */
  const batch = [].concat(picker, search, firstRun, details, source, output, share, notify, report, hard);
  const every = () => batch.concat(S.groups.flatMap((g) => g.items));
  const on = (id, name, note2, more) => { const s = every().find((x) => x.id === id); return Object.assign({}, s, { id: id + '-android', name, note: note2 || '', size: 412, star: 0 }, more); };
  const android = [
    on('home', 'Home', 'Edge to edge, with the list running behind the gesture bar. A taller top bar, and a press spreads from the finger instead of shrinking the button.'),
    Object.assign(on('home', 'Home with three-button navigation', 'The composer moves up to clear the buttons.'), { id: 'home-buttons-android', nav: 'buttons' }),
    on('home-edit', 'Choosing threads', 'Edit beside Recent or a long press starts this. The close button and the count replace the top bar.'),
    on('home-account', 'Account sheet', 'No close button: the handle, a tap outside and system back all close it.'),
    on('thread', 'Thread'),
    on('thread-menu', 'Answer menu', 'Icons lead, corners are small, and it covers the button that opened it.'),
    on('thread-select', 'Selecting text', 'Android’s drop-shaped handles and floating toolbar.'),
    Object.assign(on('thread', 'Going back, mid-swipe', 'Swipe in from either edge and Home shows behind before you let go.'), { id: 'thread-back-android', back: 1 }),
    on('compare-answer', 'Reading one answer in Compare'),
    on('diff', 'Differences'),
    on('picker', 'Model picker', 'Radio buttons, as in other Android sheets.'),
    on('picker-all', 'Model picker, pulled up'),
    on('picker-several', 'Comparing several'),
    on('search-results', 'Search', 'Back sits inside the box, where other Android apps keep it.'),
    on('search', 'Search, before typing'),
    on('first-welcome', 'Welcome'),
    on('first-signin', 'Sign in', 'Google comes first.'),
    on('first-ai', 'Permission for AI companies'),
    on('first-notify-system', 'Android’s notification question'),
    on('push-all', 'Notifications'),
    on('share-ready', 'Share into Prism'),
    { id: 'small-android', name: 'Small phone, 360 wide', note: '', size: 360, r: every().find((x) => x.id === 'first-ai').r },
  ];

  const add = [
    { id: 'picker', title: 'Model picker', text: 'One sheet, used everywhere a model can be chosen.', items: picker },
    { id: 'search', title: 'Search', items: search },
    { id: 'first', title: 'First run', text: 'From opening the app to a first answer in under a minute.', items: firstRun },
    { id: 'details', title: 'Receipt and What the model saw', items: details },
    { id: 'source', title: 'Source', items: source },
    { id: 'output', title: 'Output', items: output },
    { id: 'share', title: 'Share into Prism', text: 'A small sheet inside another app. The grey app behind is not ours.', items: share },
    { id: 'notify', title: 'Notifications', text: 'The lock screen belongs to the phone. Only the words and where a tap leads are ours.', items: notify },
    { id: 'report', title: 'Report an answer', items: report },
    { id: 'hard', title: 'Hard cases', text: 'Content that is real but unkind: long names, tiny and huge numbers, another script.', items: hard },
    { id: 'android', title: 'Android, 412 wide', text: 'Layout, type, colour and wording are shared. How the phone behaves isn’t.', items: android },
  ];
  S.groups = add.concat(S.groups.filter((g) => g.id !== 'android'));
  Object.assign(S, { searchHead, srcHead, outHead, firstBar, NEW: add.map((g) => g.id) });
})();
