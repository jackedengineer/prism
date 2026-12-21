/* Every phone screen in this pass. Each entry returns the inside of a .screen. */
(function () {
  'use strict';
  const P = window.Prism;
  const { icon, mark, message, receipt, actions, composer, note, btn, prose, header, choose, differences, comparedAnswer, branchPoint, ANSWERS, DIFF2, DIFF3, DIFF4, USER_TEXT, keyboard, iconBtn } = P;

  const FILE = ['interviews.pdf', '22 pages'];
  const TITLE = 'Usage-based vs seat pricing';
  const WHY = ['22-page source', 'needs careful reading'];
  const LONG_TITLE = 'Should enterprise buyers pay per seat, by usage, or by both?';

  const phone = (o) => (c) => {
    const kb = o.keys ? keyboard(c.os) : '';
    const val = (x) => (typeof x === 'function' ? x(c) : x || '');
    return `${val(o.head)}<div class="scroll" data-scroll="${o.at || ''}">${val(o.body)}</div>${val(o.dock)}${kb}<div class="homebar"></div>${val(o.over)}`;
  };
  const dock = (inner, cls, above) => `<div class="dock ${cls || ''}">${above || ''}${inner}</div>`;
  const latest = `<button class="latest">${icon('latest', 'small')}Latest</button>`;
  const foot = (c, m, why, cost, o) => `<div class="answer-foot">${receipt(m, why, cost)}${actions(c.os, o)}</div>`;
  /* keys: the keyboard is open under the sheet. tall: pulled up to full height. */
  const sheet = (title, body, f, o) => {
    o = o || {};
    return `<div class="scrim"></div><div class="sheet ${o.tall ? 'is-tall' : ''} ${o.keys ? 'has-keys' : ''}" role="dialog" aria-label="${title}"><div class="grabber"></div><div class="sheet-head"><h2>${title}</h2>${iconBtn('close', 'Close', 'sheet-close')}</div><div class="sheet-body" data-scroll="${o.at || ''}">${body}</div>${f ? `<div class="sheet-foot">${f}</div>` : ''}${o.keys ? keyboard(o.keys) : ''}</div><div class="homebar on-sheet"></div>`;
  };

  /* ---------- Home ---------- */
  function row(o) {
    const sub = o.icon === 'writing' ? '<i class="writing-end" aria-hidden="true"></i>' : o.icon ? icon(o.icon, 'small') : '';
    const pick = o.pick != null;
    return `<button class="row ${o.cls || ''} ${pick ? 'is-picking' : ''}" data-open="${o.id || ''}" ${pick ? `role="checkbox" aria-checked="${!!o.pick}"` : ''}>${pick ? `<i class="tick">${icon('check')}</i>` : ''}<span class="row-main"><span class="row-title">${o.title}</span><span class="row-sub">${sub}<span>${o.sub}</span></span></span><span class="row-time">${o.time}</span></button>`;
  }
  const homeBar = (bal) => `<header class="bar home-bar"><span class="wordmark" role="heading" aria-level="1">Prism</span><button class="balance" data-act="account" aria-label="Account. ${bal || '$6.20'} left">${bal || '$6.20'} left<span class="avatar" aria-hidden="true">M</span></button></header>`;
  const PROJECTS = ['Pricing research', 'Mobile app rewrite', 'Thesis, chapter 3', 'Hiring'];
  const projects = `<h2>Projects</h2><div class="projects">${PROJECTS.map((p) => `<button class="project">${icon('folder', 'small')}<span>${p}</span></button>`).join('')}</div>`;
  const cont = `<button class="row continue" data-open="main"><span class="row-main"><span class="row-title">Continue: ${TITLE}</span><span class="row-sub"><span>On your computer, 4 min ago</span></span></span>${icon('right', 'small')}</button>`;
  const PINNED = [{ title: 'Offer letter wording', icon: 'draft', sub: 'Draft: can we leave out the start date', time: '08:52' }];
  /* Newest first, always. A thread moves up when something new happens in it. */
  const RECENT = [
    { title: 'Why does the list re-render?', icon: 'writing', sub: 'Answering, reading 3 files', time: '09:40' },
    { title: LONG_TITLE, icon: 'clock', sub: 'Waiting to send', time: '09:38' },
    { title: 'Summary of 12 interviews', cls: 'is-unread', sub: 'New answer', time: '09:29' },
    { title: 'Postgres index for date ranges', cls: 'is-failed', icon: 'alert', sub: 'Stopped early. Open to continue', time: 'Tue' },
  ];
  const pinned = `<h2>Pinned</h2>${PINNED.map(row).join('')}`;
  const recent = (o) => `<div class="home-head"><h2>Recent</h2><button class="text-btn" data-act="edit-list" aria-label="Edit recent threads">Edit</button></div>${(o && o.first) || ''}${((o && o.rows) || RECENT).map(row).join('')}`;
  /* Choosing several threads. Projects step aside because they can't be picked here. */
  const editBar = (n, c) => (c && c.os === 'android'
    ? `<header class="bar home-bar is-editing">${iconBtn('close', 'Stop choosing', '', 'data-act="edit-done"')}<span class="as-heading" role="heading" aria-level="1"><strong class="edit-count">${n ? n + ' selected' : 'Choose threads'}</strong></span><button class="text-btn" data-act="edit-all">Select all</button></header>`
    : `<header class="bar home-bar is-editing"><button class="text-btn" data-act="edit-all">Select all</button><span class="as-heading" role="heading" aria-level="1"><strong class="edit-count">${n ? n + ' selected' : 'Choose threads'}</strong></span><button class="text-btn is-strong" data-act="edit-done">Done</button></header>`);
  const editActions = (n) => `<div class="edit-actions" role="group" aria-label="With the selected threads">${[['pin', 'Pin'], ['archive', 'Archive'], ['folder', 'Move'], ['trash', 'Delete']].map(([i, w]) => `<button data-act="edit-do" data-do="${w}" ${n ? '' : 'disabled'} ${w === 'Delete' ? 'class="is-danger"' : ''}>${icon(i)}<span>${w}</span></button>`).join('')}</div>`;
  const editList = (on) => `<h2>Pinned</h2>${PINNED.map((r, i) => row(Object.assign({}, r, { pick: on.includes('p' + i) }))).join('')}<h2>Recent</h2>${RECENT.map((r, i) => row(Object.assign({}, r, { pick: on.includes('r' + i) }))).join('')}`;
  const moveSheet = (n) => sheet(`Move ${n} thread${n === 1 ? '' : 's'} to`, moveBody());
  const moveBody = () => PROJECTS.map((x) => `<button class="option" data-move="${x}">${icon('folder')}<span><strong>${x}</strong></span></button>`).join('') + `<button class="option" data-move="a new project">${icon('plus')}<span><strong>New project</strong></span></button>`;
  const reach = (temp) => `<div class="reach"><button class="text-btn" data-act="search">${icon('search')}<span>Search</span></button><span class="grow"></span><button class="switch" role="switch" aria-checked="${!!temp}" data-act="temp">Temporary<i></i></button></div>`;

  /* Allowance is used first. Together they make the one number shown on Home. */
  const account = (o) => {
    o = Object.assign({ left: 4.7, credit: 1.5 }, o);
    const parts = o.starter ? `<div><dt>Starter credit</dt><dd>$${o.credit.toFixed(2)} <span>of $1. Never expires</span></dd></div>` : `<div><dt>This month’s allowance</dt><dd>$${o.left.toFixed(2)} <span>of $12. Starts again 1 January</span></dd></div><div><dt>Credit you added</dt><dd>$${o.credit.toFixed(2)} <span>Never expires</span></dd></div>`;
    return `<p class="sum"><strong>$${(o.left + o.credit).toFixed(2)}</strong> left</p>
    <dl class="split">${parts}</dl>
    ${[['plan', 'Plans and credit'], ['usage', 'Usage'], ['remember', 'Memory'], ['settings', 'Settings and privacy']].map(([i, w]) => `<button class="option" data-act="none" data-what="${w}">${icon(i)}<span><strong>${w}</strong></span>${icon('right', 'small')}</button>`).join('')}`;
  };
  const empty = `<div class="home-empty"><h1>Ask several AI models once. Keep the best answer.</h1><p>Try one of these, or write your own below.</p><div class="tasks">${[['compare', 'compare', 'Compare three answers to a pricing question'], ['file', 'pdf', 'Ask about a PDF and check its sources'], ['output', 'letter', 'Draft an offer letter you can keep and edit']].map(([i, k, w]) => `<button class="task" data-task="${k}">${icon(i)}<span>${w}</span></button>`).join('')}</div></div>`;

  const home = [
    { id: 'home', name: 'Home, an ordinary morning', note: 'Five row states at once: draft, new answer, answering, stopped early, waiting to send.',
      r: phone({ head: homeBar(), body: `<div class="home">${cont}${pinned}${projects}${recent()}</div>`, dock: dock(composer({ estimate: '' }) + reach()) }) },
    { id: 'home-typing', name: 'Typing from Home', note: 'The composer rides the keyboard. Search and Temporary step aside.',
      r: phone({ head: homeBar(), body: `<div class="home">${cont}${pinned}${projects}${recent()}</div>`, dock: dock(composer({ text: 'Is the index on lower(email) used for a LIKE query', caret: 1, focus: 1, send: 'on', estimate: 'under $0.01' })), keys: 1 }) },
    { id: 'home-empty', name: 'New account', note: 'One sentence, three real tasks, starter credit in the corner.',
      r: phone({ head: homeBar('$1.00'), body: empty, dock: dock(composer({}) + reach()) }) },
    { id: 'home-edit', name: 'Choosing several threads', note: 'Edit, beside Recent. The four actions sit where the composer was, under the thumb. Each one offers Undo.',
      r: phone({ head: (c) => editBar(2, c), body: `<div class="home">${editList(['r1', 'r3'])}</div>`, dock: dock(editActions(2)) }) },
    { id: 'home-edit-none', name: 'Nothing chosen yet', note: '',
      r: phone({ head: (c) => editBar(0, c), body: `<div class="home">${editList([])}</div>`, dock: dock(editActions(0)) }) },
    { id: 'home-edit-move', name: 'Moving two threads', note: '',
      r: phone({ head: (c) => editBar(2, c), body: `<div class="home">${editList(['r1', 'r3'])}</div>`, dock: dock(editActions(2)), over: moveSheet(2) }) },
    { id: 'home-edit-done', name: 'After archiving two', note: 'One Undo puts both back.',
      r: phone({ head: homeBar(), body: `<div class="home">${cont}${pinned}${projects}${recent({ rows: RECENT.filter((_, i) => i !== 1 && i !== 3) })}</div>`, dock: dock(composer({}) + reach(), '', `<div class="toast" role="status"><p>Archived 2 threads</p><button>Undo</button></div>`) }) },
    { id: 'home-account', name: 'Account sheet', note: 'The balance, and the split behind it. Everything else about the account is one more tap.',
      r: phone({ head: homeBar(), body: `<div class="home">${cont}${pinned}${projects}${recent()}</div>`, dock: dock(composer({}) + reach()), over: sheet('Account', account()) }) },
    { id: 'home-swipe', name: 'Swiped row and Undo', note: 'Pin or archive by swiping. Delete acts at once and offers Undo. The long-press menu has the same actions.',
      r: phone({ head: homeBar(), body: `<div class="home">${cont}${pinned}${projects}${recent().replace(/(<button class="row is-unread[\s\S]*?<\/button>)/, (m) => `<div class="swipe"><div class="swipe-actions"><button>${icon('pin', 'small')}Pin</button><button>${icon('archive', 'small')}Archive</button></div>${m.replace('class="row', 'style="transform:translateX(-10rem)" class="row')}</div>`)}</div>`, dock: dock(composer({}) + reach(), '', `<div class="toast" role="status"><p>Deleted “Cohort chart ideas”</p><button>Undo</button></div>`) }) },
    { id: 'home-menu', name: 'Long-press menu', note: 'The platform’s own context menu. Drawn here only to show the order.',
      r: phone({ head: homeBar(), body: `<div class="home">${cont}${pinned}${projects}${recent()}</div>`, dock: dock(composer({}) + reach()), over: `<div class="scrim"></div><div class="menu" style="inset-inline-start:var(--space-page);top:30%"><button><span>Rename</span>${icon('draft', 'small')}</button><button><span>Move to project</span>${icon('folder', 'small')}</button><button><span>Unpin</span>${icon('pin', 'small')}</button><button><span>Archive</span>${icon('archive', 'small')}</button><hr><button style="color:var(--danger)"><span>Delete</span>${icon('trash', 'small')}</button></div>` }) },
    { id: 'home-temp', name: 'Temporary switched on', note: 'The box turns dashed and says what temporary means before anything is typed.',
      r: phone({ head: homeBar(), body: `<div class="home">${cont}${pinned}${projects}${recent()}</div>`, dock: dock(composer({ cls: 'temp', placeholder: 'Ask without saving', note: note('', 'temp', '<strong>Not saved to your account,</strong> not searchable and not added to memory. Leaving deletes it. So does an hour without use.') }) + reach(true)) }) },
  ];

  /* ---------- Thread ---------- */
  const th = (o) => phone(Object.assign({ head: (c) => header(Object.assign({ title: TITLE, sub: 'Pricing research' }, o.h), c.os), dock: dock(composer(Object.assign({ placeholder: 'Reply' }, o.c)), '', o.above) }, o));
  const ask = message(USER_TEXT, { file: FILE });
  const partial = [ANSWERS.sonnet[0], { t: 'ul', items: [ANSWERS.sonnet[1].items[0]] }, { t: 'raw', x: '<ul><li>Three finance leads said an unpredictable bill would<i class="writing-end"></i></li></ul>' }];
  const twelve = [['P1', '8', 'Founder', 'Bursty', '$40', 'No', 'None', 'Yes', 'Quarter end only'], ['P2', '14', 'Finance', 'Bursty', '$120', 'No', 'Surprise bill', 'With a cap', 'Signs the contract'], ['P3', '6', 'Engineer', 'Steady', '$60', 'When asked', 'None', 'Yes', 'Daily user'], ['P4', '22', 'Finance', 'Bursty', '$210', 'When asked', 'Surprise bill', 'With a cap', 'Signs the contract'], ['P5', '11', 'Product', 'Bursty', '$75', 'No', 'None', 'Unsure', 'Launch weeks'], ['P6', '9', 'Finance', 'Bursty', '$90', 'No', 'Surprise bill', 'No', 'Signs the contract']];
  const sql = `CREATE TABLE booking (
  id      bigint PRIMARY KEY,
  room_id int NOT NULL,
  during  tstzrange NOT NULL
);

-- GiST can answer "does this overlap?"
CREATE INDEX booking_during_idx
  ON booking USING gist (during);

SELECT id, room_id
  FROM booking
 WHERE during && tstzrange('2026-12-01', '2027-01-01');`;
  const list = ['import { memo, useCallback } from "react";', 'import { FlashList } from "@shopify/flash-list";', '', 'const Row = memo(function Row({ thread, onOpen }) {', '  return <ThreadRow thread={thread} onPress={() => onOpen(thread.id)} />;', '});', '', 'export function ThreadList({ threads, navigation }) {', '  // A new function on every render made every row render again.', '  const open = useCallback((id) => navigation.push("thread", { id }), [navigation]);', '  const renderItem = useCallback(({ item }) => <Row thread={item} onOpen={open} />, [open]);', '  return <FlashList data={threads} renderItem={renderItem} keyExtractor={(t) => t.id} />;', '}', ''].concat(Array.from({ length: 186 }, (_, i) => `// fixture row ${i + 1}`)).join('\n');
  const longAnswer = [
    { t: 'h', x: 'Which index to use' },
    { t: 'p', x: 'Store the period as one range and index it with GiST. A B-tree on `starts_at` can only narrow one end, so Postgres still reads every booking that began earlier.' },
    { t: 'code', name: 'booking.sql', x: sql },
    { t: 'h', x: 'What it costs' },
    { t: 'p', x: 'Inserts get slower because each row touches two indexes. With *n* bookings, the search visits about:'.replace(/\*/g, '') },
    { t: 'raw', x: '<div class="math"><math display="block"><mi>pages</mi><mo>≈</mo><msub><mi>log</mi><mi>f</mi></msub><mo>(</mo><mi>n</mi><mo>)</mo><mo>+</mo><mfrac><mi>matches</mi><mi>rows per page</mi></mfrac></math></div>' },
    { t: 'table', name: 'Options compared', head: ['Index', 'Overlap', 'Equality', 'Size', 'Insert', 'Exclusion', 'Sort', 'Build', 'Good for'], rows: [['GiST', 'Yes', 'Yes', 'Medium', 'Slower', 'Yes', 'No', 'Slow', 'Ranges that overlap'], ['SP-GiST', 'Yes', 'Yes', 'Medium', 'Slower', 'Yes', 'No', 'Medium', 'Ranges that rarely overlap'], ['B-tree', 'One end', 'Yes', 'Small', 'Fast', 'No', 'Yes', 'Fast', 'Start date only'], ['BRIN', 'Rough', 'No', 'Tiny', 'Fast', 'No', 'No', 'Fast', 'Huge tables in date order']] },
  ];
  const textMenu = `<div class="menu text-menu"><button><span>Copy</span></button><button><span>Remember</span></button><button><span>Look up</span></button></div>`;
  const answerMenu = (c) => `<div class="menu" data-over style="inset-inline-end:var(--space-page);bottom:24.5%"><button><span>Retry</span>${icon('retry', 'small')}</button><button><span>Ask another model</span>${icon('compare', 'small')}</button><button><span>Edit your message</span>${icon('draft', 'small')}</button><button><span>Branch from here</span>${icon('branch', 'small')}</button><button><span>Save as output</span>${icon('output', 'small')}</button><button><span>Share</span>${icon('share', 'small')}</button><hr><button><span>Report this answer</span>${icon('report', 'small')}</button></div>`;

  const thread = [
    { id: 'thread', name: 'Thread, finished', note: 'Message, answer, receipt line, three visible actions. The first line of the answer carries the most weight on the screen.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${prose(ANSWERS.sonnet)}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {} }) },
    { id: 'thread-sent', name: 'The moment after Send', note: 'No spinner. The message is there. Nothing else is said for two seconds.',
      r: th({ body: `<div class="thread">${ask}</div>`, c: { send: 'stop' } }) },
    { id: 'thread-slow', name: 'Slow network, after two seconds', note: 'One quiet line.',
      r: th({ body: `<div class="thread">${ask}<article class="answer"><p class="quiet-line">Still connecting. Your message is saved.</p></article></div>`, c: { send: 'stop' } }) },
    { id: 'thread-streaming', name: 'Answering', note: 'Text grows downward and the page stays put. Stop sits exactly where Send was.',
      r: th({ body: `<div class="thread">${ask}<article class="answer"><button class="working">${icon('source', 'small')}<span>Reading 22 pages</span>${icon('down', 'small')}</button>${prose(partial)}</article></div>`, c: { send: 'stop' } }) },
    { id: 'thread-source', name: 'Source preview', note: 'Tapping a marker shows the passage it came from. The marker stays lit so you don’t lose your place.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${prose(ANSWERS.sonnet).replace('class="cite" data-cite="1"', 'class="cite is-on" data-cite="1"')}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {}, over: sheet('interviews.pdf, page 4', '<p class="passage-text">What does a normal month look like? We live in it for two weeks at quarter end. <mark>Then nobody logs in for a month. It’s bursty, I suppose.</mark> If you charged me for every chair I’d cancel in between.</p>', btn('Open page 4')) }) },
    { id: 'thread-menu', name: 'Answer menu with Report', note: 'Report is two taps from every answer: More, then Report.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${prose(ANSWERS.sonnet)}${foot(c, 'sonnet', WHY, '$0.03', { menuOpen: 1 })}</article></div>`, c: {}, over: answerMenu }) },
    { id: 'thread-select', name: 'Selecting text', note: 'The system’s own handles. Remember joins the system menu.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${prose(ANSWERS.sonnet).replace('Three finance leads said an unpredictable bill would stop the purchase.', '<span class="selection">Three finance leads said an unpredictable bill would stop the purchase.</span>')}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {}, over: textMenu }) },
    { id: 'thread-long', name: 'Long answer: code, maths, table', note: 'Under the title, the header names the heading you are in. Tap it to jump. Code and tables scroll inside their own frame; the first column stays. Latest appears only when the end is out of view.', at: 'end',
      r: th({ at: '520', h: { title: 'Postgres index for date ranges', sub: '2 of 3: What it costs', subIcon: 'headings' }, body: (c) => `<div class="thread">${message('What index do I need for bookings that overlap a month?')}<article class="answer">${prose([{ t: 'lead', x: 'Use a GiST index on a range column.' }].concat(longAnswer))}${foot(c, 'sonnet', ['Code question', 'one right answer'], '$0.02')}</article></div>`, c: {}, above: latest }) },
    { id: 'thread-code', name: '200-line code', note: 'Long code stops at 13 lines with a button for the rest.',
      r: th({ h: { title: 'Why does the list re-render?', sub: 'Mobile app rewrite' }, body: (c) => `<div class="thread">${message('Why does the list re-render?')}<article class="answer"><button class="working">${icon('clock', 'small')}<span>Thought for 6 s</span>${icon('down', 'small')}</button>${prose([{ t: 'lead', x: '`renderItem` is a new function every time.' }, { t: 'code', name: 'thread-list.tsx', x: list, max: 13 }])}${foot(c, 'sonnet', 'You chose it', '$0.04')}</article></div>`, c: { mode: 'Sonnet 5.5' } }) },
    { id: 'thread-summary', name: 'Nine-column table', note: 'The first column stays while the rest scrolls sideways.',
      r: th({ h: { title: 'Summary of 12 interviews', sub: 'Pricing research' }, body: (c) => `<div class="thread">${message('Put the 12 interviews in a table and tell me what they have in common.', { file: FILE })}<article class="answer">${prose([{ t: 'lead', x: 'Nine use it in bursts, and the finance leads share one worry.' }, { t: 'table', name: '12 interviews', head: ['Person', 'Team size', 'Role', 'Use', 'Monthly spend', 'Mentioned seats', 'Worry', 'Accepts a minimum', 'Note'], rows: twelve }, { t: 'p', x: 'Three of the twelve are finance leads, and all three named the same worry: a bill they didn’t expect.' }])}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {} }) },
    { id: 'thread-kept', name: 'After keeping one of three', note: 'One strand runs on into the kept answer. The others turn aside and stay one tap away.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${branchPoint(0, 3, '1 of 3')}${prose(ANSWERS.sonnet)}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {} }) },
    { id: 'thread-combined', name: 'Combined answer', note: 'The bars at the end of each point show which answers it came from. Tapping one opens that passage.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${branchPoint(0, 3, 'Combined from 3 answers')}${prose(ANSWERS.combined)}${foot(c, 'sonnet', 'combined from 3 answers', '$0.04')}</article></div>`, c: {} }) },
    { id: 'thread-stopped', name: 'Stopped early', note: 'Everything that arrived is kept. The next step sits right under it.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${prose([ANSWERS.sonnet[0], { t: 'ul', items: ANSWERS.sonnet[1].items.slice(0, 2) }])}<div class="inline-error is-calm">${icon('alert', 'small')}<p>This answer stopped early. Continue?</p>${btn('Continue, under $0.01')}</div>${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {} }) },
    { id: 'thread-balance', name: 'Balance ran out mid-answer', note: '',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${prose([ANSWERS.sonnet[0], { t: 'ul', items: ANSWERS.sonnet[1].items.slice(0, 1) }])}<div class="inline-error is-calm">${icon('alert', 'small')}<p>This answer stopped because your balance ran out. Add credit to continue.</p><div class="btn-set">${btn('Add credit')}${btn('Use own key')}</div></div>${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {} }) },
    { id: 'thread-fallback', name: 'Model unavailable, then failed', note: 'A quiet switch of model above, a full failure below. Both say what to do next.',
      r: th({ body: (c) => `<div class="thread">${message('Which plan name is clearest for small teams?')}<article class="answer"><p class="quiet-line">Opus was unavailable. Sonnet answered instead.</p>${prose([{ t: 'p', x: 'Starter.' }])}${foot(c, 'sonnet', 'Short question', 'under $0.01')}</article>${message('Write the three plan descriptions, 12 words each.')}<article class="answer"><div class="inline-error">${icon('alert', 'small')}<p>Sonnet didn’t answer. You weren’t charged, and your message is saved.</p><div class="btn-set">${btn('Try again')}${btn('Use another model')}</div></div></article></div>`, c: {} }) },
    { id: 'thread-offline', name: 'Offline, waiting to send', note: 'An outline instead of a fill: not sent yet. No alarm colour.',
      r: th({ at: 'end', body: (c) => `<div class="thread"><article class="answer" style="margin-top:0">${prose(ANSWERS.sonnet.slice(1))}${foot(c, 'sonnet', WHY, '$0.03')}</article>${message('And what should the cap be for a team of ten?', { cls: 'is-waiting', state: `${icon('clock', 'small')}Waiting to send` })}</div>`, c: { note: note('', 'offline', 'You’re offline. This will send when you reconnect.') } }) },
    { id: 'thread-still', name: 'Waited more than ten minutes', note: '',
      r: th({ at: 'end', body: (c) => `<div class="thread"><article class="answer" style="margin-top:0">${prose(ANSWERS.sonnet.slice(1))}${foot(c, 'sonnet', WHY, '$0.03')}</article>${message('And what should the cap be for a team of ten?', { cls: 'is-waiting', state: `${icon('clock', 'small')}Written 25 minutes ago` })}<div class="answer"><p><strong>Still want to send this?</strong></p><div class="btn-set" style="margin-top:var(--space-medium)">${btn('Send, about $0.02')}${btn('Edit')}${btn('Delete', 'btn-quiet')}</div></div></div>`, c: {} }) },
    { id: 'thread-refused', name: 'Question not allowed, answer withheld', note: 'The question is kept and can be edited. The hidden answer says why.',
      r: th({ h: { title: 'Offer letter wording', sub: 'Hiring' }, body: (c) => `<div class="thread">${message('Look up where our candidate lives and whether she has children.', { state: 'Not sent. Not charged.' })}<article class="answer"><div class="inline-error is-calm" style="margin-top:0">${icon('alert', 'small')}<p>Prism can’t send this question because it asks for private details about a person. Edit it and try again.</p><div class="btn-set">${btn('Edit question')}${btn('Read the rules', 'btn-quiet')}</div></div></article>${message('Draft the clause about equipment')}<article class="answer"><div class="inline-error is-calm" style="margin-top:0">${icon('alert', 'small')}<p>Our safety check stopped this answer and hid its text. Reason: it began to include someone’s home address.</p><div class="btn-set">${btn('Ask again')}${btn('This is a mistake', 'btn-quiet')}</div></div></article></div>`, c: {} }) },
    { id: 'thread-temp', name: 'Temporary thread', note: 'Dashed box, a line under the title, no project. It looks different from top to bottom.',
      r: th({ h: { title: 'Temporary thread', sub: 'Deleted when you leave', subIcon: 'temp' }, body: (c) => `<div class="notice">Not saved to your account, not searchable and not added to memory. Leaving deletes it. So does an hour without use.</div><div class="thread">${message('Reword this so it doesn’t sound cold: we have decided not to proceed.')}<article class="answer">${prose([{ t: 'p', x: '“We’ve decided to go with someone else for this role. Thank you for the time you put into it.”' }])}${foot(c, 'haiku', 'Short rewrite', 'under $0.01')}</article></div>`, c: { cls: 'temp' } }) },
    { id: 'thread-arabic', name: 'Arabic', note: 'Layout follows each message’s own direction. Prices and model names stay left to right.',
      r: th({ body: (c) => `<div class="thread">${message('اقرأ ملاحظات المقابلات وأخبرني هل نفرض الرسوم لكل مقعد أم حسب الاستخدام.', { rtl: 1, file: FILE })}<article class="answer">${prose([{ t: 'lead', x: 'افرض الرسوم حسب الاستخدام، مع حد أدنى شهري.' }, { t: 'ul', items: ['وصف تسعة من أصل اثني عشر شخصًا استخدامهم بأنه متقطع، لذلك سيبدو الدفع لكل مقعد هدرًا في الأشهر الهادئة. [1]', 'قال ثلاثة من مسؤولي المالية إن الفاتورة غير المتوقعة ستوقف الشراء. [2]'] }, { t: 'p', x: 'نقطة الضعف: كل الشركات صغيرة. تحقق من شركتين أكبر قبل نشر الأسعار.' }], { rtl: 1 })}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {} }) },
  ];

  /* ---------- Compare and Differences ---------- */
  const M = (a, b, c, d) => [['sonnet', a], ['sol', b], ['carbon', c], ['haiku', d]].filter((x) => x[1]).map(([id, state]) => ({ id, state }));
  const cmp = (o) => {
    const base = Object.assign({ view: 'diff', diff: DIFF3, models: M('done', 'done', 'done'), diffState: 'ready', selected: 'sonnet' }, o);
    return phone({
      at: o.at, keys: o.keys,
      head: (c) => header({ title: `${base.models.length} answers`, sub: o.title || TITLE, backLabel: 'Leave compare' }, c.os),
      body: (c) => (base.view === 'diff' ? differences(base) : comparedAnswer(base.view, Object.assign({ os: c.os }, base))),
      dock: () => (o.composer ? dock(composer(o.composer)) : `<div class="dock">${choose(base)}</div>`), over: o.over,
    });
  };
  const carbonPart = [ANSWERS.carbon[0], { t: 'raw', x: '<ul><li>Three finance leads said an unpredictable bill would stop the purchase. They are the<i class="writing-end"></i></li></ul>' }];
  const partialSet = M('done', 'writing', 'failed');
  const pick = (c) => sheet('Compare with', `
      <div class="option" role="checkbox" aria-checked="true" aria-disabled="true"><i class="tick">${icon('check')}</i><span><strong>Claude Sonnet 5.5</strong><small>This answer, already paid for</small></span><em>$0.00</em></div>
      <button class="option" role="checkbox" aria-checked="true"><i class="tick">${icon('check')}</i><span><strong>GPT-6.2 Sol</strong><small>Argues a position and commits to it</small></span><em>$0.04</em></button>
      <button class="option" role="checkbox" aria-checked="true"><i class="tick">${icon('check')}</i><span><strong>Gemini 4 Carbon</strong><small>Long files, careful with numbers</small></span><em>$0.03</em></button>
      <button class="option" role="checkbox" aria-checked="false"><i class="tick">${icon('check')}</i><span><strong>Claude Haiku 5.5</strong><small>Quick second look</small></span><em>$0.01</em></button>
      <button class="option">${icon('search')}<span><strong>All models</strong></span>${icon('right', 'small')}</button>`,
      `<button class="btn btn-main"><span>Compare 3 answers<small>about $0.07 more</small></span></button>`);

  const compare = [
    { id: 'compare-pick', name: 'Choosing who else to ask', note: 'Your last set is already ticked. The answer you have costs nothing to reuse.',
      r: th({ body: (c) => `<div class="thread">${ask}<article class="answer">${prose(ANSWERS.sonnet)}${foot(c, 'sonnet', WHY, '$0.03')}</article></div>`, c: {}, over: pick }) },
    { id: 'compare-writing', name: 'All writing', note: 'The first answer to start is readable at full width. The line over each name shows its state: moving, dotted, solid, broken.',
      r: cmp({ view: 'carbon', models: [{ id: 'sonnet', state: 'writing' }, { id: 'sol', state: 'waiting' }, { id: 'carbon', state: 'writing', partial: carbonPart }], diffState: 'none' }) },
    { id: 'compare-uneven', name: 'One done, one writing, one failed', note: 'Three line shapes, three words. The finished answer can be read, kept or answered now.',
      r: cmp({ view: 'sonnet', models: partialSet, diffState: 'none' }) },
    { id: 'compare-failed', name: 'The failed one, opened', note: 'The reason and the next step sit where the answer would have been.',
      r: cmp({ view: 'carbon', models: partialSet, diffState: 'none' }) },
    { id: 'compare-two', name: 'Two finished', note: '“Show differences now” appears above the row, where the thumb already is.',
      r: cmp({ view: 'sonnet', models: M('done', 'done', 'writing'), diffState: 'none', now: 1 }) },
    { id: 'compare-answer', name: 'Reading one answer', note: '',
      r: cmp({ view: 'sol', selected: 'sol' }) },
    { id: 'compare-reply', name: 'Replying without choosing', note: 'The composer says which answer the reply will keep.',
      r: cmp({ view: 'sol', selected: 'sol', keys: 1, composer: { text: 'What would the cap be for a team of ten?', caret: 1, focus: 1, send: 'on', estimate: 'about $0.02', note: note('', 'branch', 'Replying to <strong>GPT-6.2 Sol</strong>. Sending keeps this answer.') } }) },
    { id: 'compare-four', name: 'Four answers', note: 'Times stay, costs move to the top of each answer.',
      r: cmp({ view: 'haiku', selected: 'haiku', diff: DIFF4, models: M('done', 'done', 'done', 'done') }) },
  ];
  const HARD = {
    models: ['sonnet', 'sol', 'carbon', 'haiku'],
    topics: [
      { id: 'first', q: 'Which index should the monthly report use once the table passes 40 million rows?', positions: [
        { w: 'BRIN, with a small pages_per_range', by: [{ m: 'sonnet', p: 's1', quote: 'rows arrive in date order, so a block range index stays tiny' }] },
        { w: 'B-tree on (account_id, created_at_truncated_to_month)', by: [{ m: 'sol', p: 'g1', quote: 'CREATE INDEX CONCURRENTLY invoices_account_id_created_at_month_idx' }] },
        { w: 'Partition instead', by: [{ m: 'carbon', p: 'c1', quote: 'an index answers the wrong question at this size' }] },
        { w: 'None yet', by: [{ m: 'haiku', p: 'h1', quote: 'measure first' }] }] },
      { id: 'n', q: 'How many?', positions: [
        { w: '1', by: [{ m: 'sonnet', p: 's2', quote: 'One is enough' }, { m: 'carbon', p: 'c1', quote: 'one per partition' }, { m: 'haiku', p: 'h1', quote: 'one, later' }] },
        { w: '3', by: [{ m: 'sol', p: 'g2', quote: 'three, because each report filters differently' }] }] },
    ],
    agree: ['Run EXPLAIN (ANALYZE, BUFFERS) before and after'],
  };
  const diffs = [
    { id: 'diff', name: 'Differences', star: 1, note: 'Each strand is one answer. Strands that leave together agree. Read the large words first: two say Usage, one says Seats.',
      r: cmp({}) },
    { id: 'diff-passage', name: 'A position, in its answer', note: 'The topic stays pinned above the row, and the row now shows each answer’s position on it. Tap another name to see the same topic there.',
      r: cmp({ view: 'sol', selected: 'sol', topic: 'first', hl: 'g1' }) },
    { id: 'diff-working', name: 'Working them out', note: 'No spinner. Each answer’s first line is already useful, and every strand stands alone until the agreement is known.',
      r: cmp({ diffState: 'working' }) },
    { id: 'diff-waiting', name: 'Opened too early', note: '',
      r: cmp({ diffState: 'waiting', models: M('done', 'writing', 'waiting') }) },
    { id: 'diff-early', name: 'Asked for after two', note: 'The list never changes while it’s read. The late answer waits to be added.',
      r: cmp({ diff: DIFF2, add: 1, models: M('done', 'done', 'done'), diffSub: '2 of 3' }) },
    { id: 'diff-agree', name: 'These answers agree', note: 'All strands arrive together. The main action becomes Keep, because combining would add nothing.',
      r: cmp({ diffState: 'agree', title: 'Postgres index for date ranges' }) },
    { id: 'diff-failed', name: 'Differences failed', note: 'The answers stay fully usable.',
      r: cmp({ diffState: 'failed' }) },
    { id: 'diff-four', name: 'Four answers, three positions', note: '',
      r: cmp({ diff: DIFF4, models: M('done', 'done', 'done', 'done') }) },
    { id: 'diff-hard', name: 'Differences that don’t fit one word', note: 'Deliberately hard: a long question, four separate positions, a column name with no spaces, a one-character answer.',
      r: cmp({ diff: HARD, title: 'Postgres index for date ranges', models: M('done', 'done', 'done', 'done') }) },
  ];

  /* ---------- Composer states, shown as strips ---------- */
  const bar = (v) => `<progress max="100" value="${v}"></progress>`;
  const chip = (o) => `<span class="chip ${o.cls || ''}">${icon(o.icon || 'file', 'small')}<span><strong>${P.fileName(o.name)}</strong><small>${o.sub}</small></span>${o.btn || iconBtn('close', 'Remove ' + o.name)}${o.p ? bar(o.p) : ''}</span>`;
  const longText = 'Rewrite the pricing page so that a finance lead can work out next month’s bill without calling us.\n\nStart with what they pay in a quiet month. Then show a busy month. Then the cap. Use the numbers from the interview notes, not round ones, and say where each number came from.\n\nKeep it under 200 words. No adjectives that a competitor could also use. If a claim needs a source, mark it so I can check it. End with the one question we still can’t answer from twelve interviews.';
  const composers = [
    { id: 'empty', name: 'Empty', r: composer({}) },
    { id: 'typing', name: 'Typing', r: composer({ text: 'Compare our cap with what two rivals do', caret: 1, focus: 1, send: 'on', estimate: 'about $0.02' }) },
    { id: 'max', name: 'Estimate tapped', r: composer({ text: 'Compare our cap with what two rivals do', focus: 1, send: 'on', estimate: 'up to $0.06' }) },
    { id: 'tall', name: 'Grown to 40%, then scrolls', r: composer({ text: longText, caret: 1, focus: 1, send: 'on', estimate: 'about $0.02', tall: 1, expand: 1 }) },
    { id: 'model', name: 'Model chosen by you', r: composer({ mode: 'Sonnet 5.5', text: 'Why is the second query slower?', send: 'on', estimate: 'about $0.02' }) },
    { id: 'dictating', name: 'Dictating', r: composer({ text: 'Ask the three finance leads whether', interim: 'a cap would', focus: 1, dictating: '0:08' }) },
    { id: 'uploading', name: 'Uploading', r: composer({ chips: chip({ name: 'interviews.pdf', sub: '1.9 of 4.2 MB', p: 45 }), text: 'What do they say about seats?', send: 'on', estimate: 'about $0.03' }) },
    { id: 'upload-failed', name: 'Upload failed', r: composer({ chips: chip({ name: 'interviews.pdf', sub: 'Didn’t upload', cls: 'is-failed', btn: iconBtn('retry', 'Try again') }), text: 'What do they say about seats?', send: 'off' }) },
    { id: 'paste', name: 'Long paste becomes a chip', r: composer({ chips: chip({ name: 'Pasted text', sub: '212 lines', icon: 'source' }), text: 'Find the memory leak', send: 'on', estimate: 'about $0.01' }) },
    { id: 'offline', name: 'Offline', r: composer({ note: note('', 'offline', 'You’re offline. This will send when you reconnect.'), text: 'What should the cap be?', send: 'on', estimate: 'about $0.02' }) },
    { id: 'expensive', name: 'Unusually expensive', r: composer({ chips: chip({ name: 'thesis-all-chapters.pdf', sub: '412 pages' }), text: 'Check every citation', send: 'on', estimate: 'about $1.40', estimateLoud: 1, mode: 'Deep' }) },
    { id: 'low', name: 'Low balance', r: composer({ note: note('stop', 'alert', 'This would cost about $0.40 and you have $0.15 left. Fast would cost about $0.01.', btn('Use Fast') + btn('Add credit')), text: 'Check every citation in chapter 3', send: 'off', mode: 'Deep' }) },
    { id: 'limit', name: 'Over limit', r: composer({ note: note('stop', 'alert', 'You’ve used this month’s $12. Add credit, use your own key, or wait until 1 January.', btn('Add credit') + btn('Use own key')), text: 'What should the cap be?', send: 'off' }) },
    { id: 'answering', name: 'Answering', r: composer({ placeholder: 'Reply', send: 'stop' }) },
    { id: 'editing', name: 'Editing an earlier message', r: composer({ note: note('inline', 'draft', '<strong>Editing your message.</strong> The old version stays as a branch.', btn('Cancel', 'btn-quiet')), chips: chip({ name: 'interviews.pdf', sub: '22 pages' }), text: 'Read the interview notes and tell me whether we should charge per seat, by usage or both.', focus: 1, caret: 1, send: 'on', estimate: 'about $0.03' }) },
    { id: 'comparing', name: 'Comparing', r: composer({ note: note('', 'branch', 'Replying to <strong>Claude Sonnet 5.5</strong>. Sending keeps this answer.'), placeholder: 'Reply' }) },
    { id: 'compare-set', name: 'Sending to several models', r: composer({ mode: '3 models', chips: chip({ name: 'interviews.pdf', sub: '22 pages' }), text: 'Seats or usage?', send: 'on', estimate: 'about $0.10' }) },
    { id: 'temporary', name: 'Temporary', r: composer({ cls: 'temp', placeholder: 'Ask without saving' }) },
    { id: 'draft', name: 'Draft from another device', r: composer({ note: note('inline', 'draft', 'You started a draft on your computer. Use it?', btn('Use it') + btn('Not now', 'btn-quiet')), placeholder: 'Reply' }) },
    { id: 'mention', name: 'Mentioning with @', r: composer({ menu: `<div class="menu" style="position:relative;width:auto;max-width:none;margin-bottom:var(--space-small)"><button>${icon('file', 'small')}<span>interviews.pdf</span><kbd>Source</kbd></button><button>${icon('folder', 'small')}<span>Interview questions</span><kbd>Project</kbd></button></div>`, text: 'Use @inter', caret: 1, focus: 1, send: 'on' }) },
  ];
  const composerFull = { id: 'composer-full', name: 'Writing full screen', note: 'Same text, same cursor. The button in the corner puts it back.',
    r: (c) => `<h1 class="visually-hidden">Write a message</h1><div class="dock" style="flex:1;display:flex;min-height:0"><div class="composer full">${composer({ text: longText + '\n\nThen list what you left out and why.', caret: 1, focus: 1, send: 'on', estimate: 'about $0.02', expand: 'full' }).replace(/^<div class="composer ">|<\/div>$/g, '')}</div></div>${keyboard(c.os)}<div class="homebar"></div>` };

  /* Extra conditions shown in their own rows */
  const pickBy = (id) => [].concat(home, thread, compare, diffs).find((s) => s.id === id);
  const large = ['home', 'thread', 'compare-answer', 'diff'].map((id) => Object.assign({}, pickBy(id), { id: id + '-200', name: pickBy(id).name + ', text at 200%', note: '', text: 2, star: 0 }));
  large.splice(2, 0, { id: 'composer-200', name: 'Composer, text at 200%', note: '', text: 2, r: pickBy('home-typing').r });
  const android = ['home', 'thread', 'thread-menu', 'diff'].map((id) => Object.assign({}, pickBy(id), { id: id + '-android', name: pickBy(id).name + ' on Android', note: '', size: 412, star: 0 }));

  const NAVBAR = '<svg viewBox="0 0 240 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M46 5 34 12l12 7z"/><circle cx="120" cy="12" r="7"/><rect x="193" y="5.5" width="13" height="13" rx="2"/></svg>';
  window.Screens = {
    NAVBAR,
    groups: [
      { id: 'differences', title: 'Differences', text: 'The signature. Start here.', items: diffs },
      { id: 'compare', title: 'Compare', items: compare },
      { id: 'thread', title: 'Thread', items: thread },
      { id: 'home', title: 'Home', items: home },
      { id: 'composer', title: 'Composer', items: [composerFull], strips: composers },
      { id: 'large', title: 'Text at 200%', text: 'Rows stack. Reading text doubles; headings grow half as fast, as both platforms do.', items: large },
      { id: 'android', title: 'Android, 412 wide', text: 'Same layout, type and colour. Back arrow, vertical menu, menu shape, sheet corners and 48 dp targets change.', items: android },
    ],
    composers, dock, sheet, pick, row, home: { bar: homeBar, cont, pinned, projects, recent, reach, editBar, editActions, editList, moveBody, account, empty, PROJECTS, PINNED, RECENT }, phone, th, ask, foot, chip, cmp, partial, LONG_TITLE,
    TITLE, WHY, FILE, M,
    /* Puts one screen on the page and measures its strands. */
    make(s, o) {
      const el = document.createElement('div');
      const size = s.size || o.size || 393;
      const os = size === 393 ? 'ios' : 'android';
      const t = s.text || o.text || 1;
      el.className = 'screen scaled' + (t >= 1.5 ? ' is-large' : t >= 1.15 ? ' is-mid' : '') + (s.cls ? ' ' + s.cls : '');
      if (s.nav) el.dataset.nav = s.nav;
      el.dataset.theme = o.theme; el.dataset.os = os; el.style.setProperty('--text-scale', t);
      el.innerHTML = P.statusbar(os) + (s.back ? `<div class="layer is-behind">${home[0].r({ os })}</div><div class="layer is-ahead">${s.r({ os })}</div><i class="back-edge" aria-hidden="true">${icon('backAndroid')}</i>` : s.r({ os }));
      if (s.nav) el.querySelectorAll('.homebar').forEach((h) => { h.innerHTML = NAVBAR; });
      return { el, size };
    },
    settle(el) {
      /* An open menu sits just above the button that opened it, whatever the phone or text size. */
      el.querySelectorAll('.menu[data-over]').forEach((m) => { const b = m.closest('.screen').querySelector('[aria-expanded="true"]'); if (!b) return; const sc = b.closest('.scroll'); if (sc) sc.scrollTop = sc.scrollHeight; const h = m.offsetParent, k = h.getBoundingClientRect().width / h.offsetWidth || 1; const over = m.closest('.screen').dataset.os === 'android' ? -b.offsetHeight : 6; m.style.bottom = `${(h.getBoundingClientRect().bottom - b.getBoundingClientRect().top) / k + over}px`; });
      /* The text menu sits above the first selected line, as both platforms place it. */
      el.querySelectorAll('.text-menu').forEach((m) => { const sc = m.closest('.screen'), s = sc.querySelector('.selection'); if (!s) return; const k = sc.getBoundingClientRect().width / sc.offsetWidth || 1, up = sc.getBoundingClientRect().top; const y = (s.getClientRects()[0].top - up) / k - m.offsetHeight - 8; m.style.top = `${y > 110 ? y : (s.getBoundingClientRect().bottom - up) / k + 24}px`; });
      P.drawStrands(el);
      el.querySelectorAll('[data-scroll]').forEach((x) => {
        if (x.dataset.scroll) x.scrollTop = x.dataset.scroll === 'end' ? x.scrollHeight : x.dataset.scroll[0] === '.' ? x.querySelector(x.dataset.scroll).offsetTop - x.offsetTop : +x.dataset.scroll;
        const m = x.querySelector('.passage.is-marked');
        const at = x.querySelector('mark.is-here'); if (at) { x.scrollTop = Math.max(0, at.getBoundingClientRect().top - x.getBoundingClientRect().top - x.clientHeight * 0.35); return; }
        if (m) x.scrollTop = Math.max(0, m.getBoundingClientRect().top - x.getBoundingClientRect().top - x.clientHeight * 0.35);
      });
    },
  };
})();
