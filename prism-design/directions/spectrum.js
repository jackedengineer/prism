/* Spectrum: ask once, get the answer from several models at the same time, then see where they differ.
   One beam in, one line per model out. Everything here draws inside `root` and is torn down by destroy(). */
(() => {
  "use strict";
  const Prism = window.Prism;
  if (!Prism) return;

  const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
  const EASE_STD = "cubic-bezier(0.2, 0, 0, 1)";
  const NS = "http://www.w3.org/2000/svg";

  /* The optics, in px from the top-left of the tab row. The beam enters from the screen edge. */
  const BEAM_Y = 11.75, APEX_X = 50, APEX_Y = 5, BASE_Y = 18.5, HALF = 7, CORNER = 8, DOT_Y = 7;
  const faceX = (y, side) => APEX_X + side * (y - APEX_Y) * (HALF / (BASE_Y - APEX_Y));
  const RAY_YS = { 1: [BEAM_Y], 2: [BEAM_Y - 2, BEAM_Y + 2], 3: [BEAM_Y - 3, BEAM_Y, BEAM_Y + 3] };

  // A thread title cut at a word, never in the middle of one.
  const titleOf = (q) => {
    const t = q.trim().replace(/\s+/g, " ");
    if (t.length <= 48) return t;
    const cut = t.slice(0, 47), sp = cut.lastIndexOf(" ");
    return (sp > 24 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-]+$/, "") + "…";
  };
  const REASONS = ["Incorrect", "Harmful or unsafe", "Not what I asked"];

  function mount(root, P) {
    const { h, icon } = P;
    const MODELS = P.data.models, ORDER = MODELS.map((m) => m.id);
    const MAIN_Q = P.data.mainQuestion.trim().toLowerCase();
    const spring = P.spring({ duration: 0.45, bounce: 0.12 });
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    const reduced = () => P.reduced();

    /* ---------- lifetime: every listener, timer and stream ends with destroy() ---------- */
    const ac = new AbortController();
    const on = (el, type, fn, opts) => el.addEventListener(type, fn, { signal: ac.signal, ...opts });
    const timers = new Set();
    let dead = false;
    const later = (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms);
      timers.add(id);
      return id;
    };
    const cancel = (id) => { if (id != null) { clearTimeout(id); timers.delete(id); } };

    const svg = (tag, attrs = {}, ...kids) => {
      const el = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.append(...kids);
      return el;
    };
    const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
    const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    /** Opacity only, from 0 to whatever the element's own opacity is. */
    const fadeIn = (el, ms = 200, delay = 0) => { if (el.isConnected) el.animate([{ opacity: 0, offset: 0 }], { duration: ms, delay, easing: "ease", fill: "backwards" }); };
    let uidAt = 0;
    const uid = (p) => `sp-${p}-${++uidAt}`;

    root.style.setProperty("--spring", spring.easing);
    root.style.setProperty("--spring-ms", `${spring.ms}ms`);

    /* ---------- state ---------- */
    const home = { lenses: new Set(ORDER) };
    let view = "home";
    let thread = null;      // the open thread
    let turnAt = 0;         // which of its questions is on screen
    let shown = null;       // that turn
    let viewTimer = null, pop = null, seq = 0, costTimer = null, fillTimer = null;

    const isMain = (q) => q.trim().toLowerCase() === MAIN_Q;

    function makeCard(turn, id, text, note, seeded) {
      const model = P.model(id), total = P.wordCount(text);
      return {
        turn, id, model, text, note, total,
        unique: (text.match(/\{\{/g) || []).length,
        state: seeded ? "done" : "thinking", words: seeded ? total : 0,
        ms: seeded ? model.firstWordMs + (total / model.wordsPerSecond) * 1000 : 0,
        lit: seeded, stream: null, reported: false,
      };
    }
    function makeTurn(th, question, ids, seeded) {
      const turn = { thread: th, question, seeded, cards: [], kept: null, diff: false, current: 0, el: null, vis: [], snaps: [], indMode: "scroll", savedLeft: 0 };
      const answers = ids.map((id) => P.answerFor(question, id));
      const same = ids.length > 1 && answers.every((a) => a.text === answers[0].text);
      ids.forEach((id, i) => turn.cards.push(makeCard(turn, id, answers[i].text, same, seeded)));
      return turn;
    }
    const threads = P.data.threads.map((t) => {
      const th = { id: t.id, group: t.group, when: t.when, title: t.title, turns: [], lenses: new Set([t.model]) };
      th.turns.push(makeTurn(th, t.question, [t.model], true));
      return th;
    });
    const lenses = () => (view === "home" || !thread ? home.lenses : thread.lenses);

    /* ---------- shell ---------- */
    const live = h("div", { class: "sp-sr", "aria-live": "polite" });
    const say = (text) => { live.textContent = text; };

    // Home
    const logoIn = svg("path", { class: "in", d: "M0 12.5H11.5", pathLength: "1", "stroke-dasharray": "1 2" });
    const logoRays = [
      svg("path", { "data-model": "opus", d: "M17.7 11L34 7.5", pathLength: "1", "stroke-dasharray": "1 2" }),
      svg("path", { "data-model": "sonnet", d: "M18.5 12.5H34", pathLength: "1", "stroke-dasharray": "1 2" }),
      svg("path", { "data-model": "haiku", d: "M19.3 14L34 17.5", pathLength: "1", "stroke-dasharray": "1 2" }),
    ];
    const logo = svg("svg", { class: "sp-logo", viewBox: "0 0 34 24", width: "34", height: "24", "aria-hidden": "true" },
      logoIn, ...logoRays, svg("path", { class: "tri", d: "M8 19L15 6L22 19Z" }));
    const tryRow = h("div", { class: "sp-try-row" });
    P.data.suggestions.forEach((q, i) => tryRow.append(
      h("button", { type: "button", class: "sp-tile", "data-i": String(i), "aria-label": `Use this question: ${q}` }, h("span", { class: "sp-tile-q" }, q))));
    const homeList = h("div", { class: "sp-list" });
    const homeEl = h("section", { class: "sp-view sp-home", "aria-label": "Threads" },
      h("header", { class: "sp-brand" }, logo, h("h1", null, "Prism")),
      h("div", { class: "sp-home-scroll" },
        h("section", { class: "sp-try", "aria-label": "Suggested questions" }, h("h2", { class: "sp-label" }, "Try asking"), tryRow),
        homeList));

    // Thread
    const back = h("button", { type: "button", class: "sp-back" }, icon("left", { size: 20 }), h("span", null, "Threads"));
    const stepPrev = h("button", { type: "button", class: "sp-step", "aria-label": "Previous question" }, icon("up", { size: 18 }));
    const stepNext = h("button", { type: "button", class: "sp-step", "aria-label": "Next question" }, icon("down", { size: 18 }));
    const stepN = h("span", { class: "sp-label" });
    const steps = h("div", { class: "sp-steps", role: "group", "aria-label": "Questions in this thread", hidden: true }, stepPrev, stepN, stepNext);
    const host = h("div", { class: "sp-host" });
    const threadEl = h("section", { class: "sp-view sp-thread is-off", "aria-label": "Thread" }, h("header", { class: "sp-bar" }, back, steps), host);

    // Composer
    const lensBtn = new Map();
    const lensRow = h("div", { class: "sp-lens-row", role: "group", "aria-label": "Models to ask" });
    for (const m of MODELS) {
      const b = h("button", { type: "button", class: "sp-lens", "data-model": m.id, "aria-pressed": "true" }, h("span", { class: "sp-dot" }), h("span", null, m.name));
      lensBtn.set(m.id, b);
      lensRow.append(b);
    }
    const costA = h("span"), costB = h("span");
    const costEl = h("p", { class: "sp-cost sp-label", "aria-live": "polite" }, costA, costB);
    const input = h("textarea", { class: "sp-input", rows: "1", placeholder: "Ask anything", "aria-label": "Your question", autocomplete: "off" });
    const sendBtn = h("button", { type: "button", class: "sp-send", "aria-label": "Send", disabled: true }, icon("send", { size: 18, stroke: 2 }));
    const field = h("div", { class: "sp-field" }, input, sendBtn);
    const dock = h("div", { class: "sp-dock" },
      h("div", { class: "sp-lenses" }, lensRow, costEl), field,
      h("p", { class: "sp-fine" }, "AI answers can be wrong. Check what matters."));

    root.append(h("div", { class: "sp-stage" }, homeEl, threadEl), dock, live);

    /* ---------- composer ---------- */
    function autosize() {
      input.style.height = "";
      input.style.height = `${Math.min(108, Math.max(36, input.scrollHeight))}px`;
    }
    function syncComposer() {
      const set = lenses(), ids = ORDER.filter((id) => set.has(id));
      for (const [id, b] of lensBtn) b.setAttribute("aria-pressed", String(set.has(id)));
      cancel(costTimer);
      const usd = ids.reduce((sum, id) => sum + Math.round(P.model(id).costUsd * 1e6), 0) / 1e6;
      costA.textContent = plural(ids.length, "model");
      costB.textContent = `about ${P.cents(usd)}`;
      input.placeholder = view === "home" ? "Ask anything" : ids.length === 1 ? `Reply to ${P.model(ids[0]).name}` : "Ask a follow-up";
      sendBtn.disabled = !input.value.trim();
    }
    function toggleLens(id) {
      const set = lenses();
      if (set.has(id) && set.size === 1) {
        // The last lens stays on: say so where the eye already is, and nudge the chip.
        P.haptic(14);
        if (!reduced()) lensBtn.get(id).animate({ transform: ["translateX(0)", "translateX(-3px)", "translateX(3px)", "translateX(0)"] }, { duration: 240, easing: EASE_OUT });
        costA.textContent = "Keep one"; costB.textContent = "model on";
        fadeIn(costEl, 200);
        cancel(costTimer);
        costTimer = later(() => { syncComposer(); fadeIn(costEl, 200); }, 1400);
        return;
      }
      set.has(id) ? set.delete(id) : set.add(id);
      P.haptic(6);
      syncComposer();
    }
    function fill(q) {
      input.value = q;
      autosize();
      syncComposer();
      fadeIn(input, 200);
      field.classList.add("is-filled");
      cancel(fillTimer);
      fillTimer = later(() => field.classList.remove("is-filled"), 700);
      // On a phone the keyboard would cover the demo, so only a mouse gets the caret.
      if (finePointer.matches) input.focus({ preventScroll: true });
      P.haptic(6);
    }
    function submit() {
      const q = input.value.trim();
      if (!q) return;
      const set = lenses(), ids = ORDER.filter((id) => set.has(id));
      input.value = "";
      autosize();
      if (!finePointer.matches) input.blur();
      P.haptic(10);
      if (view === "home") {
        const th = { id: `new-${++seq}`, group: "Today", when: "Now", title: titleOf(q), turns: [], lenses: new Set(ids) };
        th.turns.push(makeTurn(th, q, ids, false));
        threads.unshift(th);
        openThread(th, "send");
      } else {
        thread.turns.push(makeTurn(thread, q, ids, false));
        showTurn(thread.turns.length - 1, "send");
      }
      syncComposer();
    }
    for (const [id, b] of lensBtn) on(b, "click", () => toggleLens(id));
    on(input, "input", () => { autosize(); sendBtn.disabled = !input.value.trim(); });
    on(input, "keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && finePointer.matches) { e.preventDefault(); submit(); }
    });
    on(sendBtn, "click", submit);

    /* ---------- home ---------- */
    function signature(th) {
      const ids = ORDER.filter((id) => th.turns.some((t) => t.cards.some((c) => c.id === id)));
      const last = th.turns[th.turns.length - 1];
      const kept = ids.length > 1 ? last.kept || (last.cards.length === 1 ? last.cards[0].id : null) : null;
      return h("span", { class: "sp-sig sp-label" }, ids.map((id) =>
        h("span", { class: `sp-sig-m${id === kept ? " is-kept" : ""}`, "data-model": id }, h("i", { class: "sp-tick" }), P.model(id).name)));
    }
    function renderHome() {
      const groups = [];
      for (const th of threads) {
        let g = groups.find((x) => x.name === th.group);
        if (!g) groups.push((g = { name: th.group, items: [] }));
        g.items.push(th);
      }
      homeList.replaceChildren(...groups.map((g) => h("section", { class: "sp-group" },
        h("h2", { class: "sp-label" }, g.name),
        h("ul", null, g.items.map((th) => h("li", null,
          h("button", { type: "button", class: "sp-row", "data-id": th.id },
            h("span", { class: "sp-row-title" }, th.title), h("span", { class: "sp-row-when" }, th.when), signature(th))))))));
    }
    on(homeList, "click", (e) => {
      const row = e.target.closest(".sp-row");
      const th = row && threads.find((t) => t.id === row.dataset.id);
      if (th) openThread(th, "push");
    });
    on(tryRow, "click", (e) => {
      const tile = e.target.closest(".sp-tile");
      if (tile) fill(P.data.suggestions[+tile.dataset.i]);
    });

    /* ---------- moving between views ---------- */
    function goView(name, mode) {
      const next = name === "home" ? homeEl : threadEl, prev = name === "home" ? threadEl : homeEl;
      const hadFocus = prev.contains(document.activeElement);
      cancel(viewTimer);
      view = name;
      next.classList.remove("is-off", "is-leaving");
      if (mode === "push" || mode === "pop") {
        next.classList.add(mode === "push" ? "is-from-right" : "is-from-left");
        void next.offsetWidth;
        next.classList.remove("is-from-right", "is-from-left");
      }
      prev.classList.add("is-leaving");
      viewTimer = later(() => { prev.classList.add("is-off"); prev.classList.remove("is-leaving"); }, 130);
      if (hadFocus) {
        const target = name === "home" ? (thread && homeList.querySelector(`[data-id="${thread.id}"]`)) || homeList.querySelector(".sp-row") : back;
        target && target.focus({ preventScroll: true });
      }
    }
    function openThread(th, mode) {
      closePop(true);
      if (shown && shown.el && shown.el.isConnected) saveScroll(shown);
      for (const child of [...host.children]) child.remove();
      thread = th;
      shown = null;
      view = "thread";
      showTurn(th.turns.length - 1, mode === "send" ? "send" : "open");
      goView("thread", mode);
      syncComposer();
    }
    function goHome() {
      closePop(true);
      renderHome();
      goView("home", "pop");
      syncComposer();
    }
    on(back, "click", goHome);
    on(stepPrev, "click", () => turnAt > 0 && showTurn(turnAt - 1, "prev"));
    on(stepNext, "click", () => thread && turnAt < thread.turns.length - 1 && showTurn(turnAt + 1, "next"));

    function saveScroll(turn) {
      turn.savedLeft = turn.deck.scrollLeft;
      for (const c of turn.cards) c.savedTop = c.scroll.scrollTop;
    }
    function showTurn(i, mode) {
      const next = thread.turns[i], prev = shown;
      closePop(true);
      turnAt = i;
      if (prev && prev !== next && prev.el && prev.el.isConnected) {
        saveScroll(prev);
        prev.el.classList.add("is-leaving");
        cancel(prev.leaveTimer);
        prev.leaveTimer = later(() => { prev.el.remove(); prev.el.classList.remove("is-leaving"); }, 130);
      }
      if (!next.el) buildTurn(next);
      cancel(next.leaveTimer);
      const el = next.el, fresh = !el.isConnected;
      el.classList.remove("is-leaving", "is-pre", "is-in");
      shown = next;
      if (mode === "send") el.classList.add("is-pre");
      else if (mode === "next" || mode === "prev") el.classList.add(mode === "next" ? "is-from-below" : "is-from-above");
      if (fresh) host.append(el);
      applyLayout(next, null);
      measure(next);
      if (fresh && !next.kept) {
        next.deck.scrollLeft = next.savedLeft || 0;
        for (const c of next.cards) c.scroll.scrollTop = c.savedTop || 0;
      }
      if (mode === "send") {
        for (const c of next.cards) { c.lit = false; c.tab.classList.remove("is-lit"); }
        refract(next);
        void el.offsetWidth;
        el.classList.remove("is-pre");
        el.classList.add("is-in");
        cancel(next.inTimer);
        next.inTimer = later(() => el.classList.remove("is-in"), 900);
      } else {
        drawRays(next, { animate: false });
        void el.offsetWidth;
        el.classList.remove("is-from-below", "is-from-above");
      }
      next.indMode = "scroll";
      syncScroll(next, true);
      const n = thread.turns.length;
      steps.hidden = n < 2;
      stepN.textContent = `${i + 1}/${n}`;
      steps.setAttribute("aria-label", `Question ${i + 1} of ${n}`);
      stepPrev.disabled = i === 0;
      stepNext.disabled = i === n - 1;
      syncComposer();
    }

    /* ---------- a turn: one question, its beam, its tabs and its deck ---------- */
    function buildTurn(turn) {
      const q = turn.question;
      // A long question is clamped. While there is more to show, the whole headline is a button that shows it.
      const title = h("h2", { class: "sp-q", "data-len": q.length > 160 ? "l" : q.length > 80 ? "m" : "s" }, q);
      const more = h("button", { type: "button", class: "sp-q-more", "aria-expanded": "false", "aria-label": "Show the whole question", hidden: true });
      on(more, "click", () => {
        const open = title.classList.toggle("is-open");
        more.setAttribute("aria-expanded", String(open));
        more.setAttribute("aria-label", open ? "Show less of the question" : "Show the whole question");
      });
      turn.title = title;
      turn.more = more;

      turn.beamIn = svg("path", { class: "sp-ray-in", d: `M0 ${BEAM_Y}H${faceX(BEAM_Y, -1)}`, pathLength: "1", "stroke-dasharray": "1 2" });
      turn.prism = svg("path", { class: "sp-prism", d: `M${APEX_X - HALF} ${BASE_Y}L${APEX_X} ${APEX_Y}L${APEX_X + HALF} ${BASE_Y}Z` });
      turn.raysHost = svg("g");
      turn.beam = svg("svg", { class: "sp-beam", "aria-hidden": "true" }, turn.beamIn, turn.raysHost, turn.prism);
      turn.rayRaf = 0;

      turn.tablist = h("div", { class: "sp-tablist", role: "tablist", "aria-label": "Answers" });
      turn.compareRow = h("div", { class: "sp-compare-row" });
      turn.compare = h("div", { class: "sp-compare", role: "group", "aria-label": "Compare with another model", hidden: true }, h("span", { class: "sp-label" }, "Compare with"), turn.compareRow);
      turn.altsTitle = h("span", { class: "sp-alts-title" });
      turn.altsNames = h("span", { class: "sp-label" });
      turn.alts = h("button", { type: "button", class: "sp-alts", hidden: true }, turn.altsTitle, turn.altsNames);
      turn.tabsEl = h("div", { class: "sp-tabs" }, turn.beam, turn.tablist, turn.compare, turn.alts);
      turn.ind = h("span", { class: "sp-ind" });

      turn.hint = h("span", { class: "sp-switch-hint", id: uid("hint") });
      turn.sw = h("button", { type: "button", class: "sp-switch", role: "switch", "aria-checked": "false", "aria-label": "Differences", "aria-describedby": turn.hint.id },
        h("span", { class: "sp-track" }, h("span", { class: "sp-thumb" })),
        h("span", { class: "sp-switch-text" }, h("span", { class: "sp-switch-title" }, "Differences"), turn.hint));

      turn.deck = h("div", { class: "sp-deck", tabindex: "0", role: "group", "aria-label": "Answers. Left and right arrow keys move between them." });

      turn.el = h("article", { class: "sp-turn" }, h("div", { class: "sp-head" }, title, more),
        h("div", { class: "sp-optics" }, turn.tabsEl, h("div", { class: "sp-rail", "aria-hidden": "true" }, turn.ind)),
        h("div", { class: "sp-ctrl" }, turn.sw), turn.deck);

      on(turn.sw, "click", () => toggleDiff(turn));
      on(turn.alts, "click", () => fan(turn));
      on(turn.compareRow, "click", (e) => {
        const b = e.target.closest(".sp-ghost");
        if (b) compareWith(turn, b.dataset.model);
      });
      on(turn.deck, "scroll", () => syncScroll(turn), { passive: true });
      // The indicator follows the finger with no easing; any touch ends a spring it was riding.
      for (const type of ["pointerdown", "touchstart", "wheel"]) on(turn.deck, type, () => { turn.indMode = "scroll"; }, { passive: true });
      on(turn.deck, "keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        if (turn.kept || turn.cards.length < 2 || (e.target.closest && e.target.closest("textarea"))) return;
        e.preventDefault();
        turn.indMode = "scroll";
        // Keyboard moves are instant: no animation on a key you may press many times.
        scrollToCard(turn, Math.max(0, Math.min(turn.cards.length - 1, turn.current + (e.key === "ArrowRight" ? 1 : -1))), false);
      });

      for (const c of turn.cards) buildCard(turn, c);
    }

    function buildCard(turn, card) {
      const m = card.model;
      card.meter = h("span", { class: "sp-meter sp-label" });
      card.tab = h("button", { type: "button", class: `sp-tab${card.lit ? " is-lit" : ""}`, role: "tab", id: uid("tab"), "data-model": m.id, "data-state": card.state, "aria-selected": "false" },
        h("span", { class: "sp-dot" }), h("span", { class: "sp-tab-name" }, m.name), card.meter);
      on(card.tab, "click", () => { if (!turn.kept) { turn.indMode = "scroll"; scrollToCard(turn, turn.cards.indexOf(card), true); } });
      turn.tablist.append(card.tab);

      card.indEl = h("i", { "data-model": m.id });
      turn.ind.append(card.indEl);

      card.answer = h("div", { class: "sp-answer" });
      card.scroll = h("div", { class: "sp-card-scroll" },
        h("div", { class: "sp-card-head" }, h("span", { class: "sp-dot" }), h("span", { class: "sp-label sp-card-name" }, m.name), h("span", { class: "sp-card-for" }, m.bestFor)),
        card.note && h("p", { class: "sp-note" }, `This prototype has one sample answer for this question, so ${m.name} shows the same text.`),
        card.answer);
      card.body = h("div", { class: "sp-card" }, card.scroll);
      card.slot = h("section", { class: "sp-slot", role: "tabpanel", "data-model": m.id, "aria-labelledby": card.tab.id }, card.body);
      card.tab.setAttribute("aria-controls", (card.slot.id = uid("panel")));
      on(card.slot, "click", () => {
        const i = turn.cards.indexOf(card);
        if (!turn.kept && i !== turn.current) { turn.indMode = "scroll"; scrollToCard(turn, i, true); }
      });
      turn.deck.append(card.slot);

      if (card.state === "done") {
        P.renderInto(card.answer, card.text);
        buildFoot(turn, card, false);
      } else {
        card.answer.classList.add("is-live");
        card.stream = P.streamInto(card.answer, card.text, {
          model: m.id,
          onFirstWord: () => { if (dead) return; card.state = "writing"; card.tab.dataset.state = "writing"; },
          onWord: (n) => { if (dead) return; card.words = n; setMeter(turn, card); },
          onDone: ({ ms }) => {
            card.stream = null;
            if (dead) return;
            card.state = "done";
            card.ms = ms;
            card.tab.dataset.state = "done";
            setMeter(turn, card);
            buildFoot(turn, card, true);
            later(() => card.answer.classList.remove("is-live"), 400);
            if (turn === shown) say(`${m.name} finished.`);
          },
        });
      }
      setMeter(turn, card, false);
    }

    /** The tab's live meter: thinking, a running word count, then time and cost (or unique points). */
    function setMeter(turn, card, animate = true) {
      const m = card.model;
      let key, text, long = "", spoken;
      if (card.state === "done" && turn.diff && turn.cards.length > 1) { key = "unique"; text = `${card.unique} unique`; spoken = `${plural(card.unique, "point")} only ${m.name} made`; }
      else if (card.state === "done") { key = "done"; long = "done · "; text = `${secs(card.ms)} · ${P.cents(m.costUsd)}`; spoken = `done in ${secs(card.ms)}, about ${P.cents(m.costUsd)}`; }
      else if (card.state === "writing") { key = "writing"; text = plural(card.words, "word"); spoken = "writing"; }
      else { key = "thinking"; text = "thinking"; spoken = "thinking"; }
      const el = card.meter;
      if (el.dataset.key !== key) {
        el.dataset.key = key;
        card.meterText = document.createTextNode(text);
        el.replaceChildren(...(long ? [h("span", { class: "sp-m-long" }, long)] : []), card.meterText);
        card.tab.setAttribute("aria-label", `${m.name}, ${spoken}`);
        if (animate) fadeIn(el, 200);
      } else card.meterText.data = text;
    }

    function buildFoot(turn, card, animate) {
      const m = card.model;
      const copyText = h("span", null, "Copy");
      const copy = h("button", { type: "button", class: "sp-act" }, icon("copy", { size: 16 }), copyText);
      on(copy, "click", async () => {
        try { await navigator.clipboard.writeText(P.plain(card.text)); } catch {}
        if (dead) return;
        copyText.textContent = "Copied";
        copy.classList.add("is-ok");
        copy.replaceChild(icon("check", { size: 16 }), copy.firstChild);
        fadeIn(copy, 200);
        P.haptic(6);
        say(`Copied ${m.name}'s answer.`);
        cancel(card.copyTimer);
        card.copyTimer = later(() => {
          copyText.textContent = "Copy";
          copy.classList.remove("is-ok");
          copy.replaceChild(icon("copy", { size: 16 }), copy.firstChild);
          fadeIn(copy, 200);
        }, 1600);
      });
      card.reportText = h("span", null, "Report");
      card.report = h("button", { type: "button", class: "sp-act", "aria-haspopup": "dialog", "aria-expanded": "false" }, icon("flag", { size: 16 }), card.reportText);
      on(card.report, "click", () => (pop && pop.card === card ? closePop() : openPop(card)));
      card.actions = h("div", { class: "sp-actions" }, copy, card.report);
      card.keepBtn = h("button", { type: "button", class: "sp-keep", "data-model": m.id }, h("span", { class: "sp-dot" }), `Continue with ${m.name}`);
      on(card.keepBtn, "click", () => keep(turn, card));
      card.next = h("div", { class: "sp-next", hidden: true });
      on(card.next, "click", (e) => {
        const b = e.target.closest(".sp-ask");
        if (b) fill(b.dataset.q);
      });
      card.foot = h("div", { class: "sp-foot" },
        h("p", { class: "sp-receipt sp-label" }, `${m.label} · ${P.cost(m.costUsd)} · ${secs(card.ms)}`),
        card.actions, card.keepBtn, card.next);
      card.scroll.append(card.foot);
      if (animate) fadeIn(card.foot, 200);
      syncFoot(turn, card);
    }
    /** What ends a finished card: "Continue with…" while there is a choice, follow-ups once there isn't. */
    function syncFoot(turn, card) {
      if (!card.foot) return;
      const multi = turn.cards.length > 1, th = turn.thread;
      card.keepBtn.hidden = !multi || !!turn.kept;
      const settled = turn.kept ? turn.kept === card.id : !multi;
      const asked = new Set(th.turns.map((t) => t.question.trim().toLowerCase()));
      const next = settled && isMain(th.turns[0].question) && th.turns[th.turns.length - 1] === turn
        ? P.data.followUps.map((f) => f.q).filter((q) => !asked.has(q.toLowerCase())) : [];
      const sig = next.join("|");
      if (card.next.dataset.sig !== sig) {
        card.next.dataset.sig = sig;
        card.next.replaceChildren(...(next.length ? [h("p", { class: "sp-label" }, "Ask next")] : []),
          ...next.map((q) => h("button", { type: "button", class: "sp-ask", "data-q": q }, h("span", null, q), icon("plus", { size: 16 }))));
      }
      card.next.hidden = !next.length;
    }

    /* ---------- report: three reasons, then a confirmation ---------- */
    function openPop(card) {
      closePop(true);
      if (card.reported) return;
      const el = h("div", { class: "sp-pop is-pre", role: "dialog", "aria-label": `Report ${card.model.name}'s answer` },
        h("span", { class: "sp-label" }, "What is wrong with it?"),
        REASONS.map((r) => h("button", { type: "button", class: "sp-pop-item", "data-reason": r }, r)));
      on(el, "click", (e) => {
        const b = e.target.closest(".sp-pop-item");
        if (!b || !pop || pop.el !== el) return;
        card.reported = true;
        card.reportText.textContent = "Reported";
        card.report.disabled = true;
        card.report.classList.add("is-ok");
        el.replaceChildren(h("p", { class: "sp-pop-done", role: "status" }, icon("check", { size: 16 }), `Thanks. Reported as “${b.dataset.reason}”.`));
        fadeIn(el.firstChild, 200);
        P.haptic(8);
        say(`Reported ${card.model.name}'s answer as ${b.dataset.reason}.`);
        pop.timer = later(() => closePop(), 1800);
      });
      card.actions.append(el);
      card.report.setAttribute("aria-expanded", "true");
      pop = { el, card, timer: null };
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      void el.offsetWidth;
      el.classList.remove("is-pre");
      if (card.report.matches(":focus-visible")) el.querySelector("button").focus({ preventScroll: true });
    }
    function closePop(now) {
      if (!pop) return;
      const { el, card, timer } = pop;
      pop = null;
      cancel(timer);
      card.report.setAttribute("aria-expanded", "false");
      if (el.contains(document.activeElement) && !card.report.disabled) card.report.focus({ preventScroll: true });
      if (now) return el.remove();
      el.classList.add("is-closing");
      later(() => el.remove(), 130);
    }
    on(root, "pointerdown", (e) => { if (pop && !pop.el.contains(e.target) && !pop.card.report.contains(e.target)) closePop(); });
    on(root, "keydown", (e) => { if (e.key === "Escape" && pop) { e.stopPropagation(); closePop(); } });

    /* ---------- layout: which tabs and cards are out, and where everything sits ---------- */
    const outOfRow = (tab) => tab.classList.contains("is-gone") || tab.classList.contains("is-out");
    function unpin(tab) {
      tab.style.left = tab.style.top = tab.style.width = tab.style.transition = tab.style.transform = "";
    }
    function applyLayout(turn, ctx) {
      const kept = turn.kept, n = turn.cards.length, keptAt = kept ? turn.cards.findIndex((c) => c.id === kept) : -1;
      for (const c of turn.cards) {
        const tab = c.tab, show = !kept || c.id === kept;
        cancel(c.outTimer);
        if (show) {
          if (outOfRow(tab)) { tab.classList.remove("is-gone", "is-out"); unpin(tab); }
          tab.inert = false;
        } else if (ctx && ctx.t0.has(c) && !tab.classList.contains("is-gone")) {
          // Leaves the row at once so the others can close up, and fades where it stood.
          const r = ctx.t0.get(c);
          tab.style.left = `${r.left - ctx.list0.left}px`;
          tab.style.top = `${r.top - ctx.list0.top}px`;
          tab.style.width = `${r.width}px`;
          tab.style.transform = "none";
          tab.style.transition = "opacity 140ms ease";
          tab.classList.add("is-out");
          tab.inert = true;
          c.outTimer = later(() => { tab.classList.remove("is-out"); tab.classList.add("is-gone"); unpin(tab); }, 150);
        } else {
          tab.classList.remove("is-out");
          tab.classList.add("is-gone");
          unpin(tab);
          tab.inert = true;
        }
      }

      const missing = kept ? [] : ORDER.filter((id) => !turn.cards.some((c) => c.id === id));
      const sig = missing.join(",");
      if (turn.compareRow.dataset.sig !== sig) {
        turn.compareRow.dataset.sig = sig;
        turn.compareRow.replaceChildren(...missing.map((id) =>
          h("button", { type: "button", class: "sp-ghost", "data-model": id, "aria-label": `Compare with ${P.model(id).name}` }, h("span", { class: "sp-dot" }), P.model(id).name)));
      }
      const showCompare = missing.length > 0, showAlts = !!kept;
      // These arrive a beat late, once the tab that is moving has cleared their place.
      const lateIn = [showCompare && turn.compare.hidden && turn.compare, showAlts && turn.alts.hidden && turn.alts];
      turn.compare.hidden = !showCompare;
      turn.alts.hidden = !showAlts;
      if (ctx) for (const el of lateIn) el && fadeIn(el, 200, reduced() ? 0 : 120);
      if (kept) {
        const others = turn.cards.filter((c) => c.id !== kept).map((c) => c.model.name);
        turn.altsTitle.textContent = plural(others.length, "alternate");
        turn.altsNames.textContent = others.join(" · ");
        turn.alts.setAttribute("aria-label", `Show ${plural(others.length, "alternate")}: ${others.join(", ")}`);
      }

      const solo = (kept ? 1 : n) === 1, wasSolo = turn.tabsEl.classList.contains("is-solo");
      turn.tabsEl.classList.toggle("is-solo", solo);
      // A tab on its own has room for a longer meter. The meter fades to its new wording; it never slides.
      if (ctx && solo !== wasSolo) for (const c of turn.cards) if (c.state === "done" && !outOfRow(c.tab) && !c.tab.classList.contains("is-out")) fadeIn(c.meter, 200, solo ? 80 : 0);
      turn.deck.classList.toggle("is-kept", !!kept);
      turn.deck.classList.toggle("is-wide", !!kept || n === 1);
      const byDistance = kept ? turn.cards.map((c, i) => i).filter((i) => i !== keptAt).sort((a, b) => Math.abs(a - keptAt) - Math.abs(b - keptAt) || a - b) : [];
      turn.cards.forEach((c, i) => {
        if (kept) c.slot.dataset.depth = String(i === keptAt ? 0 : Math.min(2, byDistance.indexOf(i) + 1));
        else delete c.slot.dataset.depth;
        c.slot.inert = !!kept && i !== keptAt;
        syncFoot(turn, c);
        setMeter(turn, c, !!ctx);
      });

      const alone = n < 2;
      turn.sw.disabled = alone;
      const same = n > 1 && turn.cards.every((c) => c.text === turn.cards[0].text);
      const hint = alone ? "Add a model to compare." : !turn.diff ? "Show what only one model said." : same ? "One sample here, so nothing differs." : "Highlighted: only this model said it.";
      if (turn.hint.textContent !== hint) { turn.hint.textContent = hint; if (ctx) fadeIn(turn.hint, 200); }
      turn.sw.setAttribute("aria-checked", String(turn.diff && !alone));
      turn.el.classList.toggle("is-diff", turn.diff && !alone);
    }

    /** Reads where the tabs and cards sit (layout positions: transforms do not count). */
    function measure(turn) {
      if (!turn.el.isConnected) return;
      const open = turn.title.classList.contains("is-open");
      turn.more.hidden = !open && turn.title.scrollHeight <= turn.title.clientHeight + 1;
      turn.vis = turn.cards.filter((c) => !outOfRow(c.tab));
      // Tab centres to a fraction of a pixel (offsetLeft rounds). Widths are read, not positions, so a tab that is
      // part-way through a move still measures as where it will rest.
      let x = parseFloat(getComputedStyle(turn.tabsEl).paddingLeft) || 0;
      for (const c of turn.vis) {
        const w = c.tab.getBoundingClientRect().width || c.tab.offsetWidth;
        c.cx = x + w / 2;
        c.dotY = c.tab.offsetTop + DOT_Y;
        x += w;
      }
      const deck = turn.deck, max = Math.max(0, deck.scrollWidth - deck.clientWidth);
      turn.snaps = turn.cards.map((c) => Math.max(0, Math.min(max, c.slot.offsetLeft + c.slot.offsetWidth / 2 - deck.clientWidth / 2)));
    }

    const rayLevel = (n, k) => (RAY_YS[n] || RAY_YS[3])[n - 1 - k];
    function rayD(x, y, dotY, snap) {
      // At rest on a 1x screen the 1.5px line is snapped to the pixel grid; on a phone it sits on the dot's exact centre.
      const x0 = faceX(y, 1);
      if (snap && devicePixelRatio < 2) x = Math.round(x - 0.75) + 0.75;
      if (x - CORNER < x0 + 1) return `M${x0} ${y}L${x} ${dotY}`;
      return `M${x0} ${y}H${x - CORNER}A${CORNER} ${CORNER} 0 0 1 ${x} ${y + CORNER}V${dotY}`;
    }
    const light = (c) => { c.lit = true; c.tab.classList.add("is-lit"); };
    /** One line per visible tab, from the prism to that tab's dot. A line whose tab stays keeps hold of it
        while the tab moves (`follow`); a line whose tab leaves fades with it; a new line draws. */
    function drawRays(turn, { animate = false, delay = 0, follow = false } = {}) {
      const vis = turn.vis, n = vis.length, draw = animate && !reduced(), here = new Set(vis);
      if (turn.rayRaf) { cancelAnimationFrame(turn.rayRaf); turn.rayRaf = 0; }
      for (const c of turn.cards) {
        if (!c.ray || here.has(c)) continue;
        const p = c.ray;
        c.ray = null;
        if (animate) { p.style.transition = "opacity 120ms ease"; p.style.opacity = "0"; later(() => p.remove(), 140); }
        else p.remove();
      }
      const moving = [], fresh = [];
      vis.forEach((c, k) => {
        const y = rayLevel(n, k);
        if (c.ray && draw && follow) return moving.push({ c, y0: c.rayY, y1: y });
        if (!c.ray) {
          c.ray = svg("path", { class: "sp-ray", "data-model": c.id, pathLength: "1", "stroke-dasharray": "1 2" });
          if (draw) c.ray.style.strokeDashoffset = "1";
          turn.raysHost.append(c.ray);
          fresh.push(c);
        }
        c.rayY = y;
        c.ray.setAttribute("d", rayD(c.cx, y, c.dotY, true));
      });
      if (!draw) {
        if (animate) for (const c of fresh) fadeIn(c.ray, 200);
        vis.forEach(light);
        return;
      }
      void turn.beam.getBoundingClientRect();
      fresh.forEach((c, k) => {
        c.ray.style.transition = `stroke-dashoffset 380ms ${EASE_STD} ${delay + k * 40}ms`;
        c.ray.style.strokeDashoffset = "0";
        if (!c.lit) later(() => light(c), delay + k * 40 + 310);
      });
      if (!moving.length) return;
      // Read where each tab is on screen right now and end its line there, every frame until the spring has settled.
      const t0 = performance.now(), ms = spring.ms + 80;
      const step = (now) => {
        turn.rayRaf = 0;
        if (dead || !turn.el.isConnected) return;
        const e = (now - t0) / ms, lift = 1 - Math.pow(1 - Math.min(1, Math.max(0, now - t0) / 280), 3);
        const box = turn.beam.getBoundingClientRect();
        for (const m of moving) {
          const c = m.c;
          if (!c.ray) continue;
          if (e >= 1) { c.rayY = m.y1; c.ray.setAttribute("d", rayD(c.cx, m.y1, c.dotY, true)); continue; }
          const r = c.tab.getBoundingClientRect();
          c.rayY = m.y0 + (m.y1 - m.y0) * lift;
          c.ray.setAttribute("d", rayD(r.left + r.width / 2 - box.left, c.rayY, c.dotY, false));
        }
        if (e < 1) turn.rayRaf = requestAnimationFrame(step);
      };
      step(t0);
    }
    /** The signature moment: the beam draws to the prism, then splits, one line per lens. */
    function refract(turn) {
      const { beamIn, prism } = turn;
      if (reduced()) {
        beamIn.style.transition = prism.style.transition = "";
        beamIn.style.strokeDashoffset = prism.style.opacity = "";
        fadeIn(turn.beam, 200);
        return drawRays(turn, { animate: false });
      }
      beamIn.style.transition = prism.style.transition = "none";
      beamIn.style.strokeDashoffset = "1";
      prism.style.opacity = "0";
      drawRays(turn, { animate: true, delay: 300 });   // also commits the two starting values above
      beamIn.style.transition = `stroke-dashoffset 320ms ${EASE_STD} 40ms`;
      beamIn.style.strokeDashoffset = "0";
      prism.style.transition = "opacity 200ms ease 40ms";
      prism.style.opacity = "1";
    }

    /** Scroll position → indicator. Runs on every scroll event, with no easing of its own. */
    function syncScroll(turn, force) {
      const cards = turn.cards, n = cards.length;
      if (!turn.vis.length) return;
      let p, x;
      if (turn.kept || n === 1) {
        p = turn.kept ? cards.findIndex((c) => c.id === turn.kept) : 0;
        x = turn.vis[0].cx;
      } else {
        const s = turn.snaps, at = turn.deck.scrollLeft;
        p = n - 1;
        for (let i = 0; i < n - 1; i++) {
          if (at < s[i + 1]) { p = i + (s[i + 1] > s[i] ? Math.max(0, (at - s[i]) / (s[i + 1] - s[i])) : 0); break; }
        }
        const i = Math.min(n - 2, Math.floor(p)), f = p - i;
        x = cards[i].cx + (cards[i + 1].cx - cards[i].cx) * f;
      }
      turn.ind.style.transition = turn.indMode === "spring" && !reduced() ? `transform ${spring.ms}ms ${spring.easing}` : "none";
      turn.ind.style.transform = `translateX(${(x - 16).toFixed(2)}px)`;
      cards.forEach((c, k) => { c.indEl.style.opacity = String(Math.max(0, Math.min(1, 1 - (Math.abs(p - k) - 0.3) / 0.4)).toFixed(3)); });
      const near = Math.round(p);
      if (near !== turn.current || force) {
        turn.current = near;
        cards.forEach((c, k) => {
          c.tab.setAttribute("aria-selected", String(k === near));
          c.slot.classList.toggle("is-side", !turn.kept && k !== near);
        });
      }
    }
    function scrollToCard(turn, i, smooth) {
      turn.deck.scrollTo({ left: turn.snaps[i], behavior: smooth && !reduced() ? "smooth" : "auto" });
    }

    /**
     * Changes what is in the row (keep, fan out, compare) and moves everything from where it is on screen
     * to where it now belongs. Starts from the live position, so a second call mid-flight just retargets.
     */
    function relayout(turn, mutate, afterLayout) {
      const liveNow = !!turn.el && turn.el.isConnected, move = liveNow && !reduced();
      const b0 = new Map(), t0 = new Map(), o0 = new Map();
      let list0 = null;
      if (move) {
        list0 = turn.tabsEl.getBoundingClientRect();
        for (const c of turn.cards) {
          b0.set(c, c.body.getBoundingClientRect());
          o0.set(c, getComputedStyle(c.body).opacity);
          if (!outOfRow(c.tab)) t0.set(c, c.tab.getBoundingClientRect());
        }
      }
      mutate();
      applyLayout(turn, liveNow ? { t0, list0 } : null);
      for (const c of turn.cards) {
        cancel(c.flipTimer);
        c.body.style.transition = "none";
        c.body.style.transform = "none";
        if (!c.tab.classList.contains("is-out")) { c.tab.style.transition = "none"; c.tab.style.transform = "none"; }
      }
      measure(turn);
      afterLayout && afterLayout();
      if (move) {
        const plan = turn.cards.map((c) => ({
          c, from: b0.get(c), L: c.body.getBoundingClientRect(),
          tabFrom: outOfRow(c.tab) ? null : t0.get(c), tabL: outOfRow(c.tab) ? null : c.tab.getBoundingClientRect(),
        }));
        for (const { c, from, L, tabFrom, tabL } of plan) {
          if (from && L.width && L.height) {
            const sx = from.width / L.width, sy = from.height / L.height;
            c.body.style.transform = `translate(${from.left - L.left - (L.width / 2) * (1 - sx)}px, ${from.top - L.top}px) scale(${sx}, ${sy})`;
          } else c.body.style.transform = "";
          // The fade starts from the opacity it has on screen now, like the position does.
          c.body.style.opacity = o0.get(c);
          if (tabL) c.tab.style.transform = tabFrom ? `translateX(${tabFrom.left + tabFrom.width / 2 - (tabL.left + tabL.width / 2)}px)` : "";
        }
        void turn.el.offsetWidth;
        for (const { c, from, tabFrom, tabL } of plan) {
          c.body.style.transition = `transform ${spring.ms}ms ${spring.easing}, opacity 200ms ease`;
          c.body.style.transform = "";
          c.body.style.opacity = "";
          if (!from) c.body.animate([{ opacity: 0, transform: "scale(0.97)", offset: 0 }], { duration: 320, easing: EASE_OUT });
          if (tabL) {
            c.tab.style.transition = `transform ${spring.ms}ms ${spring.easing}`;
            c.tab.style.transform = "";
            if (!tabFrom) fadeIn(c.tab, 200, 150);   // after the moving tabs have cleared its place
          }
          c.flipTimer = later(() => { c.body.style.transition = ""; if (!c.tab.classList.contains("is-out")) c.tab.style.transition = ""; }, spring.ms + 60);
        }
      } else {
        for (const c of turn.cards) {
          c.body.style.transition = c.body.style.transform = "";
          if (!c.tab.classList.contains("is-out")) c.tab.style.transition = c.tab.style.transform = "";
        }
        if (liveNow) { fadeIn(turn.deck, 200); fadeIn(turn.tabsEl, 200); }
      }
      drawRays(turn, { animate: liveNow, follow: true, delay: 150 });
      turn.indMode = liveNow ? "spring" : "scroll";
      cancel(turn.indTimer);
      turn.indTimer = later(() => { turn.indMode = "scroll"; }, spring.ms);
      syncScroll(turn, true);
    }

    /* ---------- the three gestures on a deck ---------- */
    function toggleDiff(turn) {
      if (turn.cards.length < 2) return;
      turn.diff = !turn.diff;
      P.haptic(6);
      applyLayout(turn, { t0: new Map(), list0: null });   // colour and opacity only; nothing moves
      if (turn.diff) turn.cards.forEach(revealUnique);
      say(turn.diff ? "Differences on. Highlighted: only this model said it." : "Differences off.");
    }
    /** Differences is no use if every highlight is below the fold: bring the first one into view. */
    function revealUnique(card) {
      const box = card.scroll.getBoundingClientRect(), marks = [...card.answer.querySelectorAll(".u")];
      if (!marks.length || !box.height) return;
      if (marks.some((u) => { const r = u.getBoundingClientRect(); return r.top >= box.top && r.bottom <= box.bottom; })) return;
      const top = card.scroll.scrollTop + marks[0].getBoundingClientRect().top - box.top - Math.min(96, box.height * 0.3);
      card.scroll.scrollTo({ top, behavior: reduced() ? "auto" : "smooth" });
    }
    function keep(turn, card) {
      if (turn.kept) return;
      const hadFocus = document.activeElement === card.keepBtn, others = turn.cards.length - 1;
      P.haptic(10);
      closePop(true);
      cancel(turn.zTimer);
      for (const c of turn.cards) c.slot.style.zIndex = "";
      relayout(turn, () => { turn.kept = card.id; });
      turn.thread.lenses = new Set([card.id]);
      syncComposer();
      // The button that was tapped is gone; what replaced it (the next questions) should be in view.
      if (!card.next.hidden) card.scroll.scrollTo({ top: card.scroll.scrollHeight, behavior: reduced() ? "auto" : "smooth" });
      if (hadFocus) turn.alts.focus({ preventScroll: true });
      say(`Continuing with ${card.model.name}. ${plural(others, "alternate")} set aside.`);
    }
    function fan(turn) {
      if (!turn.kept) return;
      const keptAt = turn.cards.findIndex((c) => c.id === turn.kept), hadFocus = document.activeElement === turn.alts;
      P.haptic(8);
      // The alternates come out from behind the kept card, so the stacking order outlives the stack.
      cancel(turn.zTimer);
      for (const c of turn.cards) c.slot.style.zIndex = String(3 - Number(c.slot.dataset.depth || 0));
      turn.zTimer = later(() => { for (const c of turn.cards) c.slot.style.zIndex = ""; }, spring.ms + 60);
      relayout(turn, () => { turn.kept = null; }, () => { turn.deck.scrollLeft = turn.snaps[keptAt]; });
      turn.thread.lenses = new Set(turn.cards.map((c) => c.id));
      syncComposer();
      if (hadFocus) turn.cards[keptAt].tab.focus({ preventScroll: true });
      say(`Showing all ${turn.cards.length} answers.`);
    }
    function compareWith(turn, id) {
      if (turn.kept || turn.cards.some((c) => c.id === id)) return;
      const answer = P.answerFor(turn.question, id);
      const card = makeCard(turn, id, answer.text, turn.cards.some((c) => c.text === answer.text), false);
      P.haptic(8);
      relayout(turn, () => { turn.cards.push(card); buildCard(turn, card); });
      // Comparing switches that lens on: the next question goes to every model shown here, until one is kept.
      turn.thread.lenses = new Set(turn.cards.map((c) => c.id));
      syncComposer();
      turn.indMode = "scroll";
      scrollToCard(turn, turn.cards.length - 1, true);
      say(`Asking ${card.model.name} the same question.`);
    }

    /* ---------- start ---------- */
    renderHome();
    syncComposer();
    if (!reduced()) {
      // Once, on arrival: the mark draws itself. Light in, three lines out.
      const all = [logoIn, ...logoRays];
      for (const p of all) p.style.strokeDashoffset = "1";
      void logo.getBoundingClientRect();
      all.forEach((p, i) => {
        p.style.transition = `stroke-dashoffset ${i ? 380 : 320}ms ${EASE_STD} ${i ? 320 + i * 40 : 120}ms`;
        p.style.strokeDashoffset = "0";
      });
    }

    let lastW = 0;
    const ro = new ResizeObserver(() => {
      if (dead) return;
      const w = root.clientWidth;
      if (shown && shown.el && shown.el.isConnected) {
        measure(shown);
        drawRays(shown, { animate: false });
        shown.indMode = "scroll";
        syncScroll(shown, true);
      }
      if (w !== lastW) { lastW = w; autosize(); }
    });
    ro.observe(root);

    return {
      destroy() {
        dead = true;
        ac.abort();
        ro.disconnect();
        for (const id of timers) clearTimeout(id);
        timers.clear();
        for (const th of threads) for (const turn of th.turns) {
          if (turn.rayRaf) cancelAnimationFrame(turn.rayRaf);
          for (const c of turn.cards) c.stream && c.stream.stop();
        }
        for (const a of root.getAnimations({ subtree: true })) a.cancel();
        root.replaceChildren();
        root.style.removeProperty("--spring");
        root.style.removeProperty("--spring-ms");
      },
      setTheme() {},   // every colour is a custom property on root[data-theme]
    };
  }

  Prism.register({
    id: "spectrum",
    name: "Spectrum",
    tagline: "Ask once, read each model's answer side by side, and keep the one you want.",
    signature: "dark",
    mount,
  });
})();
