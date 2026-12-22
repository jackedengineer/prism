/* Prism design directions: the runtime the three prototypes share.
   A direction is one script and one stylesheet. The script calls Prism.register({...}).
   Nothing here talks to a server: answers are samples that stream the way real ones do. */
(() => {
  "use strict";

  /* ---------- sample content ---------- */

  // The app's real catalogue (packages/models): Opus is the default.
  const models = [
    { id: "opus", name: "Opus", label: "Claude Opus 5.6", bestFor: "Hard problems and careful reasoning", wordsPerSecond: 24, firstWordMs: 1100, costUsd: 0.0072, hue: 318 },
    { id: "sonnet", name: "Sonnet", label: "Claude Sonnet 5.6", bestFor: "Most everyday work", wordsPerSecond: 40, firstWordMs: 650, costUsd: 0.0031, hue: 38 },
    { id: "haiku", name: "Haiku", label: "Claude Haiku 5.5", bestFor: "Quick questions, fastest replies", wordsPerSecond: 80, firstWordMs: 320, costUsd: 0.0002, hue: 205 },
  ];

  const MAIN_Q = "When should I put a queue between two services instead of calling directly?";

  // {{double braces}} mark a claim only this model made. Spectrum uses it for Differences.
  const MAIN = {
    sonnet: `Use a queue when the caller shouldn't wait for the work, or shouldn't fail when the worker does.

## Reach for a queue when
- **The work is slow.** Sending email, resizing images, calling a third party. Reply to the user now and do the work after.
- **Load arrives in bursts.** A queue absorbs the spike so the worker runs at a steady pace.
- **The worker can be down.** Messages wait and nothing is lost while it restarts.

## Call directly when
- The caller needs the result to continue, such as a price or a permission check.
- {{The work takes milliseconds and fails rarely.}}

## What a queue costs you
Messages can arrive twice or out of order, so handlers must be idempotent. You also need a dead-letter queue and an alert on queue age, or failures pile up silently.

~~~ts
// Idempotent handler: safe to run twice
async function handle(msg: Job) {
  if (await done.has(msg.id)) return;
  await sendReceipt(msg.orderId);
  await done.add(msg.id);
}
~~~`,
    haiku: `Use a queue when the caller doesn't need the answer right away.

- **Slow work.** Email, image resizing, third-party calls.
- **Bursty load.** The queue smooths out spikes.
- **Unreliable workers.** Messages wait while a worker restarts.

Call directly when you need the result to continue, like a price or a permission check.

{{Rule of thumb: if the user is waiting on the answer, call. If they aren't, queue.}}`,
    opus: `Queue it when the caller only needs the work to happen. Call directly when the caller needs the result.

## Signs you want a queue
- **Slow or retryable work.** Email, exports, webhooks to third parties.
- **Bursts.** The queue takes the spike and workers drain it at a steady rate.
- **Independent failure.** The worker can be down for minutes without the caller failing.

## Signs you don't
- The caller needs the result to continue.
- {{You need read-your-writes. A queue makes the system eventually consistent, and people notice when they save and don't see the change.}}

## What it costs
Most queues deliver at least once, so every handler must be idempotent. {{Writing to your database and publishing a message are two steps that can fail separately. Use a transactional outbox so the message is only sent if the write commits.}}

{{Plan the operations side before you ship: a dead-letter queue, an alert on the age of the oldest message, and a way to replay.}} {{A queue also hides slowness. Latency turns into backlog, so watch queue age, not only error rate.}}`,
  };

  const threads = [
    { id: "queue", group: "Today", when: "9:41", model: "sonnet", title: "Queue or direct call between services?", question: MAIN_Q, answer: MAIN.sonnet },
    { id: "postgres", group: "Today", when: "8:15", model: "opus", title: "Slow Postgres query with ORDER BY", question: "Why is my Postgres query slow with ORDER BY?",
      answer: `Most often the sort can't use an index, so Postgres sorts every matching row before it returns the first one.

## Check first
- Run **EXPLAIN (ANALYZE, BUFFERS)** and look for a Sort node with a large row count.
- If you filter on one column and sort on another, an index on each won't help. You need a single index that covers both.

~~~sql
-- Filter by customer, newest first
CREATE INDEX orders_customer_created
  ON orders (customer_id, created_at DESC);
~~~

With that index and a LIMIT, Postgres reads the first rows in order and stops.` },
    { id: "crdt", group: "Yesterday", when: "Mon", model: "opus", title: "CRDTs for someone new to sync", question: "Explain CRDTs like I'm new to sync",
      answer: `A CRDT is a data type built so that two people can edit their own copies offline, and the copies always merge to the same result without a server deciding who wins.

## The idea
Each change carries enough information to be applied in any order. A counter keeps one tally per device and adds them up. A list gives every item a position that never changes, so inserts from two devices don't collide.

## The catch
Merging always succeeds, but the result isn't always what people meant. Two edits to the same sentence can both survive and read oddly. You also keep extra history, so documents grow.` },
    { id: "regex", group: "Yesterday", when: "Mon", model: "haiku", title: "Regex for ISO dates, with tests", question: "Regex for ISO dates, with tests",
      answer: `This matches a calendar date such as 2026-12-22 and rejects months above 12 and days above 31.

~~~js
const isoDate = /^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$/;

isoDate.test("2026-12-22"); // true
isoDate.test("2026-13-01"); // false
isoDate.test("2026-2-3");   // false
~~~

It doesn't know that February has 28 days. For that, parse the date and check that it round-trips.` },
    { id: "mutex", group: "Earlier this week", when: "Sat", model: "sonnet", title: "Mutex or semaphore?", question: "What's the difference between a mutex and a semaphore?",
      answer: `A mutex lets one thread in at a time, and the thread that locked it must be the one to unlock it. A semaphore is a counter that lets up to N in, and any thread can release it.

- Use a **mutex** to protect one piece of shared state.
- Use a **semaphore** to limit how many things run at once, such as ten connections to a database.` },
    { id: "landlord", group: "Earlier this week", when: "Fri", model: "sonnet", title: "Note to the landlord about the boiler", question: "Draft a short, polite note to my landlord: the boiler has been losing pressure for a week",
      answer: `Hi Sam,

The boiler in the flat has been losing pressure for about a week. I top it up to 1.5 bar and it drops below 1 within a day, so the heating cuts out overnight.

Could you arrange for an engineer to take a look this week? I'm home most evenings after 6 and all day Saturday.

Thanks,
Alex` },
    { id: "bike", group: "Earlier this week", when: "Thu", model: "haiku", title: "Names for a bike repair shop", question: "Name ideas for a small bike repair shop",
      answer: `- **True Wheel.** A trued wheel runs straight, and so does the shop.
- **The Third Gear.** Friendly, a little playful.
- **Spoke & Chain.** Says what you fix.
- **Second Wind Cycles.** For bikes that get another life.` },
  ];

  const followUps = [
    { q: "What does idempotent mean here?", a: `Idempotent means running the handler twice has the same effect as running it once. Queues usually redeliver a message if the worker crashes before confirming it, so the same job can arrive again.

The usual way is to record each message id when you finish and skip ids you have already seen, as in the code above. Charging a card twice is the failure this prevents.` },
    { q: "How do I set up a dead-letter queue?", a: `A dead-letter queue is a second queue that receives messages after they fail a set number of times, so one bad message can't block the rest.

- Set a retry limit, often 3 to 5 attempts with a growing delay.
- Alert when anything lands there.
- Keep a way to replay messages after you fix the bug.` },
  ];

  const SAMPLE = `This prototype isn't connected to Claude, so here is a sample answer in the shape a real one would take.

## What you'd see
- The answer streams in as it is written.
- The model and the cost show when it finishes.
- You can copy it, try another model, or report it.

Pick one of the suggested questions to see a full example.`;

  const suggestions = [MAIN_Q, threads[1].question, threads[2].question];

  /** The sample answer for a question. `sample` is true when the text was typed freely. */
  function answerFor(question, modelId = "sonnet") {
    const q = question.trim().toLowerCase();
    if (q === MAIN_Q.toLowerCase()) return { text: MAIN[modelId] || MAIN.sonnet, sample: false };
    const f = followUps.find((x) => x.q.toLowerCase() === q);
    if (f) return { text: f.a, sample: false };
    const t = threads.find((x) => x.question.toLowerCase() === q);
    if (t) return { text: t.answer, sample: false };
    return { text: SAMPLE, sample: true };
  }

  /* ---------- text ---------- */

  /** Markdown subset → blocks: {type:"p"|"h"|"ul"|"code", text | items | lang}. */
  function parse(md) {
    const blocks = [];
    const lines = md.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith("~~~")) {
        const lang = line.slice(3).trim();
        const body = [];
        for (i++; i < lines.length && !lines[i].startsWith("~~~"); i++) body.push(lines[i]);
        blocks.push({ type: "code", lang, text: body.join("\n") });
      } else if (line.startsWith("## ")) blocks.push({ type: "h", text: line.slice(3) });
      else if (line.startsWith("- ")) {
        const last = blocks[blocks.length - 1];
        if (last && last.type === "ul" && lines[i - 1].startsWith("- ")) last.items.push(line.slice(2));
        else blocks.push({ type: "ul", items: [line.slice(2)] });
      } else if (line.trim()) {
        const last = blocks[blocks.length - 1];
        if (last && last.type === "p" && lines[i - 1].trim() && !lines[i - 1].startsWith("- ") && !lines[i - 1].startsWith("## ")) last.text += "\n" + line;
        else blocks.push({ type: "p", text: line });
      }
    }
    return blocks;
  }

  /** Inline marks → [{text, bold, code, unique}]. */
  function inline(text) {
    const out = [];
    const re = /\*\*(.+?)\*\*|`(.+?)`|\{\{(.+?)\}\}/gs;
    let at = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m.index > at) out.push({ text: text.slice(at, m.index) });
      if (m[1] != null) out.push({ text: m[1], bold: true });
      else if (m[2] != null) out.push({ text: m[2], code: true });
      else for (const part of inline(m[3])) out.push({ ...part, unique: true });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }

  const plain = (md) => parse(md).map((b) => (b.type === "ul" ? b.items.join(" ") : b.text)).join(" ").replace(/\*\*|`|\{\{|\}\}/g, "");
  const wordCount = (md) => plain(md).split(/\s+/).filter(Boolean).length;

  /* Builds the answer's DOM one word at a time. Blocks: <h3>, <p>, <ul><li>, <pre><code>.
     Every word is a <span class="w">; marks add .b (bold), .c (inline code), .u (unique claim).
     Style those classes per direction. `steps` is the list of things to append, in order. */
  function plan(md) {
    const steps = [];
    const words = (text, extra) => {
      for (const seg of inline(text)) {
        const cls = ["w", seg.bold && "b", seg.code && "c", seg.unique && "u", extra].filter(Boolean).join(" ");
        for (const w of seg.text.split(/(\s+)/)) if (w) steps.push(/^\s+$/.test(w) ? { space: w } : { word: w, cls });
      }
    };
    for (const b of parse(md)) {
      if (b.type === "h") { steps.push({ open: "h3" }); words(b.text); steps.push({ close: 1 }); }
      else if (b.type === "p") { steps.push({ open: "p" }); words(b.text); steps.push({ close: 1 }); }
      else if (b.type === "ul") { steps.push({ open: "ul" }); for (const it of b.items) { steps.push({ open: "li" }); words(it); steps.push({ close: 1 }); } steps.push({ close: 1 }); }
      else { steps.push({ open: "pre", lang: b.lang }, { open: "code" }); for (const part of b.text.split(/(\s+)/)) if (part) steps.push(/^\s+$/.test(part) ? { space: part } : { word: part, cls: "w" }); steps.push({ close: 1 }, { close: 1 }); }
    }
    return steps;
  }

  function apply(state, step) {
    if (step.open) {
      const el = document.createElement(step.open);
      if (step.lang) el.dataset.lang = step.lang;
      state.at.appendChild(el);
      state.at = el;
    } else if (step.close) state.at = state.at.parentNode;
    else if (step.space) state.at.appendChild(document.createTextNode(step.space));
    else {
      const s = document.createElement("span");
      s.className = step.cls;
      s.textContent = step.word;
      state.at.appendChild(s);
      state.words++;
    }
  }

  /** Renders a whole answer at once (history, or a finished answer). */
  function renderInto(el, md) {
    const state = { at: el, words: 0 };
    for (const s of plan(md)) apply(state, s);
    el.dataset.done = "";
    return state.words;
  }

  /**
   * Streams an answer into `el` the way a model writes it: a wait, then words in small bursts.
   * opts: { model, onFirstWord(), onWord(count, total), onDone({words, ms, stopped}), speed }
   * Returns { stop(), total }. Each word is a span.w, appended as it arrives, so a direction fades it in with its own CSS.
   */
  function streamInto(el, md, opts = {}) {
    const model = models.find((m) => m.id === opts.model) || models[1];
    const steps = plan(md);
    const total = steps.filter((s) => s.word).length;
    const state = { at: el, words: 0 };
    const started = performance.now();
    let i = 0, timer = 0, over = false, first = true;
    el.dataset.streaming = "";
    const finish = (stopped) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      delete el.dataset.streaming;
      el.dataset.done = "";
      opts.onDone && opts.onDone({ words: state.words, ms: performance.now() - started, stopped });
    };
    const tick = () => {
      if (over) return;
      let burst = 1 + Math.floor(Math.random() * 3);
      while (i < steps.length && burst > 0) {
        const s = steps[i++];
        apply(state, s);
        if (s.word) {
          burst--;
          if (first) { first = false; opts.onFirstWord && opts.onFirstWord(); }
        }
      }
      opts.onWord && opts.onWord(state.words, total);
      if (i >= steps.length) return finish(false);
      const per = 1000 / ((opts.speed || 1) * model.wordsPerSecond);
      timer = setTimeout(tick, per * 2 * (0.6 + Math.random() * 0.8));
    };
    timer = setTimeout(tick, model.firstWordMs / (opts.speed || 1));
    return { stop: () => finish(true), total };
  }

  /* ---------- motion ---------- */

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const hasLinear = CSS.supports("transition-timing-function", "linear(0, 1)");

  /**
   * A spring as a CSS easing, in Apple's terms: how long it feels (seconds) and how much it bounces (0 to 0.4).
   * Returns { easing, ms }: use both, e.g. el.animate(frames, { duration: ms, easing }).
   * CSS transitions that use it can be interrupted and retarget from where they are.
   */
  function spring({ duration = 0.5, bounce = 0 } = {}) {
    if (!hasLinear) return { easing: "cubic-bezier(0.32, 0.72, 0, 1)", ms: Math.round(duration * 1000) };
    const w0 = (2 * Math.PI) / duration;
    const zeta = Math.max(0.05, 1 - bounce);
    const settle = Math.log(1000) / (zeta * w0);
    const at = (t) => {
      if (zeta >= 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
    };
    const n = 48, pts = [];
    for (let k = 0; k <= n; k++) pts.push(k === n ? "1" : at((settle * k) / n).toFixed(4).replace(/\.?0+$/, "") || "0");
    return { easing: `linear(${pts.join(", ")})`, ms: Math.round(settle * 1000) };
  }

  /** Resistance past an edge: the further you pull, the less it moves. */
  const rubber = (distance, limit = 90) => Math.sign(distance) * limit * (1 - 1 / ((Math.abs(distance) * 0.55) / limit + 1));

  /**
   * One-finger drag with velocity. handlers: { axis: "x"|"y", threshold, canStart(e), onStart(e), onMove({dx, dy, e}), onEnd({dx, dy, vx, vy, e}) }
   * vx and vy are px per ms over the last 100 ms. Set touch-action in CSS on `el`. Returns a function that removes it.
   */
  function drag(el, h) {
    let id = null, sx = 0, sy = 0, live = false, samples = [];
    const end = (e, cancelled) => {
      if (e.pointerId !== id) return;
      id = null;
      if (!live) return;
      live = false;
      const now = e.timeStamp, recent = samples.filter((s) => now - s.t <= 100);
      const a = recent[0] || samples[samples.length - 1], dt = Math.max(1, now - a.t);
      h.onEnd && h.onEnd({ dx: e.clientX - sx, dy: e.clientY - sy, vx: (e.clientX - a.x) / dt, vy: (e.clientY - a.y) / dt, cancelled, e });
    };
    const down = (e) => {
      if (id !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
      if (h.canStart && !h.canStart(e)) return;
      id = e.pointerId; sx = e.clientX; sy = e.clientY; live = false; samples = [{ t: e.timeStamp, x: sx, y: sy }];
    };
    const move = (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!live) {
        if (Math.hypot(dx, dy) < (h.threshold ?? 6)) return;
        if ((h.axis === "y" && Math.abs(dx) > Math.abs(dy)) || (h.axis === "x" && Math.abs(dy) > Math.abs(dx))) { id = null; return; }
        live = true;
        try { el.setPointerCapture(id); } catch {}
        h.onStart && h.onStart(e);
      }
      samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      if (samples.length > 12) samples.shift();
      h.onMove && h.onMove({ dx, dy, e });
    };
    const up = (e) => end(e, false), cancel = (e) => end(e, true);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    return () => { el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", cancel); };
  }

  /** A short tick on phones that support it (Android). Silent elsewhere. */
  const haptic = (ms = 8) => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

  /* ---------- DOM ---------- */

  /** h("button", { class: "x", onclick: fn, "aria-label": "Send" }, child, "text") */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  }

  const ICONS = {
    send: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" stroke="none"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>',
    flag: '<path d="M5 21V4M5 4.5h12l-2.5 4 2.5 4H5"/>',
    retry: '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5V9h4.5"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    threads: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    compose: '<path d="M13 20h7M4 20l1-4.2L16.3 4.5a2.1 2.1 0 0 1 3 3L8.2 19Z"/>',
    share: '<path d="M12 15V4M8 7.5 12 4l4 3.5M5 13v4.5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5V13"/>',
    bookmark: '<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4.2L6 20V5a1 1 0 0 1 1-1Z"/>',
    settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
    compare: '<rect x="4" y="5" width="6.5" height="14" rx="2"/><rect x="13.5" y="5" width="6.5" height="14" rx="2"/>',
    quote: '<path d="M5 6v12M9 8h10M9 12h10M9 16h6"/>',
    prism: '<path d="M12 4.5 20.5 19h-17Z"/>',
  };

  /** A stroke icon as an <svg> element. Decorative: label the button that holds it. */
  function icon(name, { size = 20, stroke = 1.75 } = {}) {
    const t = document.createElement("template");
    t.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
    return t.content.firstChild;
  }

  /** The app's receipt wording: small amounts read "under $0.01". */
  const cost = (usd) => (usd < 0.01 ? "under $0.01" : `$${usd.toFixed(2)}`);
  /** For side-by-side comparison, in cents. */
  const cents = (usd) => `${(usd * 100).toFixed(usd < 0.001 ? 2 : 1)}¢`;
  const title = (q) => {
    if (q.length <= 44) return q;
    const cut = q.slice(0, 44);
    const at = cut.lastIndexOf(" ");
    return (at > 20 ? cut.slice(0, at) : cut.slice(0, 43)).replace(/[\s,;:.-]+$/, "") + "…";
  };

  const directions = [];
  window.Prism = {
    data: { models, threads, suggestions, followUps, mainQuestion: MAIN_Q, mainAnswers: MAIN },
    model: (id) => models.find((m) => m.id === id) || models[0],
    answerFor, parse, inline, plain, wordCount, renderInto, streamInto,
    spring, rubber, drag, haptic, reduced: () => reduce.matches, onReducedChange: (fn) => reduce.addEventListener("change", fn),
    h, icon, cost, cents, title,
    /** def: { id, name, tagline, signature: "light"|"dark", mount(root, Prism) -> { destroy(), setTheme?(theme) } } */
    register: (def) => { directions.push(def); window.dispatchEvent(new CustomEvent("prism:registered", { detail: def })); },
    directions,
  };
})();
