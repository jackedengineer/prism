/* Prism: shared content, icons and renderers. Classic script, no build step.
   Every screen in index.html, directions.html, prototype.html and web.html is made from these parts. */
(function () {
  'use strict';

  /* ---------- Icons: our own, 24 px grid, 1.75 px line ---------- */
  const I = {
    back: '<path d="M15 4.5 7.5 12l7.5 7.5"/>',
    backAndroid: '<path d="M20 12H4.5M11 5.5 4.5 12l6.5 6.5"/>',
    more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></g>',
    moreAndroid: '<g fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></g>',
    plus: '<path d="M12 4.5v15M4.5 12h15"/>',
    mic: '<path d="M8.5 6.5a3.5 3.5 0 0 1 7 0v5a3.5 3.5 0 0 1-7 0zM5 11.5c0 4 3 6.5 7 6.5s7-2.5 7-6.5M12 18v3.5"/>',
    send: '<path d="M12 19.5v-15M5.5 11 12 4.5l6.5 6.5"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" stroke="none"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>',
    copy: '<path d="M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4"/>',
    check: '<path d="m4.5 12.5 5 5 10-11"/>',
    compare: '<path d="M4.5 3v8.5q0 8 8 8h8M9.5 3v5.5q0 6 6 6h5M14.5 3v2.5q0 4 4 4h2"/>',
    combine: '<path d="M4 4h4q4 0 4 4v12.5M20 4h-4q-4 0-4 4M12 3v5"/>',
    branch: '<path d="M7 2.5v19M7 14.5c0-5.5 10-3.5 10-12"/>',
    pin: '<path d="M8 3.5h8l-1 6 3 4H6l3-4zM12 13.5v7.5"/>',
    archive: '<path d="M3.5 4.5h17v4h-17zM5 8.5v11h14v-11M9.5 12.5h5"/>',
    clock: '<circle cx="12" cy="12" r="8.25"/><path d="M12 7v5.5l3.5 2"/>',
    draft: '<path d="M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5zM13.5 7l3.5 3.5"/>',
    alert: '<path d="M12 3.5 21.5 20h-19zM12 9.5v5"/><circle cx="12" cy="17.3" r="1.1" fill="currentColor" stroke="none"/>',
    close: '<path d="m5.5 5.5 13 13M18.5 5.5l-13 13"/>',
    down: '<path d="m5.5 9 6.5 6.5L18.5 9"/>',
    right: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
    expand: '<path d="M13.5 4.5h6v6M19.5 4.5l-6.5 6.5M10.5 19.5h-6v-6M4.5 19.5l6.5-6.5"/>',
    collapse: '<path d="M19.5 10.5h-6v-6M13.5 10.5l6.5-6.5M4.5 13.5h6v6M10.5 13.5 4 20"/>',
    file: '<path d="M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5"/>',
    camera: '<path d="M3.5 7.5h4l1.5-2.5h6l1.5 2.5h4v12h-17z"/><circle cx="12" cy="13" r="3.5"/>',
    photo: '<path d="M3.5 5h17v14h-17zM3.5 16l5-5 4 4 2.5-2.5 5.5 5.5"/>',
    source: '<path d="M5 3.5h12.5v17H5zM8.5 8h5.5M8.5 12h5.5M8.5 16h3"/>',
    retry: '<path d="M19 12a7 7 0 1 1-2-5L19.5 9M19.5 4v5h-5"/>',
    output: '<path d="M5 3.5h14v17l-7-4.5-7 4.5z"/>',
    share: '<path d="M12 15V3.5M7.5 7.5 12 3.5l4.5 4M5.5 12v8.5h13V12"/>',
    report: '<path d="M5.5 21.5v-17M5.5 5c5-3 8 2.5 13 0v9c-5 2.5-8-3-13 0"/>',
    latest: '<path d="M12 4v14M6 12.5l6 6 6-6"/>',
    offline: '<path d="M4 4l16 16M2.5 10a14 14 0 0 1 4-2.5M21.5 10a14 14 0 0 0-10.5-4M6 13.5a9 9 0 0 1 3.5-2M18 13.5a9 9 0 0 0-1.5-1"/><circle cx="12" cy="17.8" r="1.3" fill="currentColor" stroke="none"/>',
    temp: '<path d="M6 3.5h12M6 20.5h12M7.5 3.5c0 5 4.5 5.5 4.5 8.5s-4.5 3.5-4.5 8.5M16.5 3.5c0 5-4.5 5.5-4.5 8.5s4.5 3.5 4.5 8.5"/>',
    headings: '<path d="M4 6h16M8 12h12M8 18h12"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>',
    remember: '<path d="M5 3.5h14v17l-7-4.5-7 4.5zM12 7v5M9.5 9.5h5"/>',
    sidebar: '<path d="M3.5 5h17v14h-17zM9.5 5v14"/>',
    compose: '<path d="M19.5 12.5v7h-15v-15h7M10 14l.8-3.2L18 3.5l2.5 2.5-7.3 7.2z"/>',
    folder: '<path d="M3.5 5.5h6l2 2.5h9v11h-17z"/>',
    trash: '<path d="M4.5 6.5h15M9 6.5v-3h6v3M6.5 6.5l1 14h9l1-14"/>',
    phone: '<path d="M7 2.5h10v19H7zM10.5 18.5h3"/>',
    star: '<path d="m12 3.5 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.9l-5.3 3 1.2-6L3.4 9.8l6-.7z"/>',
    starOn: '<path d="m12 3.5 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.9l-5.3 3 1.2-6L3.4 9.8l6-.7z" fill="currentColor"/>',
    up: '<path d="m5.5 15 6.5-6.5 6.5 6.5"/>',
    minus: '<path d="M5 12h14"/>',
    undo: '<path d="M8.5 4.5 4 9l4.5 4.5M4 9h10a5.5 5.5 0 0 1 0 11H8"/>',
    external: '<path d="M13 4.5h6.5V11M19.5 4.5 11 13M17 14v5.5H4.5V7H10"/>',
    bold: '<path d="M7 4.5h6a3.6 3.6 0 0 1 0 7.2H7zM7 11.7h7a3.9 3.9 0 0 1 0 7.8H7z"/>',
    heading: '<path d="M6 4.5v15M18 4.5v15M6 12h12"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    versions: '<path d="M8 8h12v12H8zM4 16V4h12"/>',
    settings: '<path d="M3.5 7.5h9M17.5 7.5h3M3.5 16.5h3M11.5 16.5h9"/><circle cx="15" cy="7.5" r="2.5"/><circle cx="9" cy="16.5" r="2.5"/>',
    usage: '<path d="M4 20V12M10 20V4M16 20v-6M21 20H3"/>',
    plan: '<path d="M3 6h18v12H3zM3 10h18M6.5 14.5h4"/>',
    mail: '<path d="M3 5.5h18v13H3zM3 6l9 7 9-7"/>',
    bell: '<path d="M6 16.5V10a6 6 0 0 1 12 0v6.5l1.5 1.5h-15zM10 20.5h4"/>',
    keyboard: '<path d="M2.5 6h19v12h-19zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7.5 14.5h9"/>',
  };
  function icon(name, cls) {
    return `<svg class="icon ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${I[name] || ''}</svg>`;
  }

  /* Strand mark. One bar per answer in the set; the answer it names is tall and solid.
     Identity is the place in the row, so it needs no colour and no logo. */
  function mark(on, n, label) {
    const set = [].concat(on);
    let bars = '', x = 0;
    for (let i = 0; i < n; i++) {
      const yes = set.includes(i), wide = yes ? 4 : 2;
      bars += `<rect class="${yes ? 'bar-on' : 'bar-off'}" x="${x}" y="0" width="${wide}" height="13"/>`;
      x += wide + 2;
    }
    const w = x - 2;
    const a = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
    return `<svg class="mark" viewBox="0 0 ${w} 13" ${a}>${bars}</svg>`;
  }

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  /* A long file name is shortened in the middle, because the end tells versions apart. */
  const breakName = (n) => esc(n).replace(/([_-])(?=\w)/g, '$1<wbr>');
  const fileName = (n) => (n.length < 17 ? esc(n) : `<span class="visually-hidden">${esc(n)}</span><span class="fname" aria-hidden="true" title="${esc(n)}"><span>${esc(n.slice(0, -Math.min(14, n.length >> 1)))}</span><span>${esc(n.slice(-Math.min(14, n.length >> 1)))}</span></span>`);

  /* ---------- Content ---------- */
  /* `best` never repeats between models. `typical` is the usual price of one answer, in dollars. All prices are invented. */
  const MODELS = {
    sonnet: { name: 'Claude Sonnet 5.5', maker: 'Claude', short: 'Sonnet 5.5', nick: 'Sonnet', time: '9.4 s', cost: '$0.03', co: 'anthropic', best: 'Careful reading and everyday writing', typical: 0.02, can: ['images', 'pdfs', 'web', 'private'] },
    sol: { name: 'GPT-6.2 Sol', maker: '', short: 'GPT-6.2 Sol', nick: 'Sol', time: '7.1 s', cost: '$0.04', co: 'openai', best: 'Argues a position and commits to it', typical: 0.03, can: ['images', 'pdfs', 'web'] },
    carbon: { name: 'Gemini 4 Carbon', maker: '', short: 'Gemini 4 Carbon', nick: 'Carbon', time: '8.8 s', cost: '$0.03', co: 'google', best: 'Long files, careful with numbers', typical: 0.02, can: ['images', 'pdfs', 'web'] },
    haiku: { name: 'Claude Haiku 5.5', maker: 'Claude', short: 'Haiku 5.5', nick: 'Haiku', time: '3.2 s', cost: '$0.01', co: 'anthropic', best: 'Quick second look', typical: 0.004, can: ['images', 'private'] },
    opus: { name: 'Claude Opus 5.5', maker: 'Claude', short: 'Opus 5.5', nick: 'Opus', time: '31 s', cost: '$0.15', co: 'anthropic', best: 'Hard problems with many steps', typical: 0.15, can: ['images', 'pdfs', 'web', 'private'] },
    luna: { name: 'GPT-6.2 Luna', maker: '', short: 'GPT-6.2 Luna', nick: 'Luna', time: '4.0 s', cost: '$0.01', co: 'openai', best: 'Tables, forms and tidy data', typical: 0.006, can: ['images', 'web'] },
    argon: { name: 'Gemini 4 Argon', maker: '', short: 'Gemini 4 Argon', nick: 'Argon', time: '3.6 s', cost: '$0.01', co: 'google', best: 'Photos, scans and handwriting', typical: 0.005, can: ['images', 'pdfs'] },
    mistral: { name: 'Mistral Large 4', maker: '', short: 'Mistral Large 4', nick: 'Mistral', time: '6.2 s', cost: '$0.02', co: 'mistral', best: 'French, German and Spanish', typical: 0.01, can: ['pdfs', 'private'] },
  };
  const COMPANIES = {
    anthropic: { name: 'Anthropic', makes: 'Claude models' },
    openai: { name: 'OpenAI', makes: 'GPT models' },
    google: { name: 'Google', makes: 'Gemini models' },
    mistral: { name: 'Mistral', makes: 'Mistral models' },
  };
  /* The estimate, the receipt and the balance all read this one list, so they can't disagree.
     file: the 22-page source is read. follow: a reply in a thread that already read it. short: no file. */
  const PRICE = {
    sonnet: { file: 0.03, follow: 0.02, short: 0.007, extra: 0.04 },
    sol: { file: 0.04, follow: 0.03, short: 0.009, extra: 0.05 },
    carbon: { file: 0.03, follow: 0.02, short: 0.006, extra: 0.03 },
    haiku: { file: 0.01, follow: 0.006, short: 0.002, extra: 0.01 },
    opus: { file: 0.15, follow: 0.1, short: 0.04, extra: 0.2 },
    luna: { file: 0.01, follow: 0.008, short: 0.003, extra: 0.01 },
    argon: { file: 0.01, follow: 0.007, short: 0.003, extra: 0.01 },
    mistral: { file: 0.02, follow: 0.01, short: 0.005, extra: 0.02 },
  };
  const money = (x) => (x < 0.0095 ? 'under $0.01' : '$' + x.toFixed(2));
  const about = (x) => (x < 0.0095 ? 'under $0.01' : 'about $' + x.toFixed(2));
  /* First choice, then who stands in when that company isn't allowed. */
  const MODE_MODEL = { Fast: ['haiku', 'luna', 'argon'], Balanced: ['sonnet', 'sol', 'carbon'], Deep: ['opus', 'sol', 'carbon'] };
  /* Who answers, why, and for how much. `mode` is a mode name, a model id, or a list of ids. */
  function plan(mode, kind, allowed) {
    const best = (m) => MODE_MODEL[m].find((id) => !allowed || allowed.includes(MODELS[id].co)) || MODE_MODEL[m][0];
    const ids = Array.isArray(mode) ? mode : [MODELS[mode] ? mode : best(MODE_MODEL[mode] ? mode : kind === 'short' ? 'Fast' : 'Balanced')];
    const cost = ids.reduce((t, id) => t + PRICE[id][kind], 0), max = ids.reduce((t, id) => t + PRICE[id][kind] + PRICE[id].extra, 0);
    const why = mode === 'Auto' ? { file: ['22-page source', 'needs careful reading'], follow: ['follow-up', 'same source'], short: ['Short question'] }[kind] : MODE_MODEL[mode] ? [`You chose ${mode}`] : ['You chose it'];
    return { ids, id: ids[0], cost, max, why, estimate: about(cost), upTo: 'up to $' + Math.max(0.01, max).toFixed(2) };
  }

  /* Inline notation: [1] is a citation, <<id|words>> is a passage the differences can point to. */
  const ANSWERS = {
    sonnet: [
      { t: 'lead', x: 'Charge by usage, with a monthly minimum.' },
      { t: 'ul', items: [
        'Nine of twelve people described their use as “bursty”. <<s1|Seat pricing would make quiet months feel wasted.>> [1]',
        'Three finance leads said an unpredictable bill would stop the purchase. <<s2|A minimum plus a cap addresses that.>> [2]',
        'Nobody mentioned seats until asked. [3]'] },
      { t: 'p', x: 'The weak spot: all twelve are small companies. Check with two larger ones before you publish prices.' },
    ],
    sol: [
      { t: 'lead', x: 'Charge by usage and leave out a minimum for now.' },
      { t: 'ul', items: [
        'Nine of twelve people said their use is bursty, so <<g1|any fixed charge will feel unfair>> in a quiet month. [1]',
        'A minimum is <<g2|another thing to explain>> on a pricing page, and you have no evidence people would accept one.',
        'Offer a spending cap instead. It answers the finance worry directly. [2]'] },
      { t: 'p', x: 'Revisit a minimum once you have three months of real bills.' },
    ],
    carbon: [
      { t: 'lead', x: 'Start with seats, then move to usage.' },
      { t: 'ul', items: [
        'Three finance leads said an unpredictable bill would stop the purchase. They are the ones who sign. [2]',
        'Seats are <<c1|easy to budget and easy to explain>> while the product is new.',
        'Bursty use is real, but people describe it as a habit, not as a reason they would refuse to pay. [1]'] },
      { t: 'p', x: 'Plan the change to usage for the second year, and say so early.' },
    ],
    haiku: [
      { t: 'lead', x: 'Offer both, and let buyers pick.' },
      { t: 'ul', items: [
        'The notes show two groups: people who use it in bursts, and finance leads who want a fixed number. [1]',
        '<<h1|Two plans cost less than one wrong plan>> while you are still learning. [2]'] },
      { t: 'p', x: 'Drop the weaker plan after one quarter.' },
    ],
    opus: [
      { t: 'lead', x: 'Charge by usage, and keep the minimum small enough to forget.' },
      { t: 'ul', items: [
        'People described busy weeks and empty months, so <<o1|usage is the pattern they already live with>>. [1]',
        'The finance leads need a number they can put in a budget. <<o2|A small minimum gives them one without hurting anyone.>> [2]',
        'Publish the cap beside the price, not in the small print.'] },
      { t: 'p', x: 'What would change my mind: two larger companies asking for seats before you mention them.' },
    ],
    luna: [
      { t: 'lead', x: 'Charge by usage, billed monthly.' },
      { t: 'ul', items: [
        'Nine of the twelve interviews say “bursty”. <<l1|Usage matches the way they already work.>> [1]',
        'Leave out a minimum for now: <<l2|nobody in the notes asks for a floor>>. [2]'] },
      { t: 'p', x: 'Add a cap, and show last month’s bill beside this month’s.' },
    ],
    argon: [
      { t: 'lead', x: 'Start with seats and let people change them monthly.' },
      { t: 'ul', items: [
        '<<a1|Finance can forecast a seat.>> They can’t forecast a busy week. [2]',
        'Bursty teams can drop seats in a quiet month. [1]'] },
      { t: 'p', x: 'Move to usage when you can show three months of real numbers.' },
    ],
    mistral: [
      { t: 'lead', x: 'Charge by usage, with a floor of $20.' },
      { t: 'ul', items: [
        'People kept reaching for the same idea: <<m1|pay for what you use>>. [1]',
        '<<m2|A floor keeps very small accounts worth serving>>, and finance leads can budget for it. [2]'] },
      { t: 'p', x: 'Write the floor and the cap in the same sentence.' },
    ],
    nofile: [
      { t: 'lead', x: 'I don’t have the interview notes, so I can’t tell you.' },
      { t: 'p', x: 'Add interviews.pdf, or paste the parts about price, and ask again.' },
    ],
    follow: [
      { t: 'lead', x: 'Larger companies would change the minimum, not the model.' },
      { t: 'p', x: 'Ask them two things: who approves a bill that changes every month, and whether a cap would be enough for that person. If the answer is a cap, keep usage pricing and drop the minimum.' },
    ],
    /* The prototype says plainly when it has nothing to answer with. */
    stock: [
      { t: 'lead', x: 'This is a stand-in answer.' },
      { t: 'p', x: 'The prototype has one real conversation in it. Start a new thread, add interviews.pdf with the plus button and ask about pricing to see a full answer with its sources.' },
    ],
    combined: [
      { t: 'lead', x: 'Charge by usage with a spending cap, and test the minimum before you commit to it.' },
      { t: 'ul', items: [
        'All three answers accept that use is bursty and that finance leads fear surprise bills. {0,1,2}',
        'They split on the minimum. Sonnet wants one for predictability, while Sol sees no evidence that customers would accept it. {0,1}',
        'Carbon prefers seats because finance leads sign the contract. A cap meets that concern without charging for quiet months. {2}'] },
      { t: 'p', x: 'Next step: show two prices to the three finance leads, one with a minimum and one without.' },
    ],
  };

  const DIFF3 = {
    models: ['sonnet', 'sol', 'carbon'],
    topics: [
      { id: 'first', q: 'Seats or usage first?', positions: [
        { w: 'Usage', by: [
          { m: 'sonnet', p: 's1', quote: 'Seat pricing would make quiet months feel wasted' },
          { m: 'sol', p: 'g1', quote: 'any fixed charge will feel unfair' }] },
        { w: 'Seats', by: [{ m: 'carbon', p: 'c1', quote: 'easy to budget and easy to explain' }] }] },
      { id: 'min', q: 'Set a minimum?', positions: [
        { w: 'Yes', by: [{ m: 'sonnet', p: 's2', quote: 'A minimum plus a cap addresses that' }] },
        { w: 'No', by: [{ m: 'sol', p: 'g2', quote: 'another thing to explain' }] }],
        none: ['carbon'] },
    ],
    agree: ['People’s use is bursty', 'Finance leads fear surprise bills'],
  };
  const DIFF2 = {
    models: ['sonnet', 'sol'],
    topics: [{ id: 'min', q: 'Set a minimum?', positions: DIFF3.topics[1].positions }],
    agree: ['Charge by usage', 'Offer a spending cap', 'People’s use is bursty'],
  };
  const DIFF4 = {
    models: ['sonnet', 'sol', 'carbon', 'haiku'],
    topics: [
      { id: 'first', q: 'Seats or usage first?', positions: [
        DIFF3.topics[0].positions[0], DIFF3.topics[0].positions[1],
        { w: 'Both at once', by: [{ m: 'haiku', p: 'h1', quote: 'Two plans cost less than one wrong plan' }] }] },
      { id: 'min', q: 'Set a minimum?', positions: DIFF3.topics[1].positions, none: ['carbon', 'haiku'] },
    ],
    agree: DIFF3.agree,
  };

  /* Differences for any set of two to four. Only topics where somebody disagrees are kept. */
  const EVERYONE = [
    { id: 'first', q: 'Seats or usage first?', positions: [
      { w: 'Usage', by: [...DIFF3.topics[0].positions[0].by, { m: 'opus', p: 'o1', quote: 'usage is the pattern they already live with' }, { m: 'luna', p: 'l1', quote: 'Usage matches the way they already work' }, { m: 'mistral', p: 'm1', quote: 'pay for what you use' }] },
      { w: 'Seats', by: [...DIFF3.topics[0].positions[1].by, { m: 'argon', p: 'a1', quote: 'Finance can forecast a seat' }] }, DIFF4.topics[0].positions[2]] },
    { id: 'min', q: 'Set a minimum?', positions: [
      { w: 'Yes', by: [...DIFF3.topics[1].positions[0].by, { m: 'opus', p: 'o2', quote: 'A small minimum gives them one without hurting anyone' }, { m: 'mistral', p: 'm2', quote: 'A floor keeps very small accounts worth serving' }] },
      { w: 'No', by: [...DIFF3.topics[1].positions[1].by, { m: 'luna', p: 'l2', quote: 'nobody in the notes asks for a floor' }] }] },
  ];
  function diffFor(ids) {
    if (ids.join() === 'sonnet,sol') return DIFF2;
    if (ids.join() === 'sonnet,sol,carbon') return DIFF3;
    const topics = EVERYONE.map((t) => {
      const positions = t.positions.map((p) => ({ w: p.w, by: ids.flatMap((m) => p.by.filter((b) => b.m === m)) })).filter((p) => p.by.length);
      return { id: t.id, q: t.q, positions, none: ids.filter((m) => !positions.some((p) => p.by.some((b) => b.m === m))) };
    });
    const agree = [...topics[0].positions.length === 1 ? ['Charge by usage'] : [], ...DIFF3.agree];
    return { models: ids, topics: topics.filter((t) => t.positions.length > 1), agree };
  }
  function combineFor(ids) {
    if (ids.join() === 'sonnet,sol,carbon') return ANSWERS.combined;
    const all = ids.map((_, i) => i).join(), d = diffFor(ids), n = (m) => MODELS[m].nick;
    const list = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]);
    return [
      { t: 'lead', x: 'Charge by usage with a spending cap, and test the minimum before you commit to it.' },
      { t: 'ul', items: [`${ids.length === 2 ? 'Both' : `All ${count(ids.length)}`} answers accept that use is bursty and that finance leads fear surprise bills. {${all}}`,
        ...d.topics.map((t) => `${t.q} ${t.positions.map((p) => `${p.w}, for ${list(p.by.map((b) => n(b.m)))}`).join('. ')}. {${t.positions.flatMap((p) => p.by.map((b) => ids.indexOf(b.m))).sort().join()}}`)] },
      { t: 'p', x: 'Next step: show two prices to the three finance leads, one with a minimum and one without.' },
    ];
  }

  const USER_TEXT = 'Read the interview notes and tell me whether we should charge per seat or by usage. Be direct.';

  /* ---------- Text rendering ---------- */
  function inline(s, o) {
    o = o || {};
    const n = o.n || 3;
    return esc(s)
      .replace(/&lt;&lt;(\w+)\|(.*?)&gt;&gt;/g, (_, id, w) => `<span class="passage${o.hl === id ? ' is-marked' : ''}" data-passage="${id}">${w}</span>`)
      .replace(/ \[(\d+)\]/g, (_, d) => `<span class="keep">&nbsp;<button class="cite" data-cite="${d}" aria-label="Source ${d}">${d}</button></span>`)
      .replace(/ \{([\d,]+)\}/g, (_, d) => {
        const set = d.split(',').map(Number);
        const names = set.map((i) => MODELS[(o.models || DIFF3.models)[i]].nick).join(', ');
        return `<span class="keep">&nbsp;<button class="cite cite-strand" data-from="${d}" aria-label="From ${names}">${mark(set, n)}</button></span>`;
      })
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }
  function block(b, o) {
    switch (b.t) {
      case 'lead': return `<p class="lead" role="heading" aria-level="3">${inline(b.x, o)}</p>`;
      case 'p': return `<p>${inline(b.x, o)}</p>`;
      case 'h': return `<h3>${inline(b.x, o)}</h3>`;
      case 'ul': return `<ul>${b.items.map((i) => `<li>${inline(i, o)}</li>`).join('')}</ul>`;
      case 'ol': return `<ol>${b.items.map((i) => `<li>${inline(i, o)}</li>`).join('')}</ol>`;
      case 'code': return code(b);
      case 'table': return table(b);
      case 'raw': return b.x;
    }
    return '';
  }
  const prose = (blocks, o) => `<div class="prose"${o && o.rtl ? ' dir="rtl" lang="ar"' : ''}>${blocks.map((b) => block(b, o)).join('')}</div>`;

  function code(b) {
    const lines = b.x.split('\n');
    const shown = b.max && lines.length > b.max ? lines.slice(0, b.max) : lines;
    const hidden = lines.length - shown.length;
    const html = shown.map((l) => esc(l)
      .replace(/^([^/-]*)\b(const|return|function|import|export|CREATE INDEX|CREATE TABLE|SELECT|WHERE)\b/g, '$1<b>$2</b>')
      .replace(/\b(from|FROM|USING|ON) /, '<b>$1</b> ')
      .replace(/(\/\/.*|^-- .*)$/, (c) => `<i>${c.replace(/<\/?b>/g, '')}</i>`)).join('\n');
    return `<figure class="code"><figcaption><span>${esc(b.name)}</span><button class="icon-btn" aria-label="Open full screen">${icon('expand', 'small')}</button><button class="icon-btn" data-copy aria-label="Copy code">${icon('copy', 'small')}</button></figcaption><pre tabindex="0"><code>${html}</code></pre>${hidden ? `<button class="code-more">Show all ${lines.length} lines</button>` : ''}</figure>`;
  }
  function table(b) {
    return `<figure class="table"><figcaption><span>${esc(b.name)}</span><button class="icon-btn" aria-label="Open full screen">${icon('expand', 'small')}</button><button class="icon-btn" aria-label="Copy table">${icon('copy', 'small')}</button></figcaption><div class="table-scroll" tabindex="0" role="region" aria-label="${esc(b.name)}, scrolls sideways"><table><thead><tr>${b.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c, i) => i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div></figure>`;
  }

  /* ---------- Parts ---------- */
  const iconBtn = (name, label, cls, attrs) => `<button class="icon-btn ${cls || ''}" aria-label="${label}" ${attrs || ''}>${icon(name)}</button>`;

  function statusbar(os, time) {
    return `<div class="statusbar" aria-hidden="true"><span>${time || '9:41'}</span>${os === 'ios' ? '<i class="island"></i>' : '<i class="lens"></i>'}<svg viewBox="0 0 64 14" fill="currentColor"><path d="M0 9h3v4H0zM5 6.5h3V13H5zM10 4h3v9h-3zM15 1h3v12h-3z"/><path d="M30.5 13 23 5a11 11 0 0 1 15 0z"/><path d="M44.5 1.5h15v10h-15z" fill="none" stroke="currentColor"/><path d="M46.5 3.5h9v6h-9zM61 4.5h1.8v4H61z"/></svg></div>`;
  }

  function header(o, os) {
    const back = os === 'android' ? 'backAndroid' : 'back';
    const more = os === 'android' ? 'moreAndroid' : 'more';
    return `<header class="bar">${o.back === false ? '' : iconBtn(back, o.backLabel || 'Back', '', 'data-act="back"')}<span class="as-heading" role="heading" aria-level="1"><button class="bar-title" data-act="headings"><strong>${esc(o.title)}</strong>${o.sub ? `<span>${o.subIcon ? icon(o.subIcon, 'small') : ''}${esc(o.sub)}</span>` : ''}</button></span>${o.right === false ? '' : iconBtn(more, 'Thread menu', '', 'data-act="thread-menu"')}</header>`;
  }

  function message(text, o) {
    o = o || {};
    return `<div class="you ${o.cls || ''}"${o.rtl ? ' dir="rtl" lang="ar"' : ''}><h2 class="visually-hidden" lang="en">You asked</h2><p>${esc(text)}</p>${o.file ? `<button class="filechip">${icon('file', 'small')}<span>${fileName(o.file[0])}</span><small dir="ltr">${o.file[1]}</small></button>` : ''}${o.state ? `<p class="you-state">${o.state}</p>` : ''}</div>`;
  }

  function receipt(m, why, cost, o) {
    const M = typeof m === 'string' ? MODELS[m] : m;
    const w = [].concat(why);
    const name = M.maker && !o?.full ? `<span class="wide">${M.maker} </span>${M.short}` : M.name;
    return `<button class="receipt" data-act="receipt" aria-label="Receipt: ${M.name}. ${w.join(', ')}. ${cost}"><span class="r-model">${name}</span><span class="r-why">${esc(w[0])}${w[1] ? `<span class="wide">, ${esc(w[1])}</span>` : ''}</span><span class="r-cost">${cost}</span></button>`;
  }
  function actions(os, o) {
    o = o || {};
    return `<div class="actions">${iconBtn('copy', 'Copy answer', '', 'data-act="copy"')}<button class="text-btn" data-act="compare">${icon('compare')}<span>Compare</span></button>${iconBtn(os === 'android' ? 'moreAndroid' : 'more', 'More: retry, edit, branch, save, share, report', o.menuOpen ? 'is-pressed' : '', `data-act="answer-menu" aria-haspopup="menu" aria-expanded="${!!o.menuOpen}"`)}</div>`;
  }

  function composer(o) {
    o = Object.assign({ placeholder: 'Ask anything', mode: 'Auto', send: 'off' }, o);
    const send = o.send === 'stop'
      ? `<button class="send is-stop" data-act="stop" aria-label="Stop answering">${icon('stop')}</button>`
      : `<button class="send" data-act="send" aria-label="Send" ${o.send === 'off' ? 'disabled' : ''}>${icon('send')}</button>`;
    const field = o.live
      ? `<textarea class="field" rows="1" placeholder="${o.placeholder}" aria-label="${o.placeholder}" enterkeyhint="enter"></textarea>`
      : `<div class="field ${o.text ? '' : 'is-empty'} ${o.tall ? 'is-tall' : ''}">${o.text ? `<span>${esc(o.text)}</span>` : o.placeholder}${o.interim ? `<span class="interim"> ${esc(o.interim)}</span>` : ''}${o.caret ? '<i class="caret"></i>' : ''}</div>`;
    const row = o.dictating
      ? `<div class="composer-row">${iconBtn('close', 'Cancel dictation')}<span class="listening">Listening, ${o.dictating}</span><span class="grow"></span><button class="text-btn is-solid" data-act="dictate">${icon('stop')}<span>Done</span></button></div>`
      : `<div class="composer-row">${iconBtn('plus', 'Add a file, photo or source', '', 'data-act="add"')}<button class="mode" data-act="mode"><span>${esc(o.mode)}</span>${icon('down', 'small')}</button><span class="grow"></span>${o.estimate ? `<button class="estimate ${o.estimateLoud ? 'is-loud' : ''}" data-act="estimate">${o.estimate}</button>` : ''}${o.send === 'stop' ? '' : iconBtn('mic', 'Dictate', '', 'data-act="dictate"')}${send}</div>`;
    return `<div class="composer ${o.cls || ''}">${o.menu || ''}${o.note || ''}<div class="composer-box ${o.focus ? 'is-focused' : ''}">${o.expand ? iconBtn(o.expand === 'full' ? 'collapse' : 'expand', o.expand === 'full' ? 'Shrink' : 'Write full screen', 'expand-btn') : ''}${o.chips ? `<div class="chips">${o.chips}</div>` : ''}${field}${row}</div></div>`;
  }
  const note = (kind, ic, html, btns) => `<div class="note note-${kind}" role="status">${ic ? icon(ic, 'small') : ''}<p>${html}</p>${btns ? `<div class="note-actions">${btns}</div>` : ''}</div>`;
  const btn = (label, cls, attrs) => `<button class="btn ${cls || ''}" ${attrs || ''}>${label}</button>`;

  /* ---------- Compare ---------- */
  function railItem(o) {
    return `<button class="rail-item ${o.on ? 'is-on' : ''}" data-state="${o.state}" data-model="${o.id}" role="tab" aria-selected="${!!o.on}" aria-label="${o.label}"><i class="line" aria-hidden="true"></i><span class="rail-name">${o.mark || ''}${o.name}</span><span class="rail-sub">${o.sub}</span></button>`;
  }
  const STATE_WORD = { waiting: 'Waiting', writing: 'Writing', failed: 'Failed', stopped: 'Stopped' };
  function rail(o) {
    const n = o.models.length;
    const topic = o.topic && o.diff.topics.find((t) => t.id === o.topic);
    const done = o.models.filter((m) => m.state === 'done').length;
    const settled = o.models.every((m) => m.state !== 'waiting' && m.state !== 'writing');
    let items = railItem({
      id: 'diff', on: o.view === 'diff', state: o.diffState === 'ready' ? 'done' : 'waiting', name: 'Differences',
      sub: o.diffSub || (settled ? (o.diffState === 'ready' ? `${o.diff.topics.length} ${o.diff.topics.length === 1 ? 'topic' : 'topics'}` : o.diffState === 'agree' ? 'They agree' : o.diffState === 'failed' ? 'Not ready' : o.diffState === 'alone' ? 'Needs two' : 'Working') : done >= 2 ? 'Show now' : 'After all finish'),
      label: 'Differences',
    });
    o.models.forEach((m, i) => {
      const M = MODELS[m.id];
      let sub = m.state === 'done' ? (n > 3 ? M.time : `${M.time}<span class="dot"> · </span><span>${m.cost || M.cost}</span>`) : STATE_WORD[m.state];
      if (topic) {
        const pos = topic.positions.find((p) => p.by.some((b) => b.m === m.id));
        sub = pos ? pos.w : 'Not discussed';
      }
      items += railItem({ id: m.id, on: o.view === m.id, state: m.state, name: M.nick, mark: mark(i, n), sub, label: `${M.name}, ${sub.replace(/<[^>]+>/g, '').replace(' · ', ', ')}` });
    });
    const cur = o.view === 'diff' ? 'Differences' : MODELS[o.view].name;
    return `<div class="rail ${n > 3 ? 'is-dense' : ''}" role="tablist" aria-label="Answers">${items}</div><button class="rail-pick" aria-haspopup="dialog"><span><strong>${cur}</strong><small>${o.view === 'diff' ? `From ${n} answers` : `Answer ${o.models.findIndex((m) => m.id === o.view) + 1} of ${n}`}</small></span>${icon('down')}</button>`;
  }
  const done = (o) => `${o.models.filter((m) => m.state === 'done').length} of ${o.models.length}`;
  function choose(o) {
    const sel = MODELS[o.selected || 'sonnet'];
    const topic = o.topic && o.diff.topics.find((t) => t.id === o.topic);
    const cur = o.view !== 'diff' && o.models.find((m) => m.id === o.view);
    let primary;
    if (o.view === 'diff' && o.diffState === 'ready') primary = `<button class="btn btn-main" data-act="combine"><span>Combine<small>${sel.short}, ${o.combineCost || 'about $0.04'}</small></span></button>`;
    else if (o.view === 'diff' && o.diffState === 'agree') primary = `<button class="btn btn-main" data-act="keep"><span>Keep ${sel.nick}</span></button>`;
    else if (o.view === 'diff') primary = `<button class="btn btn-main" disabled><span>Combine<small>${o.diffState === 'failed' ? 'Needs differences' : o.diffState === 'alone' ? 'Needs two answers' : 'When ready'}</small></span></button>`;
    else if (cur && (cur.state === 'failed' || cur.state === 'waiting')) primary = `<button class="btn btn-main" disabled><span>Keep this</span></button>`;
    else primary = `<button class="btn btn-main" data-act="keep"><span>Keep this</span></button>`;
    return `<div class="choose">${topic ? `<button class="topicbar" data-act="untopic">${icon('back', 'small')}<span>Differences</span><strong>${esc(topic.q)}</strong></button>` : ''}${o.now ? `<button class="topicbar is-offer" data-act="diff-now">${icon('compare', 'small')}<strong>Show differences now</strong><small>${done(o)}, under $0.01</small></button>` : ''}${rail(o)}<div class="choose-row"><button class="reply" data-act="reply" aria-label="Reply to ${sel.name}">${icon('compose')}<span>Reply to ${sel.nick}</span></button>${primary}</div></div>`;
  }

  function strandsBox(total) { return `<svg class="strands" data-total="${total}" aria-hidden="true"></svg>`; }
  function topicHTML(t, total) {
    const rows = t.positions.map((p) => `<div class="position" data-strands="${p.by.length}"><h4 class="position-word">${esc(p.w)}</h4>${p.by.map((b) => `<button class="quote" data-topic="${t.id}" data-model="${b.m}" data-passage-ref="${b.p}" aria-label="${MODELS[b.m].nick}: ${esc(b.quote)}. Opens the answer at this passage."><span class="who">${MODELS[b.m].nick}</span><q>${esc(b.quote)}</q></button>`).join('')}</div>`).join('');
    const none = t.none && t.none.length ? `<div class="position is-none" data-strands="${t.none.length}" data-none><p class="position-none">${t.none.map((m) => MODELS[m].nick).join(', ')} <span>${t.none.length > 1 ? 'don’t' : 'doesn’t'} discuss it</span></p></div>` : '';
    return `<section class="topic" data-topic-id="${t.id}"><h3 class="topic-q">${esc(t.q)}</h3><div class="topic-body">${strandsBox(total)}${rows}${none}</div></section>`;
  }
  function agreeHTML(list, total, title) {
    return `<section class="topic topic-agree"><h3 class="topic-q">${title || 'They agree'}</h3><div class="topic-body">${strandsBox(total)}<div class="position" data-strands="${total}"><ul class="agree">${list.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div></div></section>`;
  }
  function openersHTML(models, total) {
    return `<section class="topic openers"><div class="topic-body">${strandsBox(total)}${models.map((m) => {
      const M = MODELS[m.id];
      const x = m.state === 'done' ? `<p class="opener">${(m.blocks || ANSWERS[m.id])[0].x}</p>` : `<p class="opener is-off">${m.state === 'failed' ? 'Didn’t finish' : STATE_WORD[m.state]}</p>`;
      return `<div class="position" data-strands="1" ${m.state === 'done' ? '' : 'data-none'}><button class="opener-btn" data-model="${m.id}"><span class="who">${M.nick}</span>${x}</button></div>`;
    }).join('')}</div></section>`;
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const count = (n) => ['no', 'one', 'two', 'three', 'four', 'five'][n] || n;
  function differences(o) {
    const d = o.diff, n = d.models.length;
    const left = o.models.filter((m) => m.state === 'waiting' || m.state === 'writing').length;
    if (o.diffState === 'waiting') return `<div class="diff"><h2 class="diff-title">${cap(count(left))} ${left === 1 ? 'answer' : 'answers'} still to come.</h2>${openersHTML(o.models, n)}<p class="diff-foot">Differences are worked out when every answer has finished.</p></div>`;
    if (o.diffState === 'working') return `<div class="diff is-working"><h2 class="diff-title">Finding where they differ</h2>${openersHTML(o.models, n)}<p class="diff-foot">Each answer’s first line, while you wait.</p></div>`;
    if (o.diffState === 'alone') return `<div class="diff"><h2 class="diff-title">Differences need two answers.</h2><p class="diff-text">Try the one that failed again, or keep the answer you have.</p>${openersHTML(o.models, n)}</div>`;
    if (o.diffState === 'failed') return `<div class="diff"><h2 class="diff-title">Differences didn’t work this time.</h2><p class="diff-text">The answers are complete. Here is how each one starts.</p>${openersHTML(o.models, n)}<p class="diff-retry">${btn('Try again, under $0.01')}</p></div>`;
    if (o.diffState === 'agree') return `<div class="diff"><h2 class="diff-title">These answers agree.</h2>${agreeHTML(o.agree || ['Use a GiST index on the range', 'Query it with the overlap operator', 'Leave out a separate index on the start date'], n, n === 2 ? 'Both say' : `All ${count(n)} say`)}<p class="diff-foot">Nothing to settle. Keep the one that reads best.</p></div>`;
    const t = d.topics.length;
    return `<div class="diff"><h2 class="diff-title">They differ on ${count(t)} ${t === 1 ? 'thing' : 'things'}.</h2>${o.add ? `<button class="add-late">${icon('plus', 'small')}<span>Add ${MODELS[o.add === 1 || o.add === true ? 'carbon' : o.add].name}</span><small>under $0.01</small></button>` : ''}${d.topics.map((x) => topicHTML(x, n)).join('')}${agreeHTML(d.agree, n)}<p class="diff-foot">Worked out by a small, fast model from these ${count(n)} answers, under $0.01. <button class="link" data-act="report-diff">Report</button></p></div>`;
  }
  function comparedAnswer(id, o) {
    const i = o.models.findIndex((m) => m.id === id), m = o.models[i], M = MODELS[id];
    const meta = m.state === 'done' ? `${M.time} · ${m.cost || M.cost}` : STATE_WORD[m.state];
    let body;
    if (m.state === 'failed') body = `<div class="inline-error" role="status">${icon('alert', 'small')}<p>${M.name} stopped before it wrote anything. You weren’t charged.</p>${btn('Try again, ' + about(PRICE[id].file), '', `data-act="again" data-model="${id}"`)}</div>`;
    else if (m.state === 'waiting') body = `<p class="quiet-line">Waiting for ${M.name} to start.</p>`;
    else body = m.partial ? prose(m.partial, { n: o.models.length }) : prose(m.blocks || ANSWERS[id], { hl: o.hl, n: o.models.length });
    return `<article class="compared"><div class="compared-head">${mark(i, o.models.length)}<strong role="heading" aria-level="2">${M.name}</strong><span>${meta}</span></div>${body}${m.state === 'done' ? `<div class="actions">${iconBtn('copy', 'Copy answer', '', 'data-act="copy"')}${iconBtn(o.os === 'android' ? 'moreAndroid' : 'more', 'More: retry, save, share, report', '', 'data-act="answer-menu"')}</div>` : ''}</article>`;
  }

  /* Where a thread splits: one strand carries on to the answer, the others turn aside. */
  function branchPoint(i, n, label, o) {
    return `<button class="branchpoint" data-act="${(o && o.act) || 'differences'}"><svg class="strands-side" data-kept="${i}" data-total="${n}" aria-hidden="true"></svg><span>${label}</span><small>${(o && o.sub) || 'See differences'}</small></button>`;
  }

  /* ---------- Strand drawing. Measured from the laid-out text, as onLayout does on the phone. ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  function px(el, name) {
    const probe = document.createElement('i');
    probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name})`;
    el.appendChild(probe); const w = probe.getBoundingClientRect().width; probe.remove(); return w;
  }
  function scaleOf(el) { const r = el.getBoundingClientRect(); return el.offsetWidth ? r.width / el.offsetWidth || 1 : 1; }
  function drawStrands(root) {
    (root || document).querySelectorAll('svg.strands').forEach((svg) => {
      const body = svg.parentElement; if (!body.offsetWidth) return;
      const inset = px(body, '--strand-inset') / scaleOf(body), pitch = px(body, '--strand-pitch') / scaleOf(body), bend = px(body, '--strand-bend') / scaleOf(body);
      const rows = [...body.querySelectorAll(':scope > .position')];
      const total = rows.reduce((s, r) => s + +r.dataset.strands, 0);
      const x0 = px(body, '--strand-width') / scaleOf(body) / 2; let lane = total - 1, html = '', maxY = 0;
      rows.forEach((r) => {
        const word = r.querySelector('.position-word, .position-none, .agree li, .who');
        const k = +r.dataset.strands;
        const lh = parseFloat(getComputedStyle(word).lineHeight) || word.offsetHeight;
        const mid = r.offsetTop + offsetWithin(word, r) + lh / 2;
        for (let j = 0; j < k; j++) {
          const x = x0 + lane * pitch, y = mid + (j - (k - 1) / 2) * pitch, rad = bend + j * pitch;
          const d = `M${x} 0V${(y - rad).toFixed(1)}Q${x} ${y.toFixed(1)} ${(x + rad).toFixed(1)} ${y.toFixed(1)}H${(inset - 8).toFixed(1)}`;
          html += `<path d="${d}" pathLength="1" class="${'none' in r.dataset ? 'is-none' : ''}"/>`;
          lane--; maxY = Math.max(maxY, y + 4);
        }
      });
      svg.setAttribute('width', inset); svg.setAttribute('height', maxY); svg.setAttribute('viewBox', `0 0 ${inset} ${maxY}`);
      svg.innerHTML = html;
    });
    (root || document).querySelectorAll('svg.strands-side').forEach((svg) => {
      const n = +svg.dataset.total, h = svg.parentElement.offsetHeight, s = scaleOf(svg.parentElement);
      const pitch = px(svg.parentElement, '--strand-pitch') / s, bend = px(svg.parentElement, '--strand-bend') / s, inset = px(svg.parentElement, '--strand-inset') / s;
      let html = `<path d="M1.5 0V${h}" class="is-kept"/>`;
      for (let j = 0; j < n - 1; j++) {
        const x = 1.5 + (n - 1 - j) * pitch, y = h / 2 + (j - (n - 2) / 2) * pitch, rad = bend + j * pitch;
        html += `<path d="M${x} 0V${y - rad}Q${x} ${y} ${x + rad} ${y}H${inset - 8}"/>`;
      }
      svg.setAttribute('width', inset); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${inset} ${h}`); svg.innerHTML = html;
    });
  }
  function offsetWithin(el, anc) { let y = 0; while (el && el !== anc) { y += el.offsetTop; el = el.offsetParent; } return y; }

  /* ---------- Streaming: adds words at a steady pace, only ever at the end ---------- */
  /* from: 0 to 1, how much is already there. Used to carry on a stopped answer. */
  function stream(el, rate, done, from) {
    const units = [];
    const walk = (n) => [...n.childNodes].forEach((c) => {
      if (c.nodeType === 3) { const words = c.nodeValue.match(/\S+\s*|\s+/g) || []; c.nodeValue = ''; words.forEach((w) => units.push(() => { c.nodeValue += w; show(c.parentElement); tail(c); })); }
      else if (c.matches('.cite, svg, math, .code, .table')) { c.classList.add('stream-hidden'); units.push(() => { c.classList.remove('stream-hidden'); show(c.parentElement); }); }
      else { c.classList.add('stream-hidden'); walk(c); }
    });
    const show = (e) => { while (e && e !== el) { e.classList.remove('stream-hidden'); e = e.parentElement; } };
    const end = document.createElement('i'); end.className = 'writing-end';
    const tail = (c) => { if (c.parentElement && c.nextSibling !== end) c.after(end); };
    walk(el);
    let i = 0, t0 = performance.now() - ((from || 0) * units.length / rate) * 1000, stopped = false, raf;
    const tick = (now) => {
      if (stopped) return;
      const due = Math.min(units.length, Math.floor(((now - t0) / 1000) * rate));
      while (i < due) units[i++]();
      if (i >= units.length) { end.remove(); stopped = true; done && done(); return; }
      raf = requestAnimationFrame(tick);
    };
    while (i < Math.floor((from || 0) * units.length)) units[i++]();
    raf = requestAnimationFrame(tick);
    return { stop() { if (stopped) return; stopped = true; cancelAnimationFrame(raf); end.remove(); }, get part() { return i / units.length; } };
  }

  /* ---------- Keyboard picture, for screens that show it open ---------- */
  function keyboard(os) {
    if (os === 'android') {
      const k = (s) => [...s].map((c) => `<i>${c}</i>`).join('');
      return `<div class="keyboard is-android" aria-hidden="true"><div class="k-strip"><span>the</span><span>and</span><span>for</span></div><div class="k-row">${k('qwertyuiop')}</div><div class="k-row">${k('asdfghjkl')}</div><div class="k-row"><i class="k-fn">⇧</i>${k('zxcvbnm')}<i class="k-fn">⌫</i></div><div class="k-row"><i class="k-fn">?123</i><i>,</i><i class="k-space">English</i><i>.</i><i class="k-fn k-go">⏎</i></div></div>`;
    }
    const r = (s) => `<div class="k-row">${[...s].map((c) => `<i>${c}</i>`).join('')}</div>`;
    return `<div class="keyboard" aria-hidden="true">${r('qwertyuiop')}${r('asdfghjkl')}<div class="k-row"><i class="k-fn">⇧</i>${[...'zxcvbnm'].map((c) => `<i>${c}</i>`).join('')}<i class="k-fn">⌫</i></div><div class="k-row"><i class="k-fn k-wide">123</i><i class="k-space">space</i><i class="k-fn k-wide">${os === 'android' ? '⏎' : 'return'}</i></div></div>`;
  }

  window.Prism = { fileName, breakName, icon, mark, esc, money, about, plan, PRICE, COMPANIES, diffFor, combineFor, MODELS, ANSWERS, DIFF2, DIFF3, DIFF4, USER_TEXT, inline, block, prose, iconBtn, statusbar, header, message, receipt, actions, composer, note, btn, rail, choose, differences, openersHTML, topicHTML, agreeHTML, comparedAnswer, branchPoint, drawStrands, keyboard, count, stream };
})();
