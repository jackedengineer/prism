/* Folio: answers are pages, not chat bubbles.
   Contents lists the threads like a table of contents. A thread is one page of numbered sections; you move
   through it by its headings (the rail) and ask about one paragraph in place (a footnote under it).
   Motion is text-level and brief: the page push, the marker behind a chosen paragraph, words fading in. */
(() => {
  "use strict";
  const P = window.Prism;
  if (!P) return;

  const MOVE = "cubic-bezier(0.2, 0, 0, 1)"; // anything that changes place, 300ms
  const MARKS = ["\u2020", "\u2021", "\u00A7", "\u2016", "\u00B6"]; // dagger, double dagger, section, parallels, pilcrow
  const SIZES = [["s", "Small"], ["m", "Medium"], ["l", "Large"]];
  const REASONS = ["Incorrect", "Harmful", "Not helpful"];
  const HEAD_TOP = 16; // where a heading rests under the bar after a jump
  const NOTICE = "AI answers can be wrong. Check what matters.";

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  /** Straight quotes to true quotes. Never applied to code. */
  const typo = (s) => s
    .replace(/(\w)'(?=\w)/g, "$1\u2019")
    .replace(/(^|[\s(\[])"(?=\S)/g, "$1\u201C").replace(/"/g, "\u201D")
    .replace(/(^|[\s(\[])'(?=\S)/g, "$1\u2018").replace(/'/g, "\u2019");
  const clock = () => { const d = new Date(); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
  const longestWord = (q) => (q.toLowerCase().match(/[a-z-]+/g) || []).sort((a, b) => b.length - a.length)[0] || "";

  /** A cubic-bezier as a function, for the one thing CSS can't ease: scroll position. */
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const fx = (t) => ((ax * t + bx) * t + cx) * t, fy = (t) => ((ay * t + by) * t + cy) * t, dfx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = fx(t) - x, d = dfx(t); if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break; t = clamp(t - e / d, 0, 1); }
      return fy(t);
    };
  }
  const easeMove = bezier(0.2, 0, 0, 1);

  function mount(root) {
    const h = P.h;
    const ac = new AbortController();
    const on = (el, type, fn, opts) => el.addEventListener(type, fn, Object.assign({ signal: ac.signal }, opts));
    let dead = false;
    const timers = new Set(), rafs = new Set(), observers = new Set(), undo = [];
    const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms); timers.add(id); return id; };
    const unlater = (id) => { clearTimeout(id); timers.delete(id); };
    const frame = (fn) => { const id = requestAnimationFrame((ts) => { rafs.delete(id); if (!dead) fn(ts); }); rafs.add(id); return id; };
    const unframe = (id) => { cancelAnimationFrame(id); rafs.delete(id); };
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    const still = () => P.reduced();
    const fade = (el, ms = 200) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease" });

    const state = { view: "contents", thread: null, size: "m", focus: null, asking: false, pop: false };
    let uid = 0, quietUntil = 0, aim = null, railCur = -1, pitch = 16, scrub = null, scrollAnim = 0, scrollTick = 0;
    let pendingReset = false, swallowClick = false, hairTimer = 0, swipe = null;
    const quiet = (ms) => { quietUntil = Math.max(quietUntil, performance.now() + ms); };

    const threads = P.data.threads.map((t) => {
      const m = P.model(t.model);
      return thread({ id: t.id, group: t.group, when: t.when, title: t.title, topic: same(t.question, P.data.mainQuestion) }, [
        { q: t.question, md: t.answer, model: t.model, when: t.when, state: "done", ms: m.firstWordMs + (P.wordCount(t.answer) / m.wordsPerSecond) * 1000 },
      ]);
    });
    function thread(meta, sections) { return Object.assign({ sections, el: null, body: null, next: null, spacer: null, stops: [], scrollTop: 0, marks: 0, stream: null }, meta); }

    /* ---------- small parts ---------- */

    const status = h("div", { class: "fo-sr", role: "status" });
    const say = (text) => { status.textContent = ""; frame(() => { status.textContent = text; }); };
    const swap = (a, b) => h("span", { class: "fo-swap" }, h("span", { class: "fo-swap-a" }, a), h("span", { class: "fo-swap-b", "aria-hidden": "true" }, b));
    const notice = () => h("p", { class: "fo-fine" }, NOTICE);

    function legacyCopy(text) {
      const ta = h("textarea", { class: "fo-sr", "aria-hidden": "true", tabindex: "-1", readonly: true });
      ta.value = text;
      wrap.append(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove();
      return ok;
    }
    async function copyText(text, done) {
      const had = document.activeElement;
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch { ok = legacyCopy(text); if (had && had.isConnected) had.focus({ preventScroll: true }); }
      if (dead) return;
      done(ok);
      say(ok ? "Copied" : "Could not copy");
    }

    /** The field and its round button. The button is Send, or Stop while an answer is being written. */
    function composer({ placeholder, onSend, onStop, onInput }) {
      const ta = h("textarea", { class: "fo-input", rows: "1", placeholder, "aria-label": placeholder, enterkeyhint: "send", autocomplete: "off", autocapitalize: "sentences" });
      const btn = h("button", { type: "button", class: "fo-send", "aria-label": "Send", disabled: true },
        h("span", { class: "fo-send-i fo-send-up" }, P.icon("send", { size: 18, stroke: 2.2 })),
        h("span", { class: "fo-send-i fo-send-stop" }, P.icon("stop", { size: 20 })));
      const el = h("div", { class: "fo-field" }, ta, btn);
      let busy = false;
      const sync = () => {
        ta.style.height = "auto";
        if (ta.scrollHeight) ta.style.height = `${Math.min(ta.scrollHeight, 144)}px`;
        const has = ta.value.trim().length > 0;
        btn.disabled = !busy && !has;
        onInput && onInput(has);
      };
      const submit = () => {
        if (busy) return onStop && onStop();
        const q = ta.value.trim().replace(/\s+/g, " ");
        if (q) onSend(q);
      };
      on(ta, "input", sync);
      on(ta, "keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) submit(); } });
      on(btn, "click", submit);
      return {
        el, ta, sync,
        set(v) { ta.value = v; sync(); },
        hint(text) { ta.placeholder = text; ta.setAttribute("aria-label", text); },
        busy(b) { busy = b; el.classList.toggle("is-busy", b); btn.setAttribute("aria-label", b ? "Stop" : "Send"); sync(); },
      };
    }

    /* ---------- contents ---------- */

    const today = new Date();
    const listEl = h("div", { class: "fo-list" });
    const sugg = h("div", { class: "fo-sugg" }, h("p", { class: "fo-label fo-sugg-label" }, "Try asking"),
      P.data.suggestions.map((q) => h("button", { type: "button", class: "fo-sugg-link", onclick: () => { homeComposer.set(q); if (finePointer.matches) homeComposer.ta.focus(); } }, typo(q))));
    const homeComposer = composer({ placeholder: "Ask a question", onSend: sendFromContents, onInput: (has) => { sugg.hidden = has; } });
    const scrim = h("div", { class: "fo-scrim", "aria-hidden": "true" });
    const listScroll = h("div", { class: "fo-list-scroll" },
      h("div", { class: "fo-toc" },
        h("header", { class: "fo-mast" },
          h("h1", { class: "fo-mast-name" }, h("span", { class: "fo-mast-mark" }, P.icon("prism", { size: 13, stroke: 2.6 })), "Prism"),
          h("time", { class: "fo-label", datetime: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}` },
            today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }))),
        listEl));
    const contents = h("div", { class: "fo-view fo-contents" }, listScroll, h("footer", { class: "fo-dock" }, sugg, homeComposer.el, notice()), scrim);

    function excerptOf(t) {
      const s = t.sections[0];
      if (!s) return "";
      if (s.state !== "done") return `${P.model(s.model).name} is writing`;
      const text = typo(P.plain(s.md));
      if (s.stopped) return text.split(/\s+/).slice(0, s.shown).join(" ") || "Stopped before the first word";
      return text.slice(0, 160);
    }
    function renderList() {
      const groups = [];
      for (const t of threads) { let g = groups.find((x) => x.name === t.group); if (!g) groups.push((g = { name: t.group, items: [] })); g.items.push(t); }
      listEl.replaceChildren(...groups.map((g) => h("section", { class: "fo-group" },
        h("h2", { class: "fo-label fo-group-name" }, g.name),
        h("ul", { class: "fo-entries", role: "list" }, g.items.map((t) => h("li", { class: "fo-entry" },
          h("button", { type: "button", class: "fo-row", "data-id": t.id, onclick: () => openThread(t) },
            h("span", { class: "fo-row-title" }, typo(t.title)),
            h("span", { class: "fo-row-when" }, t.when),
            h("span", { class: "fo-row-excerpt" }, excerptOf(t)),
            h("span", { class: "fo-row-model" }, t.sections[0] ? P.model(t.sections[0].model).name : ""))))))));
    }
    const rowOf = (t) => (t ? listEl.querySelector(`[data-id="${t.id}"]`) : null);
    function updateEntry(t) {
      const row = rowOf(t);
      if (!row || !t.sections[0]) return;
      row.querySelector(".fo-row-excerpt").textContent = excerptOf(t);
      row.querySelector(".fo-row-model").textContent = P.model(t.sections[0].model).name;
    }
    function refreshContents() {
      pendingReset = false;
      homeComposer.set("");
      renderList();
    }

    /* ---------- page ---------- */

    const backBtn = h("button", { type: "button", class: "fo-back", onclick: () => goBack() }, P.icon("left", { size: 20, stroke: 2 }), h("span", null, "Contents"));
    const aaBtn = h("button", { type: "button", class: "fo-aa", "aria-label": "Text size", "aria-expanded": "false", onclick: () => (state.pop ? closePop() : openPop()) }, h("span", { "aria-hidden": "true" }, "Aa"));
    const pop = h("div", { class: "fo-pop", role: "group", "aria-label": "Text size", inert: true },
      SIZES.map(([id, label]) => h("button", { type: "button", class: "fo-size", "data-size": id, "aria-label": `${label} text`, "aria-pressed": String(id === state.size), onclick: () => setSize(id) }, h("span", { "aria-hidden": "true" }, "A"))));
    const bar = h("header", { class: "fo-bar" }, backBtn, aaBtn, h("div", { class: "fo-hair", "aria-hidden": "true" }, h("i")));

    const scroller = h("div", { class: "fo-page-scroll" });
    const ticksEl = h("div", { class: "fo-ticks", "aria-hidden": "true" });
    const railN = h("span", { class: "fo-rail-n" }), railT = h("span", { class: "fo-rail-t" });
    const railAt = h("div", { class: "fo-rail-at", "aria-hidden": "true" }, h("div", { class: "fo-rail-label" }, railN, railT));
    const rail = h("div", { class: "fo-rail", role: "slider", tabindex: "0", "aria-label": "Outline", "aria-orientation": "vertical", inert: true }, ticksEl, railAt);

    const copyBlk = h("button", { type: "button", class: "fo-tbtn", onclick: () => state.focus && copyText(textOf(state.focus), (ok) => {
      copyBlk.querySelector(".fo-swap-b").textContent = ok ? "Copied" : "Not copied";
      copyBlk.dataset.flash = "";
      unlater(copyBlk.foFlash);
      copyBlk.foFlash = later(() => { delete copyBlk.dataset.flash; }, 1500);
    }) }, swap("Copy", "Copied"));
    const trayActs = h("div", { class: "fo-tray-acts" },
      h("button", { type: "button", class: "fo-tbtn fo-tbtn-main", onclick: () => startAsk() }, h("span", { class: "fo-mark", "aria-hidden": "true" }, MARKS[0]), "Ask about this"),
      copyBlk,
      h("button", { type: "button", class: "fo-tbtn fo-tbtn-end", onclick: () => clearFocus() }, "Done"));
    const quoteMark = h("span", { class: "fo-mark", "aria-hidden": "true" }), quoteText = h("span", { class: "fo-quote-text" });
    const hintText = h("span", null);
    const hintBtn = h("button", { type: "button", class: "fo-hint", onclick: () => { pageComposer.set(hintBtn.dataset.q || ""); if (finePointer.matches) pageComposer.ta.focus({ preventScroll: true }); } }, hintText);
    const trayQuote = h("div", { class: "fo-tray-quote", inert: true },
      h("div", { class: "fo-quote" }, quoteMark, quoteText, h("button", { type: "button", class: "fo-quote-x", "aria-label": "Remove quote", onclick: () => clearFocus() }, P.icon("close", { size: 16, stroke: 2 }))),
      hintBtn);
    const tray = h("div", { class: "fo-tray", role: "group", "aria-label": "Paragraph", inert: true }, trayActs, trayQuote);

    const bodyEl = h("div", { class: "fo-body" }, scroller, rail, tray);
    const pageComposer = composer({ placeholder: "Ask a follow-up", onSend: sendFromPage, onStop: () => { const t = state.thread; t && t.stream && t.stream.stop(); } });
    const page = h("div", { class: "fo-view fo-page", inert: true }, bar, pop, bodyEl, h("footer", { class: "fo-dock" }, pageComposer.el, notice()));

    const wrap = h("div", { class: "fo", "data-view": "contents", "data-size": state.size }, contents, page, status);

    const isLive = (t) => t === state.thread && state.view === "page";
    const topIn = (el) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const restY = (t, ref) => (ref === t.sections[0].num ? 0 : topIn(ref) - HEAD_TOP);
    const textOf = (blk) => Array.from(blk.querySelectorAll(":scope > .w"), (w) => w.textContent).join(" ");

    /* ----- building a page ----- */

    function buildArticle(t) {
      t.body = h("div", { class: "fo-flow" });
      t.next = h("nav", { class: "fo-next", "aria-label": "Ask next", hidden: true });
      t.tip = h("p", { class: "fo-label fo-tip" }, `${finePointer.matches ? "Click" : "Tap"} any paragraph to ask about it`);
      t.spacer = h("div", { class: "fo-spacer", "aria-hidden": "true" });
      t.el = h("article", { class: "fo-article" }, t.body, t.spacer);
      t.body.append(...t.sections.map((s, i) => buildSection(t, s, i)), t.next, t.tip);
      renderNext(t);
    }

    function setState(s, st) {
      s.state = st;
      s.el.dataset.state = st;
      s.byWait.setAttribute("aria-hidden", String(st !== "waiting"));
      s.byMeta.setAttribute("aria-hidden", String(st === "waiting"));
    }

    function buildSection(t, s, i) {
      const m = P.model(s.model);
      const act = (label, fn, cls) => h("button", { type: "button", class: `fo-act${cls ? " " + cls : ""}`, onclick: fn }, label);
      s.num = h("div", { class: "fo-num", "aria-hidden": "true" }, String(i + 1));
      s.byWait = h("span", { class: "fo-by-wait" }, `${m.name} is reading your question`);
      s.byMeta = h("span", { class: "fo-by-meta" }, `${m.name} \u00B7 ${s.when}`);
      s.answer = h("div", { class: "fo-answer" });
      s.box = h("div", { class: "fo-answer-box" }, s.answer);
      s.colo = h("p", { class: "fo-label fo-colo" });
      s.ask = h("p", { class: "fo-label fo-ask", "aria-hidden": "true" });
      s.copyBtn = act("Copy", () => copyText(typo(P.plain(s.md)).split(/\s+/).slice(0, s.stopped ? s.shown : undefined).join(" "), (ok) => notify(s, ok ? "Copied to the clipboard" : "Could not copy", 1600)));
      s.reportBtn = act("Report", () => setMode(s, "report"));
      s.modelP = h("div", { class: "fo-acts-p", "data-p": "model", inert: true });
      s.after = h("footer", { class: "fo-after", "data-mode": "base" },
        h("div", { class: "fo-colo-line" }, s.colo, s.ask),
        h("div", { class: "fo-acts" },
          h("div", { class: "fo-acts-p", "data-p": "base" }, s.copyBtn, act("Another model", () => setMode(s, "model")), s.reportBtn),
          h("div", { class: "fo-acts-p", "data-p": "report", inert: true }, REASONS.map((r) => act(r, () => sendReport(s, r))), act("Cancel", () => setMode(s, "base"), "fo-act-quiet")),
          s.modelP));
      s.modelP.append(...P.data.models.map((x) => h("button", { type: "button", class: "fo-act", "data-model": x.id, onclick: () => reanswer(t, s, x.id) }, x.name)), act("Cancel", () => setMode(s, "base"), "fo-act-quiet"));
      const len = s.q.length > 200 ? "xlong" : s.q.length > 110 ? "long" : null;
      s.el = h("section", { class: "fo-sec" },
        h("header", { class: "fo-head" }, s.num, h("h2", { class: "fo-q", "data-len": len }, typo(s.q)), h("p", { class: "fo-label fo-by" }, s.byWait, s.byMeta)),
        s.box, s.after);
      setState(s, s.state);
      if (s.state === "done") {
        P.renderInto(s.answer, s.md);
        for (const w of s.answer.querySelectorAll(".w")) setWord(w, false);
        s.answer.dataset.set = "";
        dress(s.answer);
        fillColophon(s);
      }
      return s.el;
    }

    /** True quotes outside code; a new word fades in, opacity only. */
    function setWord(w, live) {
      if (!w.classList.contains("c") && !w.closest("pre")) { const t = typo(w.textContent); if (t !== w.textContent) w.textContent = t; }
      if (live) w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease" });
    }

    /** A finished answer: its paragraphs and list items become things you can pick. */
    function dress(answer) {
      for (const li of answer.querySelectorAll(":scope > ul > li")) {
        if (li.firstElementChild && li.firstElementChild.classList.contains("fo-blk")) continue;
        const d = h("div", { class: "fo-blk", tabindex: "0" });
        d.append(...li.childNodes);
        li.append(d);
      }
      for (const p of answer.querySelectorAll(":scope > p")) { p.classList.add("fo-blk"); p.tabIndex = 0; }
      for (const pre of answer.querySelectorAll("pre")) { pre.tabIndex = 0; pre.setAttribute("role", "region"); pre.setAttribute("aria-label", "Code"); }
      answer.dataset.done = "";
    }

    function fillColophon(s) {
      const m = P.model(s.model);
      s.colo.textContent = !s.stopped ? `${m.label} \u00B7 ${P.cost(m.costUsd)} \u00B7 ${seconds(s.ms)}`
        : s.shown ? `${m.label} \u00B7 stopped at ${seconds(s.ms)}` : `${m.label} \u00B7 stopped`;
      s.copyBtn.disabled = !!s.stopped && !s.shown;
      for (const b of s.modelP.querySelectorAll("[data-model]")) b.hidden = b.dataset.model === s.model;
    }

    function setMode(s, mode, text) {
      const inside = s.after.contains(document.activeElement);
      s.after.dataset.mode = mode;
      if (mode === "report") s.ask.textContent = "What is wrong with this answer?";
      else if (mode === "model") s.ask.textContent = "Answer again with";
      else if (mode === "sent") s.ask.textContent = text;
      s.ask.setAttribute("aria-hidden", String(mode === "base"));
      const shown = mode === "sent" ? "base" : mode;
      for (const p of s.after.querySelectorAll(".fo-acts-p")) p.inert = p.dataset.p !== shown;
      if (inside) { const first = s.after.querySelector(`.fo-acts-p[data-p="${shown}"] button:not([disabled]):not([hidden])`); first && first.focus({ preventScroll: true }); }
    }
    /** The colophon line doubles as the status line: it says what just happened, then returns. */
    function notify(s, text, ms) {
      setMode(s, "sent", text);
      unlater(s.noteTimer);
      s.noteTimer = later(() => { if (s.after.dataset.mode === "sent") setMode(s, "base"); }, ms);
    }
    function sendReport(s, reason) {
      s.reportBtn.textContent = "Reported";
      s.reportBtn.disabled = true;
      const text = `Reported as ${reason.toLowerCase()}. Thank you.`;
      notify(s, text, 2600);
      say(text);
    }

    function renderNext(t) {
      const open = t.topic && !t.stream ? P.data.followUps.filter((f) => !t.sections.some((s) => same(s.q, f.q))) : [];
      const was = t.next.hidden, tipWas = t.tip.hidden;
      t.next.hidden = !open.length;
      t.tip.hidden = !!t.stream || !t.sections.some((s) => s.state === "done" && s.shown !== 0);
      if (tipWas && !t.tip.hidden && isLive(t)) fade(t.tip);
      t.next.replaceChildren(...(open.length ? [h("h2", { class: "fo-label" }, "Ask next"), ...open.map((f) => h("button", { type: "button", class: "fo-next-link",
        onclick: () => { pageComposer.set(f.q); if (finePointer.matches) pageComposer.ta.focus({ preventScroll: true }); } }, typo(f.q)))] : []));
      if (was && open.length && isLive(t)) fade(t.next);
    }

    /* ----- writing an answer ----- */

    /** Everything that sits below `el` on the page, nearest first. */
    function followers(el, stopAt) {
      const out = [];
      for (let n = el; n && n !== stopAt; n = n.parentElement) for (let s = n.nextElementSibling; s; s = s.nextElementSibling) out.push(s);
      return out;
    }
    /** What sits below a block that just grew by `d` slides to its new place instead of jumping there.
        The animations are additive, so a new line arriving mid-slide adds to it and never restarts it. */
    const SLIDE = { duration: 300, easing: MOVE, composite: "add" };
    const rise = (d) => [{ transform: `translateY(${-d}px)` }, { transform: "translateY(0)" }];
    function glide(els, d) {
      if (still() || Math.abs(d) < 0.5) return 0;
      const sr = scroller.getBoundingClientRect();
      let moved = 0;
      for (const f of els) {
        const r = f.getBoundingClientRect();
        if (!r.height || Math.min(r.top, r.top - d) > sr.bottom || Math.max(r.bottom, r.bottom - d) < sr.top || getComputedStyle(f).visibility === "hidden") continue;
        f.animate(rise(d), SLIDE);
        moved++;
      }
      return moved;
    }
    /** The block that grew shows its new lines at the rate the space for them opens: its clipped box rides with
        what follows it while its contents stay where they are. Same clock as `glide`, so the lower edge of the
        text and the top of what follows keep their distance and nothing is ever drawn over anything else. */
    function uncover(box, inner, d) {
      if (still() || d < 0.5) return;
      box.animate(rise(d), SLIDE);
      inner.animate(rise(-d), SLIDE);
      box.animate({ clipPath: ["inset(-8px -24px 0)", "inset(-8px -24px 0)"] }, { duration: 300 });
    }
    /** While `el` is being written, keep the page still: above the fold the scroll position absorbs the growth,
        in view the content below glides. Never scrolls to follow the text. */
    function watchGrowth(t, el, inner) {
      let last = el.getBoundingClientRect().height;
      const settle = (now) => {
        const d = now - last;
        last = now;
        if (dead || Math.abs(d) < 0.5 || !isLive(t) || !el.isConnected || performance.now() < quietUntil) return;
        const sr = scroller.getBoundingClientRect(), r = el.getBoundingClientRect();
        if (r.bottom - d <= sr.top) { scroller.scrollTop += d; return; }
        if (r.bottom - d > sr.bottom) return;
        if (glide(followers(el, t.body), d)) uncover(el, inner, d); // nothing below in view: the words only fade
      };
      const ro = new ResizeObserver((entries) => {
        const box = entries[entries.length - 1].borderBoxSize;
        settle(box && box[0] ? box[0].blockSize : el.getBoundingClientRect().height);
      });
      ro.observe(el);
      observers.add(ro);
      const stop = () => { ro.disconnect(); observers.delete(ro); };
      stop.flush = () => settle(el.getBoundingClientRect().height); // account for the last line before what follows appears
      return stop;
    }

    function startStream(t, s) {
      const words = s.answer.getElementsByClassName("w"), heads = s.answer.getElementsByTagName("h3"), pres = s.answer.getElementsByTagName("pre");
      let seen = 0, nHeads = 0, nPres = 0;
      setState(s, "waiting");
      s.answer.setAttribute("aria-busy", "true");
      const unwatch = watchGrowth(t, s.box, s.answer);
      t.stream = P.streamInto(s.answer, s.md, {
        model: s.model,
        onFirstWord: () => setState(s, "writing"),
        onWord: () => {
          const live = isLive(t);
          for (; nPres < pres.length; nPres++) if (live) fade(pres[nPres]);
          for (; seen < words.length; seen++) setWord(words[seen], live);
          if (heads.length !== nHeads) { nHeads = heads.length; refreshStops(t); }
        },
        onDone: ({ words: n, ms, stopped }) => {
          if (dead) return;
          unwatch.flush();
          later(unwatch, 120);
          t.stream = null;
          Object.assign(s, { shown: n, ms, stopped });
          s.answer.removeAttribute("aria-busy");
          dress(s.answer);
          fillColophon(s);
          setState(s, "done");
          renderNext(t);
          refreshStops(t);
          if (t === state.thread) syncBusy();
          updateEntry(t);
          say(stopped ? "Stopped" : "Answer finished");
        },
      });
      if (t === state.thread) syncBusy();
    }

    function addSection(t, q, modelId, { scroll = true } = {}) {
      const s = { q, md: P.answerFor(q, modelId).text, model: modelId, when: clock(), state: "waiting", ms: 0 };
      t.sections.push(s);
      const el = buildSection(t, s, t.sections.length - 1);
      t.body.insertBefore(el, t.next);
      startStream(t, s);
      renderNext(t);
      refreshStops(t);
      if (scroll && isLive(t)) {
        if (!still()) fade(el);
        aim = t.stops.findIndex((x) => x.ref === s.num);
        scrollToY(restY(t, s.num));
        syncRail();
      }
      updateEntry(t);
    }

    /** "Another model": the old answer leaves, the page settles on the headline, the new one is written. */
    function reanswer(t, s, modelId) {
      if (t.stream) return;
      const m = P.model(modelId);
      clearFocus();
      setMode(s, "base");
      Object.assign(s, { model: modelId, md: P.answerFor(s.q, modelId).text, when: clock(), stopped: false });
      s.byWait.textContent = `${m.name} is reading your question`;
      s.byMeta.textContent = `${m.name} \u00B7 ${s.when}`;
      setState(s, "waiting");
      let stopped = false;
      const begin = () => {
        const live = isLive(t), probe = s.after, y0 = live ? probe.getBoundingClientRect().top : 0;
        s.answer.replaceChildren();
        delete s.answer.dataset.done;
        delete s.answer.dataset.set;
        s.answer.classList.remove("fo-leaving");
        refreshStops(t);
        if (live) glide(followers(s.box, t.body), probe.getBoundingClientRect().top - y0);
        startStream(t, s);
        renderNext(t);
        if (stopped) t.stream.stop();
      };
      updateEntry(t);
      if (isLive(t) && !still() && s.answer.childElementCount) {
        s.answer.classList.add("fo-leaving");
        if (s.num.getBoundingClientRect().top < scroller.getBoundingClientRect().top + HEAD_TOP) scrollToY(restY(t, s.num));
        t.stream = { stop: () => { stopped = true; } };
        renderNext(t);
        syncBusy();
        later(begin, 300);
      } else begin();
    }

    /** The answer to a question about one paragraph: a footnote directly under it. */
    function addNote(t, s, blk, q) {
      const res = P.answerFor(q, s.model);
      const md = res.sample ? res.text.split("\n\n")[0] : res.text;
      const mark = MARKS[t.marks % MARKS.length].repeat(1 + Math.floor(t.marks / MARKS.length));
      t.marks++;
      (blk.foAsked || (blk.foAsked = new Set())).add(q.toLowerCase());
      const ref = h("sup", { class: "fo-mark fo-ref" }, mark);
      const body = h("div", { class: "fo-note-a", "aria-busy": "true" });
      const inner = h("div", { class: "fo-note-in" }, h("p", { class: "fo-note-q" }, h("span", { class: "fo-mark", "aria-hidden": "true" }, mark), h("i", null, typo(q))), body);
      const note = h("aside", { class: "fo-note", "aria-label": `Note ${mark}` }, inner);
      let after = blk;
      while (after.nextElementSibling && after.nextElementSibling.classList.contains("fo-note")) after = after.nextElementSibling;
      const live = isLive(t), probe = followers(after, t.body)[0];
      const y0 = live && probe ? probe.getBoundingClientRect().top : 0;
      blk.append(ref);
      after.after(note);
      if (live) {
        // The space opens and the note is uncovered at the same rate, so the two never overlap.
        const d = probe ? probe.getBoundingClientRect().top - y0 : note.offsetHeight + 10;
        if (glide(followers(note, t.body), d)) uncover(note, inner, d);
        fade(note);
        fade(ref);
      }
      const words = body.getElementsByClassName("w");
      let seen = 0;
      const unwatch = watchGrowth(t, note, inner);
      t.stream = P.streamInto(body, md, {
        model: s.model,
        onWord: () => { const on = isLive(t); for (; seen < words.length; seen++) setWord(words[seen], on); },
        onDone: ({ stopped }) => {
          if (dead) return;
          later(unwatch, 120);
          t.stream = null;
          body.removeAttribute("aria-busy");
          if (stopped) inner.append(h("p", { class: "fo-label fo-note-end" }, "Stopped"));
          for (const pre of body.querySelectorAll("pre")) pre.tabIndex = 0;
          if (t === state.thread) syncBusy();
          say(stopped ? "Stopped" : "Note finished");
        },
      });
      if (t === state.thread) syncBusy();
    }

    /* ----- sending ----- */

    function sendFromContents(q) {
      const t = thread({ id: `new-${++uid}`, group: "Today", when: clock(), title: P.title(q), topic: same(q, P.data.mainQuestion) }, []);
      threads.unshift(t);
      openThread(t);
      addSection(t, q, P.data.models[0].id, { scroll: false });
      pendingReset = true;
      later(() => { if (pendingReset && state.view === "page") refreshContents(); }, 420);
    }
    function sendFromPage(q) {
      const t = state.thread;
      if (!t || t.stream) return;
      const blk = state.asking ? state.focus : null;
      clearFocus();
      pageComposer.set("");
      if (blk && blk.isConnected) addNote(t, t.sections.find((s) => s.answer.contains(blk)), blk, q);
      else addSection(t, q, t.sections[t.sections.length - 1].model);
    }

    function syncBusy() {
      const t = state.thread, busy = !!(t && t.stream);
      pageComposer.busy(busy);
      unlater(hairTimer);
      if (busy) page.dataset.hair = "run";
      else if (page.dataset.hair === "run") { page.dataset.hair = "stop"; hairTimer = later(() => { delete page.dataset.hair; }, 320); }
    }

    /* ----- focus: one paragraph, the rest dimmed ----- */

    function setFocus(blk) {
      const t = state.thread;
      if (!t) return;
      if (state.focus === blk) return clearFocus();
      if (state.focus) state.focus.classList.remove("fo-on");
      state.focus = blk;
      blk.classList.add("fo-on");
      t.el.dataset.focus = "";
      setTray("acts");
      P.haptic(6);
      reveal(blk, 48);
    }
    function clearFocus() {
      const t = state.thread;
      if (state.focus) state.focus.classList.remove("fo-on");
      state.focus = null;
      if (t && t.el) delete t.el.dataset.focus;
      if (page.dataset.tray) setTray("");
    }
    function setTray(mode) {
      const inside = tray.contains(document.activeElement);
      state.asking = mode === "quote";
      if (mode) page.dataset.tray = mode; else delete page.dataset.tray;
      tray.inert = !mode;
      trayActs.inert = mode !== "acts";
      trayQuote.inert = mode !== "quote";
      pageComposer.hint(mode === "quote" ? "Ask about this passage" : "Ask a follow-up");
      if (inside && !mode && state.view === "page") pageComposer.ta.blur();
    }
    function startAsk() {
      const t = state.thread, blk = state.focus;
      if (!t || !blk) return;
      const words = textOf(blk).split(/\s+/);
      let lead = "", n = 0;
      while (n < words.length && (lead + words[n]).length <= 30) lead += (n ? " " : "") + words[n++];
      quoteMark.textContent = MARKS[t.marks % MARKS.length].repeat(1 + Math.floor(t.marks / MARKS.length));
      quoteText.textContent = `\u201C${(lead || words[0] || "").replace(/[.,;:]$/, "")}${n < words.length ? "\u2026" : ""}\u201D`;
      const text = blk.textContent.toLowerCase(), asked = blk.foAsked || new Set();
      const open = t.topic ? P.data.followUps.filter((f) => !asked.has(f.q.toLowerCase()) && !t.sections.some((s) => same(s.q, f.q))) : [];
      const pick = open.find((f) => text.includes(longestWord(f.q))) || open[0];
      hintBtn.hidden = !pick;
      if (pick) { hintText.textContent = typo(pick.q); hintBtn.dataset.q = pick.q; }
      setTray("quote");
      reveal(blk, tray.offsetHeight);
      if (finePointer.matches) pageComposer.ta.focus({ preventScroll: true });
    }
    /** If the tray would cover the chosen paragraph, the page moves just enough to clear it. */
    function reveal(blk, trayH) {
      const sr = scroller.getBoundingClientRect(), r = blk.getBoundingClientRect();
      const limit = sr.bottom - trayH - 16;
      if (r.bottom > limit) scrollToY(scroller.scrollTop + Math.min(r.bottom - limit, Math.max(0, r.top - sr.top - HEAD_TOP)));
      else if (r.top < sr.top + 4) scrollToY(scroller.scrollTop - (sr.top + HEAD_TOP - r.top));
    }

    on(scroller, "click", (e) => {
      if (swallowClick) { swallowClick = false; return; }
      const sel = getSelection();
      if (sel && !sel.isCollapsed && scroller.contains(sel.anchorNode)) return;
      if (e.target.closest("button")) return;
      const blk = e.target.closest(".fo-blk");
      if (blk) setFocus(blk); else clearFocus();
    });
    on(scroller, "keydown", (e) => {
      aim = null;
      if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("fo-blk")) { e.preventDefault(); setFocus(e.target); }
    });

    /* ----- scrolling ----- */

    function stopScroll() { if (scrollAnim) { unframe(scrollAnim); scrollAnim = 0; } }
    function scrollToY(y, instant) {
      stopScroll();
      y = clamp(y, 0, scroller.scrollHeight - scroller.clientHeight);
      const from = scroller.scrollTop;
      if (instant || still() || Math.abs(y - from) < 2) { scroller.scrollTop = y; return; }
      const t0 = performance.now();
      const step = () => {
        const p = clamp((performance.now() - t0) / 300, 0, 1);
        scroller.scrollTop = from + (y - from) * easeMove(p);
        scrollAnim = p < 1 ? frame(step) : 0;
      };
      scrollAnim = frame(step);
    }
    // The reader's own scroll always wins over ours.
    for (const type of ["wheel", "touchstart"]) on(scroller, type, () => { stopScroll(); aim = null; }, { passive: true });
    on(scroller, "scroll", () => { if (!scrollTick) scrollTick = frame(() => { scrollTick = 0; syncRail(); }); }, { passive: true });

    /* ----- the outline rail ----- */

    function refreshStops(t) {
      t.stops = [];
      t.sections.forEach((s, i) => {
        t.stops.push({ ref: s.num, kind: "sec", n: i + 1, text: () => typo(s.q) });
        for (const hd of s.answer.querySelectorAll(":scope > h3")) t.stops.push({ ref: hd, kind: "h", n: i + 1, text: () => hd.textContent });
      });
      if (t !== state.thread) return;
      const n = t.stops.length, shown = n >= 2;
      page.toggleAttribute("data-rail", shown);
      rail.inert = !shown;
      if (shown) {
        while (ticksEl.children.length > n) ticksEl.lastChild.remove();
        while (ticksEl.children.length < n) { const tick = ticksEl.appendChild(h("i", { class: "fo-tick" })); if (t.stream && isLive(t)) fade(tick); }
        t.stops.forEach((s, i) => { ticksEl.children[i].dataset.kind = s.kind; });
        pitch = clamp(Math.floor((bodyEl.clientHeight * 0.6) / n), 8, 16);
        ticksEl.style.setProperty("--fo-pitch", `${pitch}px`);
        rail.setAttribute("aria-valuemin", "1");
        rail.setAttribute("aria-valuemax", String(n));
      }
      updateSpacer(t);
      railCur = -1;
      syncRail();
    }
    /** Enough room after the last heading for it to reach the top, so every tick is a place the page can go. */
    function updateSpacer(t) {
      if (!t.el || !t.el.isConnected || !t.stops.length) return;
      const last = t.stops[t.stops.length - 1].ref;
      const lastTop = last.getBoundingClientRect().top - t.el.getBoundingClientRect().top;
      const need = Math.max(0, Math.ceil(lastTop - HEAD_TOP + scroller.clientHeight - t.spacer.offsetTop));
      if (Math.abs(need - (t.foSpace || 0)) >= 1) { t.foSpace = need; t.spacer.style.height = `${need}px`; }
    }
    function syncRail() {
      const t = state.thread;
      if (!t || t.stops.length < 2) return;
      let cur = 0;
      if (scrub) cur = scrub.idx;
      else if (aim != null && t.stops[aim]) cur = aim;
      else { const line = scroller.getBoundingClientRect().top + Math.min(220, scroller.clientHeight * 0.4); t.stops.forEach((s, i) => { if (s.ref.getBoundingClientRect().top <= line) cur = i; }); }
      if (cur === railCur) return;
      if (ticksEl.children[railCur]) delete ticksEl.children[railCur].dataset.on;
      if (ticksEl.children[cur]) ticksEl.children[cur].dataset.on = "";
      railCur = cur;
      rail.setAttribute("aria-valuenow", String(cur + 1));
      rail.setAttribute("aria-valuetext", t.stops[cur].text());
    }
    function jumpTo(i, instant) {
      const t = state.thread;
      if (!t || !t.stops[i]) return;
      aim = i;
      scrollToY(restY(t, t.stops[i].ref), instant);
      syncRail();
    }
    const tickAt = (y) => clamp(Math.floor((y - ticksEl.getBoundingClientRect().top) / pitch), 0, ticksEl.children.length - 1);
    function labelAt(e, i) {
      const t = state.thread, s = t && t.stops[i];
      if (!s) return;
      const rr = rail.getBoundingClientRect(), tr = ticksEl.getBoundingClientRect();
      railAt.style.transform = `translateY(${clamp(e.clientY, tr.top + 2, tr.bottom - 2) - rr.top}px)`;
      if (rail.dataset.label !== String(i)) {
        railN.textContent = String(s.n);
        railT.textContent = s.text();
        railT.dataset.kind = s.kind;
        rail.dataset.label = String(i);
      }
    }
    const endScrub = (e) => {
      if (!scrub || e.pointerId !== scrub.id) return;
      const touch = scrub.touch;
      scrub = null;
      delete rail.dataset.scrub;
      if (touch || e.type === "pointercancel") delete rail.dataset.label;
      syncRail();
    };
    on(rail, "pointerdown", (e) => {
      if (scrub || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      scrub = { id: e.pointerId, idx: tickAt(e.clientY), touch: e.pointerType !== "mouse" };
      try { rail.setPointerCapture(e.pointerId); } catch {}
      rail.dataset.scrub = "";
      labelAt(e, scrub.idx);
      jumpTo(scrub.idx, scrub.touch);
      P.haptic(5);
    });
    on(rail, "pointermove", (e) => {
      if (scrub && e.pointerId === scrub.id) {
        const i = tickAt(e.clientY);
        labelAt(e, i);
        if (i !== scrub.idx) { scrub.idx = i; jumpTo(i, scrub.touch); P.haptic(5); }
      } else if (!scrub && e.pointerType === "mouse") labelAt(e, tickAt(e.clientY));
    });
    on(rail, "pointerup", endScrub);
    on(rail, "pointercancel", endScrub);
    on(rail, "pointerleave", () => { if (!scrub) delete rail.dataset.label; });
    on(rail, "keydown", (e) => {
      const t = state.thread, n = t ? t.stops.length : 0;
      const to = { ArrowDown: railCur + 1, ArrowRight: railCur + 1, ArrowUp: railCur - 1, ArrowLeft: railCur - 1, Home: 0, End: n - 1 }[e.key];
      if (to == null || !n) return;
      e.preventDefault();
      jumpTo(clamp(to, 0, n - 1), true);
    });

    /* ----- text size ----- */

    function openPop() { state.pop = true; pop.dataset.open = ""; pop.inert = false; aaBtn.setAttribute("aria-expanded", "true"); }
    function closePop() { if (!state.pop) return; state.pop = false; delete pop.dataset.open; pop.inert = true; aaBtn.setAttribute("aria-expanded", "false"); }
    /** Instant, and the line you were reading stays where it was. */
    function setSize(id) {
      if (id === state.size) return;
      const t = state.thread, top = scroller.getBoundingClientRect().top + 8;
      let anchor = null, pos = 0;
      if (t && t.el) {
        for (const b of t.el.querySelectorAll(".fo-head > *, .fo-answer > :not(ul), .fo-answer > ul > li > *, .fo-after, .fo-next")) {
          const r = b.getBoundingClientRect();
          if (r.bottom > top && r.height) { anchor = b; pos = top - r.top; if (pos > 0) pos /= r.height; break; }
        }
      }
      stopScroll();
      quiet(250);
      state.size = id;
      wrap.dataset.size = id;
      for (const b of pop.querySelectorAll(".fo-size")) b.setAttribute("aria-pressed", String(b.dataset.size === id));
      if (t) updateSpacer(t);
      if (anchor) { const r = anchor.getBoundingClientRect(); scroller.scrollTop += (pos > 0 ? pos * r.height : pos) - (top - r.top); }
      syncRail();
    }

    /* ----- moving between Contents and a page ----- */

    function show(view, ms) {
      const from = state.view, active = document.activeElement;
      const held = from !== view && active && active !== document.body && wrap.contains(active);
      state.view = view;
      wrap.style.setProperty("--fo-nav", `${ms == null ? (view === "page" ? 360 : 320) : ms}ms`);
      wrap.dataset.view = view;
      contents.inert = view !== "contents";
      page.inert = view !== "page";
      if (held) { const to = view === "page" ? backBtn : rowOf(state.thread); to && to.focus({ preventScroll: true }); }
    }
    function openThread(t) {
      if (state.thread !== t) {
        const old = state.thread;
        if (old) { clearFocus(); old.scrollTop = scroller.scrollTop; if (old.body) bodyRO.unobserve(old.body); }
        stopScroll();
        state.thread = t;
        if (!t.el) buildArticle(t);
        quiet(200);
        scroller.replaceChildren(t.el);
        bodyRO.observe(t.body);
        aim = null;
        ticksEl.replaceChildren();
        refreshStops(t);
        scroller.scrollTop = t.scrollTop;
        pageComposer.set("");
        syncBusy();
        syncRail();
      }
      show("page");
    }
    function goBack(ms) {
      closePop();
      clearFocus();
      stopScroll();
      if (pendingReset) refreshContents(); else renderList();
      show("contents", ms);
    }

    // Swipe right to go back: the page tracks the finger, and the release carries its speed into the curve.
    undo.push(P.drag(page, {
      axis: "x", threshold: 10,
      canStart: (e) => e.pointerType !== "mouse" && state.view === "page" && !scrub && !e.target.closest("pre, textarea, .fo-rail, .fo-pop"),
      onStart: () => {
        swipe = { w: page.offsetWidth || 1, x0: new DOMMatrixReadOnly(getComputedStyle(page).transform).m41, x: 0, d0: null, dim: parseFloat(getComputedStyle(root).getPropertyValue("--fo-scrim")) || 0.1 };
        closePop();
        wrap.dataset.drag = "";
      },
      onMove: ({ dx }) => {
        if (!swipe) return;
        if (swipe.d0 == null) swipe.d0 = dx;
        swipe.x = clamp(swipe.x0 + dx - swipe.d0, 0, swipe.w);
        const p = swipe.x / swipe.w;
        page.style.transform = `translateX(${swipe.x}px)`;
        contents.style.transform = `translateX(${-25 * (1 - p)}%)`;
        scrim.style.opacity = String(swipe.dim * (1 - p));
      },
      onEnd: ({ vx, cancelled }) => {
        if (!swipe) return;
        const { x, w } = swipe;
        swipe = null;
        const back = !cancelled && x > 6 && (x + vx * 200 > w / 2 || vx > 0.4);
        const rest = back ? w - x : x, v = Math.abs(vx);
        // The push curve leaves at 2.25x its average speed, so this duration matches the finger's speed at release.
        const ms = still() ? 0 : Math.round(clamp(v > 0.05 ? (2.25 * rest) / v : 320, 140, 360));
        delete wrap.dataset.drag;
        page.style.transform = contents.style.transform = scrim.style.opacity = "";
        swallowClick = true;
        later(() => { swallowClick = false; }, 60);
        if (back) goBack(ms); else show("page", ms);
      },
    }));

    /* ----- wiring ----- */

    on(root, "pointerdown", (e) => {
      if (!state.pop || pop.contains(e.target) || aaBtn.contains(e.target)) return;
      closePop();
      if (scroller.contains(e.target)) { swallowClick = true; later(() => { swallowClick = false; }, 500); }
    }, { capture: true });
    // Escape closes the popover, then the focus. Listened for on the document (Safari does not focus a tapped
    // button, so the key may arrive with nothing focused); removed with everything else on destroy.
    on(document, "keydown", (e) => {
      if (e.key !== "Escape" || state.view !== "page" || !(e.target === document.body || root.contains(e.target))) return;
      if (state.pop) { closePop(); aaBtn.focus({ preventScroll: true }); } else if (state.focus) clearFocus();
    });

    const bodyRO = new ResizeObserver(() => { const t = state.thread; if (t && !dead) { updateSpacer(t); syncRail(); } });
    const frameRO = new ResizeObserver(() => {
      if (dead) return;
      quiet(200);
      homeComposer.sync();
      pageComposer.sync();
      if (state.thread) refreshStops(state.thread);
      if (state.focus && state.view === "page") reveal(state.focus, state.asking ? tray.offsetHeight : 48);
    });
    observers.add(bodyRO).add(frameRO);

    renderList();
    root.replaceChildren(wrap);
    frameRO.observe(bodyEl);
    homeComposer.sync();
    pageComposer.sync();

    return {
      setTheme() {},
      destroy() {
        dead = true;
        ac.abort();
        for (const t of threads) if (t.stream) t.stream.stop();
        for (const id of timers) clearTimeout(id);
        for (const id of rafs) cancelAnimationFrame(id);
        for (const ro of observers) ro.disconnect();
        for (const fn of undo) fn();
        timers.clear(); rafs.clear(); observers.clear();
        for (const a of wrap.getAnimations({ subtree: true })) a.cancel();
        wrap.remove();
      },
    };
  }

  P.register({
    id: "folio",
    name: "Folio",
    tagline: "Every answer is set as a page: move through it by its headings and ask about one paragraph in place.",
    signature: "light",
    mount,
  });
})();
