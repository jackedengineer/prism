(function () {
  'use strict';
  const S = window.Screens, P = window.Prism, $ = (s) => document.querySelector(s);
  const all = S.groups.flatMap((g) => g.items);
  const q = new URLSearchParams(location.search);

  function device(s, theme, o) {
    const { el, size } = S.make(s, { theme, size: o.size, text: o.text });
    const d = document.createElement('div');
    d.className = 'device'; d.dataset.size = size; d.append(el);
    return d;
  }

  /* One screen alone: index.html?screen=diff&theme=dark&size=412&text=2 */
  if (q.get('screen')) {
    const i = Math.max(0, all.findIndex((s) => s.id === q.get('screen'))), s = all[i];
    const theme = q.get('theme') || 'light', size = +(q.get('size') || 0) || 393, text = +(q.get('text') || 1);
    const to = (id, t) => `?screen=${id}&theme=${t || theme}&size=${size}&text=${text}`;
    document.title = s.name + ', Prism';
    document.body.innerHTML = `<div class="rv-single" data-size="${s.size || size}"><nav aria-label="Screens"><a href="index.html#${s.id}">All</a><a href="${to(all[(i + all.length - 1) % all.length].id)}">Previous</a><strong>${s.name}</strong><a href="${to(all[(i + 1) % all.length].id)}">Next</a><a href="${to(s.id, theme === 'light' ? 'dark' : 'light')}">${theme === 'light' ? 'Dark' : 'Light'}</a></nav></div>`;
    const d = device(s, theme, { size, text });
    document.querySelector('.rv-single').append(d);
    document.fonts.ready.then(() => S.settle(d)); S.settle(d);
    return;
  }

  const state = { size: 393, theme: innerWidth < 500 ? 'light' : 'both', text: 1 };
  $('#theme').value = state.theme;
  $('#index').innerHTML = S.groups.map((g, i) => `${i === S.NEW.length ? '<hr>' : ''}<h3>${g.title}</h3>${g.items.map((s) => `<a href="#${s.id}">${s.name}</a>`).join('')}${g.strips ? '<a href="#composer-states">All composer states</a>' : ''}`).join('');
  const wide = matchMedia('(min-width: 901px)'); $('.rv-index').open = wide.matches;
  wide.addEventListener('change', () => { $('.rv-index').open = wide.matches; });

  const main = $('#main');
  const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fill(e.target); } }), { rootMargin: '1200px 0px' });

  function fill(item) {
    if (item.dataset.done) return; item.dataset.done = 1;
    const s = all.find((x) => x.id === item.id), box = item.querySelector('.rv-pair');
    box.innerHTML = '';
    for (const t of state.theme === 'both' ? ['light', 'dark'] : [state.theme]) { const d = device(s, t, state); box.append(d); S.settle(d); }
  }
  function strips(box) {
    box.innerHTML = S.composers.map((c) => `<div class="rv-strip"><h3>${c.name}</h3></div>`).join('');
    [...box.children].forEach((w, i) => {
      for (const t of state.theme === 'both' ? ['light', 'dark'] : [state.theme]) {
        const el = document.createElement('div');
        el.className = 'screen scaled' + (state.text >= 1.5 ? ' is-large' : state.text >= 1.15 ? ' is-mid' : ''); el.dataset.theme = t; el.dataset.os = state.size === 393 ? 'ios' : 'android';
        el.style.setProperty('--text-scale', state.text);
        el.innerHTML = `<div class="dock">${S.composers[i].r}</div>`; w.append(el);
      }
    });
  }
  function build() {
    document.body.dataset.size = state.size;
    main.querySelectorAll('.rv-group').forEach((g) => g.remove());
    S.groups.forEach((g, i) => {
      if (i === S.NEW.length) { const h = document.createElement('section'); h.className = 'rv-group rv-intro'; h.innerHTML = '<h2>First batch, with its fixes</h2><p>One strand per answer. Lines that leave together agree. Lines that part don’t. Strands appear only where more than one answer exists.</p>'; main.append(h); }
      const sec = document.createElement('section'); sec.className = 'rv-group'; sec.id = 'group-' + g.id;
      sec.innerHTML = `<h2>${g.title}</h2>${g.text ? `<p>${g.text}</p>` : ''}` + g.items.map((s) => `<article class="rv-item" id="${s.id}"><h3><a href="?screen=${s.id}&theme=${state.theme === 'dark' ? 'dark' : 'light'}&size=${state.size}&text=${state.text}">${s.name}</a></h3>${s.note ? `<p>${s.note}</p>` : ''}<div class="rv-pair"><div class="rv-slot"></div>${state.theme === 'both' ? '<div class="rv-slot"></div>' : ''}</div></article>`).join('') + (g.strips ? `<article class="rv-item" id="composer-states"><h3>All composer states</h3><p>The same component on both phones and the web.</p><div class="rv-strips"></div></article>` : '');
      main.append(sec);
      sec.querySelectorAll('.rv-item:not(#composer-states)').forEach((i) => seen.observe(i));
      if (g.strips) strips(sec.querySelector('.rv-strips'));
    });
  }
  ['size', 'theme', 'text'].forEach((k) => $('#' + k).addEventListener('change', (e) => {
    const top = [...document.querySelectorAll('.rv-item')].find((i) => i.getBoundingClientRect().bottom > 120);
    state[k] = k === 'theme' ? e.target.value : +e.target.value; build();
    if (top) document.getElementById(top.id).scrollIntoView();
  }));
  build();
  document.fonts.ready.then(() => document.querySelectorAll('.device').forEach((d) => P.drawStrands(d)));
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
