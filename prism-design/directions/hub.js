/* Hub: mounts the prototypes. Wide screens show all three; small screens show one with a switcher. */
(() => {
  "use strict";
  const P = window.Prism;
  const order = ["tray", "folio", "spectrum"];
  const wide = matchMedia("(min-width: 1240px) and (min-height: 620px)");
  const stage = document.getElementById("stage"), tabs = document.getElementById("tabs"), notes = document.getElementById("notes");
  const live = new Map();
  const state = { current: order.includes(location.hash.slice(1)) ? location.hash.slice(1) : order[0], theme: "auto" };

  const def = (id) => P.directions.find((d) => d.id === id);
  const themeOf = (d) => (state.theme === "auto" ? d.signature || "light" : state.theme);

  for (const id of order) {
    const d = def(id);
    const proto = P.h("div", { class: `proto d-${id}` });
    stage.append(P.h("article", { class: "slot", "data-id": id },
      P.h("header", { class: "slot-caption" }, P.h("h2", null, d ? d.name : id), P.h("p", null, d ? d.tagline : "")),
      P.h("div", { class: "phone" }, proto)));
    tabs.append(P.h("button", { type: "button", "data-id": id, onclick: () => show(id) }, d ? d.name : id));
  }

  function mount(id) {
    if (live.has(id)) return;
    const d = def(id), root = stage.querySelector(`.slot[data-id="${id}"] .proto`);
    root.dataset.theme = d ? themeOf(d) : "light";
    if (!d) { root.replaceChildren(P.h("p", { class: "proto-empty" }, "Not built yet")); return; }
    root.replaceChildren();
    live.set(id, d.mount(root, P) || {});
  }
  function unmount(id) {
    const inst = live.get(id);
    if (!inst) return;
    try { inst.destroy && inst.destroy(); } catch (e) { console.error(e); }
    live.delete(id);
    stage.querySelector(`.slot[data-id="${id}"] .proto`).replaceChildren();
  }
  function layout() {
    for (const id of order) {
      const on = wide.matches || id === state.current;
      stage.querySelector(`.slot[data-id="${id}"]`).hidden = !on;
      on ? mount(id) : unmount(id);
    }
    for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.dataset.id === state.current));
  }
  function show(id) {
    state.current = id;
    if (location.hash.slice(1) !== id) history.replaceState(null, "", `#${id}`);
    layout();
    save();
  }
  function setTheme(theme) {
    state.theme = theme;
    for (const b of document.querySelectorAll("[data-theme-choice]")) b.setAttribute("aria-pressed", String(b.dataset.themeChoice === theme));
    for (const id of order) {
      const d = def(id), root = stage.querySelector(`.slot[data-id="${id}"] .proto`);
      if (!d) continue;
      root.dataset.theme = themeOf(d);
      const inst = live.get(id);
      inst && inst.setTheme && inst.setTheme(root.dataset.theme);
    }
    save();
  }
  const save = () => window.claude?.hot?.snapshot?.(() => ({ current: state.current, theme: state.theme }));

  document.getElementById("themes").addEventListener("click", (e) => { const t = e.target.closest("[data-theme-choice]"); t && setTheme(t.dataset.themeChoice); });
  document.getElementById("notes-open").addEventListener("click", () => { notes.classList.add("open"); document.getElementById("notes-close").focus(); });
  document.getElementById("notes-close").addEventListener("click", () => { notes.classList.remove("open"); document.getElementById("notes-open").focus(); });
  addEventListener("hashchange", () => { const id = location.hash.slice(1); order.includes(id) && id !== state.current && show(id); });
  wide.addEventListener("change", layout);

  const start = (saved) => {
    if (saved && order.includes(saved.current) && !location.hash) state.current = saved.current;
    layout();
    if (saved && saved.theme && saved.theme !== "auto") setTheme(saved.theme);
  };
  window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
})();
