/* Tray: one hand, one surface.
   The page above is only for reading. One tray at the thumb does everything else, and it changes shape
   instead of sending you to another screen: composer, thinking pill, answer actions, models, threads.

   How the shape works. The tray is one full-size element; what you see of it is a clip-path inset.
   Five numbers describe the island (top, side, bottom, top radius, bottom radius) and one number says how
   far it has opened into the threads sheet. Each is a spring stepped per frame: the same spring
   Prism.spring() describes (duration + bounce), integrated here so a retarget keeps its velocity and a drag
   hands over to it without a seam. Everything linked to the sheet (page scale, corner rounding, dimming,
   content fades) is derived from that one number, so it can never drift out of step with the finger.

   Send, as one gesture. Nothing waits for anything else:
   | Element                     | Role       | Starts     | Duration              | Motion                                        |
   | Typed text -> your bubble   | Lead       | 0          | spring 0.38 / 0.15    | travels from the tray to its place; ink flips |
   | Tray                        | Support    | 0          | spring 0.5 / 0.18     | clip-path: composer -> thinking pill          |
   | Composer controls           | Support    | 0          | 120ms                 | fade out, out of flow                         |
   | Pill: dot, label, Stop      | Support    | 90ms       | 200ms                 | fade + 6px rise + 4px blur                    |
   | Greeting and suggestions    | Decoration | 0          | 160ms                 | fade only                                     |
   | Earlier turns (2nd ask)     | Support    | 0          | same spring as lead   | slide up so the new message sits at the top   |
   | Pill label                  | Support    | first word | 120ms out / 200ms in  | "Opus is thinking" -> "Writing · N words"     |
   | Receipt, tray -> composer   | Support    | last word  | 240ms / spring        | fade; clip-path back to the composer          |
   Still on purpose: the send button (leaves with its panel), the word count (ticks, never animates),
   the page background, and the answer itself (words fade in, opacity only, and the page never chases them). */
(() => {
  "use strict";
  const P = window.Prism;
  if (!P) return;

  const FINE = "AI answers can be wrong. Check what matters.";
  const EDGE = 10;       // the island's gap from the sides and the bottom
  const PEEK = 56;       // page left showing above the threads sheet
  const ROW = 56;        // resting composer height
  const LINE = 24, LINES = 5;
  const TOP_GAP = 12;    // where a new message lands under the top bar
  const REASONS = ["Wrong", "Harmful", "Something else"];
  const OPENS = { "compose>models": 1, "compose>actions": 1, "actions>models": 1, "actions>report": 1 };
  const ARROW_IN = "M17 7 7 17M7 9v8h8";
  const KEYS = ["T", "S", "B", "RT", "RB"];
  const OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
  const GROW = "cubic-bezier(0.2, 0.8, 0.2, 1)";

  const clamp01 = (n) => Math.min(1, Math.max(0, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const r1 = (n) => Math.round(n * 10) / 10;
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const px = (n) => `${n}px`;

  function glyph(d, size) {
    const NS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(NS, "svg");
    const attrs = { viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.75, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
    for (const k in attrs) s.setAttribute(k, attrs[k]);
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    s.append(p);
    return s;
  }

  /* A spring: x chases `to`. k and c come from "how long it feels" and "how much it bounces". */
  const spring = (x, eps) => ({ x, v: 0, to: x, k: 158, c: 25, eps, rest: true });
  const tune = (s, duration, bounce) => { const w = (2 * Math.PI) / duration; s.k = w * w; s.c = 2 * (1 - bounce) * w; };
  function advance(s, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.004)), step = dt / n;
    for (let i = 0; i < n; i++) { s.v += (-s.k * (s.x - s.to) - s.c * s.v) * step; s.x += s.v * step; }
    if (Math.abs(s.x - s.to) < s.eps && Math.abs(s.v) < s.eps * 20) { s.x = s.to; s.v = 0; s.rest = true; }
  }

  function mount(root, P) {
    const { h, icon } = P, D = P.data;
    let dead = false;

    /* ---------- housekeeping: everything started here is stopped in destroy() ---------- */
    const timers = new Set(), cleanups = [], flights = new Set();
    const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms); timers.add(id); return id; };
    const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); cleanups.push(() => el.removeEventListener(type, fn, opts)); };
    const coarse = matchMedia("(pointer: coarse)");
    const SEND = P.spring({ duration: 0.38, bounce: 0.15 });
    /** A WAAPI animation that always cleans up, whether it finishes or is cut short. */
    function flight(el, frames, timing, cleanup) {
      const a = el.animate(frames, timing);
      const rec = { a, cut: () => a.cancel() };
      let over = false;
      const end = () => { if (over) return; over = true; flights.delete(rec); if (!dead && cleanup) cleanup(); };
      a.onfinish = end; a.oncancel = end;
      flights.add(rec);
      return rec;
    }

    /* ---------- state ---------- */
    let seq = 0;
    const threads = D.threads.map((t) => ({ id: t.id, group: t.group, when: t.when, title: t.title, model: t.model, turns: [{ q: t.question, md: t.answer, model: t.model, done: true }], view: null, row: null }));
    const st = { tray: "compose", thread: null, model: D.models[0].id, mode: "pick", sel: null, stream: null, sheet: false, dragging: false, kbd: false, arm: null, noClickUntil: 0, focused: false, refocus: false };
    const turnOf = new WeakMap();
    let lastDown = null;   // where the last press landed

    /* ---------- the page ---------- */
    const suggestion = (q, cls, size) => h("button", { type: "button", class: cls, onclick: (e) => useSuggestion(q, e.currentTarget) }, h("span", { class: "t-sug-text" }, q), glyph(ARROW_IN, size));
    const brand = h("div", { class: "t-brand", "data-on": true }, icon("prism", { size: 18, stroke: 2 }), "Prism");
    const title = h("h2", { class: "t-title" });
    const bar = h("header", { class: "t-bar" }, brand, title);
    const homeIn = h("div", { class: "t-home-in" },
      h("h2", { class: "t-greet" }, "What do you want to figure out?"),
      h("div", { class: "t-sugs" }, D.suggestions.map((q) => suggestion(q, "t-sug", 18))),
      h("p", { class: "t-fine" }, FINE));
    const home = h("section", { class: "t-home", "data-on": true, "data-first": true }, homeIn);
    const scroll = h("div", { class: "t-scroll" });
    const page = h("div", { class: "t-page" }, bar, home, scroll);
    const followBox = h("div", { class: "t-follow" });
    const nextBox = h("div", { class: "t-next" }, followBox, h("p", { class: "t-fine" }, FINE));

    /* ---------- the tray ---------- */
    const ta = h("textarea", { class: "t-input", rows: "1", placeholder: "Ask anything", "aria-label": "Ask anything", enterkeyhint: "enter", autocomplete: "off" });
    const btnThreads = h("button", { type: "button", class: "t-ic t-threads-btn", "aria-label": "Threads", onclick: () => moveSheet(true, { instant: st.kbd }) }, icon("threads", { size: 22 }));
    const chipLabel = h("span", { class: "t-swap" }, h("span", null, P.model(st.model).name));
    const chip = h("button", { type: "button", class: "t-chip", "aria-label": `Model: ${P.model(st.model).name}. Change model`, onclick: () => openModels("pick") }, chipLabel, icon("down", { size: 16, stroke: 2 }));
    const btnSend = h("button", { type: "button", class: "t-send", "aria-label": "Send", disabled: true, onclick: () => submit() }, icon("send", { size: 20, stroke: 2.25 }));

    const countEl = h("span", { class: "t-count" }, "0"), wordsEl = h("span", null, " words");
    const statusBox = h("span", { class: "t-swap t-status-label", "aria-hidden": "true" }, h("span", null, ""));
    const btnStop = h("button", { type: "button", class: "t-stop", "aria-label": "Stop", onclick: () => st.stream && st.stream.handle.stop() }, icon("stop", { size: 18 }));

    const copyLabel = h("span", { class: "t-act-label" }, "Copy");
    const btnCopy = h("button", { type: "button", class: "t-act", onclick: () => doCopy() }, h("span", { class: "t-act-ic t-two" }, icon("copy", { size: 22 }), icon("check", { size: 22, stroke: 2.25 })), copyLabel);
    const act = (name, label, fn) => h("button", { type: "button", class: "t-act", onclick: fn }, h("span", { class: "t-act-ic" }, icon(name, { size: 22 })), h("span", { class: "t-act-label" }, label));

    const reasonBtns = REASONS.map((r) => h("button", { type: "button", class: "t-reason", "aria-pressed": "false", onclick: (e) => pickReason(e.currentTarget) }, r));
    const btnReport = h("button", { type: "button", class: "t-primary", disabled: true, onclick: () => sendReport() }, "Send report");

    const modelsTitle = h("span", { class: "t-models-title" }, "Answer with");
    const modelRows = new Map(D.models.map((m) => [m.id, h("button", { type: "button", class: "t-model", onclick: () => pickModel(m.id) },
      h("span", { class: "t-model-name" }, m.name), h("span", { class: "t-model-for" }, m.bestFor), h("span", { class: "t-tick" }, icon("check", { size: 22, stroke: 2.25 })))]));

    const panels = {
      compose: h("div", { class: "t-panel t-compose", "data-on": true }, ta, btnThreads, chip, btnSend),
      status: h("div", { class: "t-panel t-pill t-status" }, h("span", { class: "t-dot", "aria-hidden": "true" }), statusBox, btnStop),
      actions: h("div", { class: "t-panel t-actions", role: "group", "aria-label": "Answer actions" },
        btnCopy, act("retry", "Try another model", () => openModels("retry")), act("flag", "Report", () => openReport()), act("close", "Close", () => closePanel())),
      report: h("div", { class: "t-panel t-report", role: "group", "aria-label": "Report this answer" },
        h("p", { class: "t-report-q" }, "What is wrong with this answer?"),
        h("div", { class: "t-reasons" }, reasonBtns),
        h("div", { class: "t-report-row" }, h("button", { type: "button", class: "t-quiet", onclick: () => setTray("actions", { instant: st.kbd }) }, "Back"), btnReport)),
      sent: h("div", { class: "t-panel t-pill t-sent" }, icon("check", { size: 20, stroke: 2.25 }), h("span", null, "Report sent. Thank you.")),
      models: h("div", { class: "t-panel t-models", role: "group", "aria-label": "Model" },
        h("div", { class: "t-models-head" }, modelsTitle, h("button", { type: "button", class: "t-ic", "aria-label": "Close", onclick: () => closePanel() }, icon("close", { size: 20 }))),
        [...modelRows.values()]),
    };
    const base = h("div", { class: "t-base" }, Object.values(panels));

    const list = h("div", { class: "t-list" });
    const btnNew = h("button", { type: "button", class: "t-new", onclick: () => { if (!st.sheet) return; show(null); moveSheet(false, { instant: st.kbd }); } }, icon("plus", { size: 18, stroke: 2.25 }), "New thread");
    const sheetHead = h("div", { class: "t-sheet-head" }, h("span", { class: "t-grab", "aria-hidden": "true" }), h("h2", { class: "t-sheet-title" }, "Threads"), btnNew);
    const sheet = h("div", { class: "t-sheet", role: "dialog", "aria-label": "Threads" }, sheetHead, list);
    const tray = h("div", { class: "t-tray", tabindex: "-1" }, base, sheet);   // focusable so Escape still reaches us after a tap

    const scrim = h("button", { type: "button", class: "t-scrim", "aria-label": "Close threads", onclick: () => moveSheet(false, { instant: st.kbd }) });
    const fly = h("div", { class: "t-fly", "aria-hidden": "true" });
    const live = h("div", { class: "t-sr", role: "status" });
    const probe = h("div", { class: "t-probe", "aria-hidden": "true" });
    root.append(page, scrim, tray, fly, live, probe);
    const say = (text) => { live.textContent = text; };

    /* ---------- shape: springs, and one function that paints them ---------- */
    let W = 0, H = 0, safe = 0, padBottom = 120;
    const shape = { T: spring(0, 0.05), S: spring(EDGE, 0.05), B: spring(EDGE, 0.05), RT: spring(28, 0.05), RB: spring(28, 0.05) };
    const sheetP = spring(0, 0.0004);   // 0 = island, 1 = threads sheet
    let raf = 0, last = 0, flat = false, held = false;

    function shapeFor(name) {
      const el = panels[name], b = EDGE + safe;
      if (el.classList.contains("t-pill")) {
        const w = Math.min(W - 2 * EDGE, el.offsetWidth);
        return { T: H - b - 4 - 48, S: (W - w) / 2, B: b + 4, RT: 24, RB: 24 };
      }
      const ph = Math.min(H - PEEK - b, Math.max(ROW, el.offsetHeight));
      const r = name === "models" ? 30 : 28;
      return { T: H - b - ph, S: EDGE, B: b, RT: r, RB: r };
    }

    function paint() {
      if (!W) return;
      const p = sheetP.x;
      const g = st.dragging || !flat ? p : sheetP.to;   // reduced motion: the shape snaps, the fades still run
      const e = clamp01(g);
      const travel = Math.max(1, shape.T.to - PEEK);
      let T = lerp(shape.T.x, PEEK, e), dy = 0;
      const S = lerp(shape.S.x, 0, e), B = lerp(shape.B.x, 0, e), RT = lerp(shape.RT.x, 30, e), RB = lerp(shape.RB.x, 0, e);
      if (g > 1) T -= P.rubber((g - 1) * travel, 44);           // pulled past open: it stretches, then resists
      else if (g < 0) dy = P.rubber(-g * travel, 16);           // pushed down at rest: it gives a little
      tray.style.clipPath = `inset(${r1(T)}px ${r1(S)}px ${r1(B)}px ${r1(S)}px round ${r1(RT)}px ${r1(RT)}px ${r1(RB)}px ${r1(RB)}px)`;
      tray.style.transform = dy ? `translateY(${r1(dy)}px)` : "";
      const o = clamp01(p);
      // The island's controls are gone before the sheet's content arrives: one after the other, never both.
      if (flat && !st.dragging) {
        // The shape is already where it is going: what belonged to the old shape goes at once, the rest fades in.
        base.style.opacity = st.sheet ? "0" : o > 0 ? String(r3(1 - o)) : "";
        base.style.visibility = st.sheet ? "hidden" : "";
        sheet.style.opacity = st.sheet ? String(r3(o)) : "0";
        sheet.style.visibility = st.sheet ? "visible" : "hidden";
      } else {
        base.style.opacity = o > 0 ? String(r3(clamp01(1 - o / 0.12))) : "";
        base.style.visibility = o >= 0.12 ? "hidden" : "";
        sheet.style.opacity = String(r3(clamp01((o - 0.12) / 0.3)));
        sheet.style.visibility = st.sheet || o > 0.12 ? "visible" : "hidden";
      }
      sheet.style.transform = `translateY(${r1(T - PEEK)}px)`;
      scrim.style.opacity = String(r3(o));
      scrim.style.visibility = o > 0 ? "visible" : "hidden";
      if (e > 0) {
        page.style.transform = `translateY(${r1(12 * e)}px) scale(${(1 - 0.05 * e).toFixed(4)})`;
        page.style.clipPath = `inset(0 round ${r1(24 * e)}px)`;
      } else { page.style.transform = ""; page.style.clipPath = ""; }
    }

    function frame(t) {
      raf = 0;
      if (dead) return;
      const dt = last ? Math.min(0.034, Math.max(0, (t - last) / 1000)) : 1 / 60;
      last = t;
      let moving = false;
      for (const k of KEYS) if (!shape[k].rest) { advance(shape[k], dt); moving = moving || !shape[k].rest; }
      if (!sheetP.rest && !held && !st.dragging) { advance(sheetP, dt); moving = moving || !sheetP.rest; }
      paint();
      if (moving) raf = requestAnimationFrame(frame); else last = 0;
    }
    const kick = () => { if (!raf && !dead) { last = 0; raf = requestAnimationFrame(frame); } };

    function retarget({ instant = false, duration = 0.5, bounce = 0.18 } = {}) {
      if (!W) return;
      const t = shapeFor(st.tray), snap = instant || P.reduced();
      for (const k of KEYS) {
        const s = shape[k];
        s.to = t[k];
        if (snap) { s.x = t[k]; s.v = 0; s.rest = true; }
        else if (s.x !== s.to || s.v) { tune(s, duration, bounce); s.rest = false; }
      }
      if (snap) paint(); else kick();
    }

    /**
     * `arm` says who caused the change. What appears under a finger was not aimed at, so for a moment afterwards:
     *   "user"   a second tap in the same place undoes an opening (a double tap toggles) and otherwise does
     *            nothing; taps anywhere else behave normally, so nothing ever waits for the animation.
     *   "system" (the answer finished, a timer ran) the control someone was reaching for has gone: do nothing.
     *   false    no guard.
     */
    function setTray(next, { instant = false, arm = "user", duration, bounce } = {}) {
      if (dead) return;
      const prev = st.tray;
      if (prev !== next) {
        st.arm = !arm || st.kbd ? null
          : { until: performance.now() + 300, pt: arm === "system" ? null : lastDown, back: arm === "user" && OPENS[`${prev}>${next}`] ? prev : null };
      }
      st.tray = next;
      for (const name in panels) panels[name].toggleAttribute("data-on", name === next);
      const active = document.activeElement;
      if (active && base.contains(active) && !panels[next].contains(active)) park();
      retarget({ instant, duration, bounce });
      shiftHome();
    }

    function measure() {
      if (dead) return;
      const w = root.clientWidth, hh = root.clientHeight;
      if (!w || !hh) return;
      const s = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
      const resized = w !== W || hh !== H || s !== safe;
      W = w; H = hh; safe = s;
      if (resized) {
        padBottom = parseFloat(getComputedStyle(scroll).paddingBottom) || 120;
        retarget({ instant: true });
        if (st.thread) sizeLast(st.thread);
        shiftHome();
      } else {
        const t = shapeFor(st.tray);
        if (KEYS.some((k) => Math.abs(t[k] - shape[k].to) > 0.5)) retarget({ duration: 0.24, bounce: 0 });
      }
    }
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    for (const name in panels) ro.observe(panels[name]);

    /* ---------- the threads sheet: one number, driven by a finger or a spring ---------- */
    function moveSheet(open, { v = 0, bounce = 0, instant = false } = {}) {
      if (dead) return;
      const was = st.sheet;
      st.sheet = open;
      flat = instant || P.reduced();
      held = false;
      sheetP.to = open ? 1 : 0;
      tune(sheetP, flat ? 0.3 : 0.5, flat ? 0 : bounce);
      sheetP.v = Math.max(-14, Math.min(14, v));
      sheetP.rest = false;
      scrim.style.pointerEvents = open ? "auto" : "";
      if (!open && was && !st.kbd && !v) st.arm = { until: performance.now() + 300, pt: lastDown, back: null };   // closed by a tap
      if (open && !was) {
        if (sheetP.x <= 0.01) list.scrollTop = 0;
        sheet.style.visibility = "visible";
        syncList();
        if (st.kbd) btnNew.focus({ preventScroll: true }); else park();
      }
      if (!open && sheet.contains(document.activeElement)) {
        if (st.kbd && st.tray === "compose") btnThreads.focus({ preventScroll: true }); else park();
      }
      if (open !== was) {
        P.haptic();
        // Reduced motion: the shape cannot travel, so the tray dissolves into its new shape instead of cutting.
        if (P.reduced() && tray.animate) {
          for (const a of tray.getAnimations()) if (a.id === "t-dissolve") a.cancel();
          tray.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 240, easing: OUT }).id = "t-dissolve";
        }
      }
      kick();
    }

    let grab = null;
    cleanups.push(P.drag(tray, {
      axis: "y", threshold: 8,
      canStart(e) {
        if (e.pointerType === "mouse" && e.target.closest("textarea")) return false;
        let ok;
        if (st.sheet || sheetP.x > 0.02) ok = e.target.closest(".t-list") ? list.scrollTop <= 0 : !!e.target.closest(".t-sheet");
        else ok = (st.tray === "compose" || st.tray === "status") && !e.target.closest(".t-scrolls");
        if (ok && !sheetP.rest && Math.abs(sheetP.x - sheetP.to) > 0.03) held = true;   // caught mid-flight: it waits under the finger
        return ok;
      },
      onStart() {
        held = false;
        st.dragging = true;
        grab = { p0: sheetP.x, dy0: null, travel: Math.max(1, shapeFor(st.tray).T - PEEK) };
        sheetP.v = 0; sheetP.rest = true;
        if (document.activeElement === ta) park();
      },
      onMove({ dy }) {
        if (!grab) return;
        if (grab.dy0 === null) grab.dy0 = dy;
        sheetP.x = grab.p0 - (dy - grab.dy0) / grab.travel;   // 1:1 with the finger
        paint();
      },
      onEnd({ vy, cancelled }) {
        if (!grab) return;
        const { p0, travel } = grab, p = sheetP.x, wasOpen = p0 > 0.5;
        grab = null;
        st.dragging = false;
        st.noClickUntil = performance.now() + 120;
        // Vaul's rule both ways: a flick over 0.4 px/ms decides, otherwise a quarter of the way does.
        let open = wasOpen;
        if (!cancelled) {
          if (vy > 0.4) open = false;
          else if (vy < -0.4) open = true;
          else open = wasOpen ? 1 - p < 0.25 : p > 0.25;
        }
        moveSheet(open, { v: cancelled ? 0 : (-vy * 1000) / travel, bounce: open ? 0.18 : 0.1 });
      },
    }));
    const letGo = () => { if (held && !st.dragging) { held = false; kick(); } };
    on(root, "pointerup", letGo);
    on(root, "pointercancel", letGo);
    on(root, "pointerleave", letGo);
    /** A second tap on the spot that just changed what is under it: not aimed at what it would hit. */
    const stray = (e) => {
      const a = st.arm;
      return !!a && performance.now() < a.until && (!a.pt || Math.hypot(e.clientX - a.pt.x, e.clientY - a.pt.y) < 32);
    };
    on(tray, "click", (e) => {
      const a = st.arm;
      let eat = performance.now() < st.noClickUntil;   // the click a mouse makes when it lets go of a drag
      if (!eat && base.contains(e.target) && stray(e)) {
        eat = true;
        st.arm = null;
        if (a.back === "actions" && st.sel) setTray("actions", { arm: false });
        else if (a.back) closePanel(false);
      }
      if (eat) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    // Pulling down on the list when it is already at the top moves the sheet, not the list.
    let touchY = 0, touchTop = false, touchMode = "";
    on(list, "touchstart", (e) => { touchY = e.touches[0].clientY; touchTop = list.scrollTop <= 0; touchMode = ""; }, { passive: true });
    on(list, "touchmove", (e) => {
      if (!touchMode) {
        const dy = e.touches[0].clientY - touchY;
        if (Math.abs(dy) < 2) return;
        touchMode = touchTop && dy > 0 ? "sheet" : "scroll";
      }
      if (touchMode === "sheet" && e.cancelable) e.preventDefault();
    }, { passive: false });
    on(root, "touchstart", () => {}, { passive: true });   // lets :active show on a tap in older Safari

    /* ---------- small helpers ---------- */
    /** Keep focus inside the prototype when the thing that had it goes away, so keys such as Escape still arrive. */
    const park = () => tray.focus({ preventScroll: true });
    /** Swap what a label says: old out in 120ms and out of flow, new in over 200ms. */
    function swap(box, content) {
      for (const el of box.querySelectorAll(":scope > .t-swap-out")) el.remove();
      const old = box.lastElementChild;
      const next = h("span", { class: "t-swap-in" }, content);
      if (old) { old.className = "t-swap-out"; later(() => old.remove(), 140); }
      box.append(next);
      void next.offsetWidth;
      next.className = "";
    }
    const clock = () => { const d = new Date(); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };

    /* ---------- composer ---------- */
    function autosize() {
      ta.style.height = "auto";
      const full = ta.scrollHeight, max = LINE * LINES;
      ta.style.height = px(Math.max(LINE, Math.min(full, max)));
      ta.classList.toggle("t-scrolls", full > max + 1);
    }
    function syncComposer({ flip = true } = {}) {
      const open = ta.value.length > 0 || st.focused;
      btnSend.disabled = !ta.value.trim();
      const was = panels.compose.hasAttribute("data-open");
      const r0 = was !== open && flip && !P.reduced() ? ta.getBoundingClientRect() : null;
      panels.compose.toggleAttribute("data-open", open);
      autosize();
      if (r0) {
        // The text box changes rows; carry it there instead of letting it jump.
        const r = ta.getBoundingClientRect();
        for (const a of ta.getAnimations()) a.cancel();
        flight(ta, [{ transform: `translate(${r1(r0.left - r.left)}px, ${r1(r0.top - r.top)}px)` }, { transform: "translate(0, 0)" }], { duration: 240, easing: GROW });
      }
      if (st.tray === "compose") retarget({ duration: 0.24, bounce: 0 });
      shiftHome();
    }
    function shiftHome() {
      // The greeting block rests on the tray: when the tray grows it rides up, as far as there is room.
      const grow = st.tray === "compose" ? Math.max(0, panels.compose.offsetHeight - ROW) : 0;
      const cs = getComputedStyle(home);
      const free = Math.max(0, home.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - homeIn.offsetHeight);
      homeIn.style.transform = grow ? `translateY(${-Math.min(grow, free)}px)` : "";
    }
    function submit() { send(ta.value); }

    // The whole resting row is the text field, not just its one line of text.
    on(panels.compose, "click", (e) => { if (!e.target.closest("button") && e.target !== ta) ta.focus({ preventScroll: true }); });
    on(ta, "input", () => syncComposer());
    on(ta, "focus", () => { st.focused = true; syncComposer(); });
    on(ta, "blur", () => { st.focused = false; syncComposer(); });
    on(ta, "keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !coarse.matches) { e.preventDefault(); submit(); }
    });

    /* ---------- suggestions: the card drops into the tray and leaves its words there ---------- */
    let ghost = null;
    function useSuggestion(q, btn) {
      if (st.stream || dead) return;
      if (st.tray !== "compose") { select(null); setTray("compose"); }
      const src = btn.querySelector(".t-sug-text"), r0 = btn.getBoundingClientRect(), t0 = src.getBoundingClientRect();
      const k = 17 / (parseFloat(getComputedStyle(src).fontSize) || 15);
      if (ghost) ghost.cut();
      for (const a of ta.getAnimations()) a.cancel();
      ta.value = q;
      syncComposer({ flip: false });
      ta.scrollTop = 0;
      if (!coarse.matches) ta.focus({ preventScroll: true });
      P.haptic();
      if (P.reduced()) { flight(ta, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: OUT }); return; }
      const rr = root.getBoundingClientRect(), r = ta.getBoundingClientRect();
      const el = h("div", { class: `${btn.className} t-ghost`, style: { left: px(r0.left - rr.left), top: px(r0.top - rr.top), width: px(r0.width), height: px(r0.height), transformOrigin: `${r1(t0.left - r0.left)}px ${r1(t0.top - r0.top)}px` } },
        h("span", { class: "t-ghost-bg" }), h("span", { class: "t-sug-text" }, q));
      fly.append(el);
      const ms = 380;
      el.firstChild.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], { duration: ms, fill: "both" });
      el.lastChild.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }], { duration: ms, fill: "both" });
      flight(ta, [{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: ms });
      const mine = ghost = flight(el, [{ transform: "translate(0, 0) scale(1)" }, { transform: `translate(${r1(r.left - t0.left)}px, ${r1(r.top - t0.top)}px) scale(${k.toFixed(3)})` }],
        { duration: SEND.ms, easing: SEND.easing, fill: "both" },
        () => { el.remove(); if (ghost === mine) ghost = null; });
    }

    /* ---------- threads and turns ---------- */
    function setReceipt(turn) {
      const m = P.model(turn.model), parts = [];
      if (turn.stopped) parts.push("Stopped");
      parts.push(m.name, P.cost(m.costUsd));
      if (turn.ms != null) parts.push(`${(turn.ms / 1000).toFixed(1)} s`);
      turn.receiptText.textContent = parts.join(" · ");
      turn.receiptEl.setAttribute("data-on", "");
    }
    function turnEl(turn) {
      turn.bubbleEl = h("p", { class: "t-bubble" }, turn.q);
      turn.answerEl = h("div", { class: "t-answer" });
      turn.receiptText = h("span", { class: "t-receipt-text" });
      turn.receiptEl = h("div", { class: "t-receipt" }, turn.receiptText, h("button", { type: "button", class: "t-ic t-more", "aria-label": "Answer actions" }, icon("more", { size: 22 })));
      turn.el = h("section", { class: "t-turn" }, h("div", { class: "t-bubble-row" }, turn.bubbleEl), turn.answerEl, turn.receiptEl);
      turnOf.set(turn.el, turn);
      if (turn.done) { P.renderInto(turn.answerEl, turn.md); setReceipt(turn); }
      return turn.el;
    }
    function viewOf(th) {
      if (!th.view) th.view = h("div", { class: "t-thread" }, th.turns.map(turnEl));
      return th.view;
    }
    /** The last turn you sent gets room under it, so the message can sit at the top and the answer grows into space. */
    function sizeLast(th) {
      const lastTurn = th.turns[th.turns.length - 1];
      for (const t of th.turns) if (t.el) t.el.style.minHeight = t === lastTurn && t.sent ? px(Math.max(0, scroll.clientHeight - TOP_GAP - padBottom)) : "";
    }
    /** Follow-up questions and the fine print sit under the last finished answer. */
    function placeNext(th, fade) {
      const lastTurn = th && th.turns[th.turns.length - 1];
      if (!lastTurn || !lastTurn.done) { nextBox.remove(); return; }
      const asked = new Set(th.turns.map((t) => t.q.trim().toLowerCase()));
      const offer = asked.has(D.mainQuestion.toLowerCase()) ? D.followUps.filter((f) => !asked.has(f.q.toLowerCase())) : [];
      followBox.replaceChildren(...offer.map((f) => suggestion(f.q, "t-sug t-sug-small", 16)));
      followBox.hidden = !offer.length;
      lastTurn.el.append(nextBox);
      if (fade) { nextBox.classList.add("t-enter"); void nextBox.offsetWidth; nextBox.classList.remove("t-enter"); }
    }
    function pageMode(thread) {
      home.toggleAttribute("data-on", !thread);
      brand.toggleAttribute("data-on", !thread);
      scroll.toggleAttribute("data-on", thread);
      title.toggleAttribute("data-on", thread);
    }

    let pending = null, pendingTimer = 0;
    const flushSwap = () => { if (pending) { clearTimeout(pendingTimer); timers.delete(pendingTimer); const run = pending; pending = null; run(); } };
    function show(th) {
      if (dead || th === st.thread) return;
      flushSwap();
      if (st.stream) st.stream.handle.stop();   // it keeps what it has, with a Stopped receipt
      select(null);
      for (const f of [...flights]) f.cut();
      if (st.tray !== "compose") setTray("compose", { instant: st.sheet, arm: false });
      const from = st.thread;
      st.thread = th;
      syncList();
      const put = () => {
        if (!th) return;
        scroll.replaceChildren(viewOf(th));
        scroll.scrollTop = 0;
        title.textContent = th.title;
        placeNext(th);
        sizeLast(th);
      };
      if (from && th) {
        scroll.classList.add("t-dip"); title.classList.add("t-dip");
        pending = () => { put(); scroll.classList.remove("t-dip"); title.classList.remove("t-dip"); };
        pendingTimer = later(() => { const run = pending; pending = null; run && run(); }, 120);
      } else { put(); pageMode(!!th); }
      say(th ? `Thread: ${th.title}` : "New thread");
    }

    function buildList() {
      const nodes = [];
      let group = null;
      for (const th of threads) {
        if (th.group !== group) { group = th.group; nodes.push(h("h3", { class: "t-group" }, group)); }
        th.meta = h("span", { class: "t-row-meta" });
        th.row = h("button", { type: "button", class: "t-row", onclick: () => { if (!st.sheet) return; show(th); moveSheet(false, { instant: st.kbd }); } }, h("span", { class: "t-row-title" }, th.title), th.meta);
        nodes.push(th.row);
      }
      list.replaceChildren(...nodes);
      syncList();
    }
    function syncList() {
      for (const th of threads) {
        if (!th.row) continue;
        th.meta.textContent = `${th.when} · ${P.model(th.model).name}`;
        if (th === st.thread) th.row.setAttribute("aria-current", "true"); else th.row.removeAttribute("aria-current");
        th.row.toggleAttribute("data-live", !!st.stream && st.stream.th === th);
      }
    }

    /* ---------- send ---------- */
    function send(text, { model = st.model, from = "composer" } = {}) {
      text = String(text).trim();
      if (!text || st.stream || dead) return;
      flushSwap();
      if (ghost) ghost.cut();
      const reduced = P.reduced();
      const rr = root.getBoundingClientRect(), tr = ta.getBoundingClientRect();
      st.refocus = from === "composer" && document.activeElement === ta && !coarse.matches;

      let th = st.thread;
      const fresh = !th;
      if (fresh) { th = { id: `new-${++seq}`, group: "Today", when: clock(), title: P.title(text), model, turns: [], view: null, row: null }; threads.unshift(th); }
      const turn = { q: text, md: P.answerFor(text, model).text, model, done: false, sent: true };
      th.turns.push(turn);
      th.model = model;
      if (th.view) th.view.append(turnEl(turn));
      const view = viewOf(th);
      select(null);
      nextBox.remove();
      if (fresh) { st.thread = th; scroll.replaceChildren(view); title.textContent = th.title; pageMode(true); buildList(); }

      // Put the message near the top of the view; the answer grows down into the space under it.
      sizeLast(th);
      const s0 = fresh ? 0 : scroll.scrollTop;
      const top = turn.el.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
      scroll.scrollTop = Math.max(0, top - TOP_GAP);
      const delta = scroll.scrollTop - s0;
      const b = turn.bubbleEl.getBoundingClientRect();

      if (from === "composer" && !reduced) {
        // The lead: the words you typed leave the tray and become your message.
        const cs = getComputedStyle(turn.bubbleEl);
        const el = h("div", { class: "t-bubble t-flyer", style: { left: px(b.left - rr.left), top: px(b.top - rr.top), width: px(b.width), height: px(b.height) } },
          h("span", { class: "t-flyer-bg" }), h("span", { class: "t-flyer-b" }, text), h("span", { class: "t-flyer-a" }, text));
        fly.append(el);
        turn.bubbleEl.classList.add("t-hold");
        const dx = tr.left - rr.left - (b.left - rr.left + parseFloat(cs.paddingLeft)), dy = tr.top - rr.top - (b.top - rr.top + parseFloat(cs.paddingTop));
        el.children[0].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: OUT, fill: "both" });
        el.children[1].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: OUT, fill: "both" });
        el.children[2].animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: OUT, fill: "both" });
        flight(el, [{ transform: `translate(${r1(dx)}px, ${r1(dy)}px)` }, { transform: "translate(0, 0)" }], { duration: SEND.ms, easing: SEND.easing, fill: "both" },
          () => { el.remove(); turn.bubbleEl.classList.remove("t-hold"); });
      } else {
        turn.bubbleEl.classList.add("t-appear");
        later(() => turn.bubbleEl.classList.remove("t-appear"), 400);
      }
      if (delta > 0 && !reduced) flight(view, [{ transform: `translateY(${r1(Math.min(delta, H))}px)` }, { transform: "translateY(0)" }], { duration: SEND.ms, easing: SEND.easing });

      if (from === "composer") {
        panels.compose.setAttribute("data-sending", "");   // the typed text is the flyer now
        later(() => { ta.value = ""; syncComposer({ flip: false }); panels.compose.removeAttribute("data-sending"); }, 140);
      }
      P.haptic();

      // The tray becomes the thinking pill in the same beat.
      const m = P.model(model);
      statusBox.replaceChildren(h("span", null, `${m.name} is thinking`));
      setTray("status");
      say(`${m.name} is thinking`);
      turn.answerEl.classList.add("t-live");
      const s = st.stream = { th, turn, handle: null };
      s.handle = P.streamInto(turn.answerEl, turn.md, {
        model,
        onFirstWord() { if (dead) return; countEl.textContent = "1"; wordsEl.textContent = " word"; swap(statusBox, ["Writing · ", countEl, wordsEl]); say(`${m.name} is writing`); },
        onWord(n) { if (dead) return; countEl.textContent = String(n); wordsEl.textContent = n === 1 ? " word" : " words"; },
        onDone({ ms, stopped }) {
          if (dead) return;
          st.stream = null;
          turn.done = true; turn.ms = ms; turn.stopped = stopped;
          setReceipt(turn);
          later(() => turn.answerEl.classList.remove("t-live"), 400);
          if (st.thread === th) placeNext(th, true);
          syncList();
          say(stopped ? "Stopped" : "Answer finished");
          if (st.tray === "status") {
            setTray("compose", { arm: stopped ? "user" : "system" });
            if (st.refocus && !st.sheet) ta.focus({ preventScroll: true });
          }
        },
      });
      syncList();
    }

    /* ---------- answer actions, models, report ---------- */
    function select(turn) {
      if (st.sel) st.sel.el.removeAttribute("data-sel");
      st.sel = turn;
      if (turn) turn.el.setAttribute("data-sel", "");
      page.toggleAttribute("data-focus", !!turn);
    }
    let copyTimer = 0;
    function resetCopy() {
      clearTimeout(copyTimer); timers.delete(copyTimer);
      btnCopy.removeAttribute("data-done");
      copyLabel.textContent = "Copy";
    }
    function openActions(turn) {
      if (st.stream || !turn || !turn.done || dead) return;
      select(turn);
      resetCopy();
      setTray("actions", { instant: st.kbd });
      if (st.kbd) btnCopy.focus({ preventScroll: true }); else park();
    }
    function closePanel(arm = "user") {
      const back = st.sel, fromChip = st.tray === "models" && st.mode === "pick";
      select(null);
      setTray(st.stream ? "status" : "compose", { instant: st.kbd, arm });
      // Keyboard focus goes back to whatever opened the panel.
      if (st.kbd && back) back.receiptEl.lastChild.focus({ preventScroll: true });
      else if (st.kbd && fromChip && st.tray === "compose") chip.focus({ preventScroll: true });
    }
    function legacyCopy(text) {
      const t = h("textarea", { class: "t-sr", readonly: true, "aria-hidden": "true", tabindex: "-1" });
      t.value = text;
      root.append(t);
      t.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch {}
      t.remove();
      return ok;
    }
    async function doCopy() {
      if (!st.sel || btnCopy.hasAttribute("data-done")) return;
      const text = st.sel.answerEl.innerText;
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch { ok = legacyCopy(text); }
      if (dead) return;
      btnCopy.setAttribute("data-done", ok ? "ok" : "no");
      copyLabel.textContent = ok ? "Copied" : "Copy failed";
      say(ok ? "Copied" : "Copy failed");
      if (ok) P.haptic();
      copyTimer = later(() => { if (st.tray === "actions") closePanel("system"); later(resetCopy, 200); }, ok ? 1000 : 1600);
    }
    function openModels(mode) {
      st.mode = mode;
      modelsTitle.textContent = mode === "retry" ? "Ask again with" : "Answer with";
      const current = mode === "retry" && st.sel ? st.sel.model : st.model;
      for (const [id, el] of modelRows) { if (id === current) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); }
      setTray("models", { instant: st.kbd });
      if (st.kbd) modelRows.get(current).focus({ preventScroll: true });
    }
    function pickModel(id) {
      P.haptic();
      for (const [mid, el] of modelRows) { if (mid === id) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); }
      if (st.mode === "retry" && st.sel) { const q = st.sel.q; select(null); send(q, { model: id, from: "retry" }); return; }
      const changed = id !== st.model;
      st.model = id;
      select(null);
      setTray("compose", { instant: st.kbd });
      if (st.kbd) chip.focus({ preventScroll: true });
      if (changed) {
        const name = P.model(id).name;
        chip.setAttribute("aria-label", `Model: ${name}. Change model`);
        later(() => swap(chipLabel, name), 150);   // the name changes as the composer comes back into view
        say(`Model: ${name}`);
      }
    }
    function openReport() {
      for (const b of reasonBtns) b.setAttribute("aria-pressed", "false");
      btnReport.disabled = true;
      setTray("report", { instant: st.kbd });
      if (st.kbd) reasonBtns[0].focus({ preventScroll: true });
    }
    function pickReason(btn) {
      for (const b of reasonBtns) b.setAttribute("aria-pressed", String(b === btn));
      btnReport.disabled = false;
    }
    function sendReport() {
      P.haptic();
      say("Report sent. Thank you.");
      setTray("sent", { instant: st.kbd });
      later(() => { if (st.tray === "sent") closePanel("system"); }, 1500);
    }

    /* ---------- page events ---------- */
    on(page, "click", (e) => {
      // While the tray is showing a panel, a tap on the page puts it away (or moves it to another answer).
      if (st.tray !== "actions" && st.tray !== "models" && st.tray !== "report") return;
      const hit = e.target.closest(".t-answer, .t-more");
      const turn = hit && turnOf.get(hit.closest(".t-turn"));
      if (st.tray === "actions" && turn && turn !== st.sel && turn.done) { select(turn); resetCopy(); }
      else closePanel();
      e.stopPropagation(); e.preventDefault();
    }, true);
    on(scroll, "click", (e) => {
      if (st.tray !== "compose" || e.target.closest(".t-next") || stray(e)) return;
      const hit = e.target.closest(".t-answer, .t-more");
      if (!hit || String(getSelection())) return;
      openActions(turnOf.get(hit.closest(".t-turn")));
    });
    on(root, "pointerdown", (e) => { st.kbd = false; lastDown = { x: e.clientX, y: e.clientY }; }, true);
    on(root, "keydown", (e) => {
      st.kbd = true;
      if (e.key !== "Escape") return;
      if (st.sheet) moveSheet(false, { instant: true });
      else if (st.tray === "report") setTray("actions", { instant: true });
      else if (st.tray === "actions" || st.tray === "models") closePanel();
      else if (document.activeElement === ta) ta.blur();
    }, true);

    /* ---------- go ---------- */
    buildList();
    measure();
    paint();
    later(() => home.removeAttribute("data-first"), 1200);

    return {
      destroy() {
        dead = true;
        cancelAnimationFrame(raf);
        for (const id of timers) clearTimeout(id);
        timers.clear();
        if (st.stream) st.stream.handle.stop();
        ro.disconnect();
        for (const f of [...flights]) f.cut();
        for (const a of root.getAnimations ? root.getAnimations({ subtree: true }) : []) a.cancel();
        for (const off of cleanups) off();
        root.replaceChildren();
      },
      setTheme() { paint(); },   // colours are CSS tokens under [data-theme]; the shape does not depend on them
    };
  }

  P.register({
    id: "tray",
    name: "Tray",
    tagline: "One black tray at your thumb does everything, and it changes shape instead of changing screens.",
    signature: "light",
    mount,
  });
})();
