import { type ThreadSummary, type TrayShape, trayReducer, trayShape } from "@prism/client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReportDialog } from "../components/report-dialog";
import { NARROW } from "../components/use-media";
import { ActionsPanel } from "./actions-panel";
import { ComposePanel } from "./compose-panel";
import { useTray } from "./context";
import { verticalDrag } from "./drag";
import { coarsePointer, lastInput, lastPress, prefersReducedMotion } from "./input";
import { ModelsPanel } from "./models-panel";
import { TrayMotion } from "./motion";
import { StatusPanel } from "./status-panel";
import { ThreadsSheet } from "./threads-sheet";

/**
 * A second press this soon, this close to the one that changed the tray, was not aimed. It is
 * shorter than the time a panel's contents take to arrive (90 ms + 200 ms), so nothing a
 * person has seen come to rest is ever refused.
 */
const STRAY_MS = 250;
const STRAY_PX = 32;

/** Where a key lands in a panel it has just opened: the choice that is on, or the first control. */
function firstControl(el: HTMLElement): HTMLElement | null {
  return (
    el.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ??
    el.querySelector<HTMLElement>("button:not(:disabled), a[href], textarea")
  );
}

/**
 * The tray (ADR 0005): the one control at the foot of the reading column. What it shows is
 * decided by the shared reducer; this draws it, moves it with TrayMotion, and looks after
 * focus, Escape and the drag that opens the threads sheet.
 */
export function Tray(props: {
  /** The reading column the tray is measured against, once it exists. */
  stage: HTMLElement | null;
  /** What is behind the tray. */
  page: HTMLElement | null;
  /** Threads are reached through the tray: the phone layout, or the sidebar hidden. */
  threadsInTray: boolean;
  threads: ThreadSummary[] | undefined;
}) {
  const { state, dispatch, screen, flights } = useTray();
  const shape = trayShape(state);
  const el = useRef<HTMLElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement | null>(null);
  const scrim = useRef<HTMLButtonElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const fly = useRef<HTMLDivElement>(null);
  const compose = useRef<HTMLFormElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const models = useRef<HTMLDivElement>(null);
  const motion = useRef<TrayMotion | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);

  // What the handlers below read without being rebuilt.
  const now = useRef({ state, shape, threadsInTray: props.threadsInTray });
  now.current = { state, shape, threadsInTray: props.threadsInTray };
  /** What had focus before a panel opened, to give it back. */
  const opener = useRef<HTMLElement | null>(null);
  /** The message box had focus when the message was sent. */
  const refocus = useRef(false);
  const stray = useRef<{ until: number; at: { x: number; y: number } | null } | null>(null);
  const noClickUntil = useRef(0);

  useLayoutEffect(() => {
    const stageEl = props.stage;
    const pageEl = props.page;
    const parts = {
      tray: el.current,
      base: base.current,
      sheet: sheet.current,
      scrim: scrim.current,
      probe: probe.current,
      compose: compose.current,
      status: status.current,
      actions: actions.current,
      models: models.current,
    };
    if (!stageEl || !pageEl || Object.values(parts).some((p) => p === null)) return;
    const m = new TrayMotion(
      {
        stage: stageEl,
        page: pageEl,
        tray: parts.tray as HTMLElement,
        base: parts.base as HTMLElement,
        sheet: parts.sheet as HTMLElement,
        scrim: parts.scrim as HTMLElement,
        probe: parts.probe as HTMLElement,
        panels: {
          compose: parts.compose as HTMLElement,
          status: parts.status as HTMLElement,
          actions: parts.actions as HTMLElement,
          models: parts.models as HTMLElement,
        },
      },
      { reduced: prefersReducedMotion, narrow: () => window.matchMedia(NARROW).matches },
    );
    m.setShape(now.current.shape, { instant: true });
    motion.current = m;
    flights.attach(fly.current);
    return () => {
      m.destroy();
      motion.current = null;
      flights.attach(null);
    };
  }, [props.stage, props.page, flights]);

  // Home is for asking: with a keyboard, the cursor is in the message box on arrival (brief A1).
  // Done here and not with autofocus, because the tray can't be used until a screen claims it.
  const atHome = screen !== null && screen.threadId === null;
  useEffect(() => {
    if (!atHome || coarsePointer() || document.querySelector("dialog[open]")) return;
    compose.current?.querySelector("textarea")?.focus({ preventScroll: true });
  }, [atHome]);

  // The screen says an answer is being written; the reducer decides what that does.
  const answering = screen?.live != null;
  useLayoutEffect(() => dispatch({ type: "answering", on: answering }), [answering, dispatch]);
  const threadId = screen?.threadId;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the thread on screen changes.
  useLayoutEffect(() => dispatch({ type: "left" }), [threadId, dispatch]);
  // Threads moved to the sidebar (a wider window): the sheet has no business staying open.
  useLayoutEffect(() => {
    if (!props.threadsInTray) dispatch({ type: "sheet", open: false });
  }, [props.threadsInTray, dispatch]);

  // A new shape: move the tray, and take focus with it.
  const shown = useRef<TrayShape>(shape);
  useLayoutEffect(() => {
    const was = shown.current;
    if (was === shape) return;
    shown.current = shape;
    const panels = { compose, status, actions, models };
    const byKey = lastInput() === "keyboard";
    // What a person opens or closes by key appears at once. Sending and the answer ending
    // always travel: that movement is the confirmation.
    const chosen = was !== "status" && shape !== "status";
    motion.current?.setShape(shape, { instant: byKey && chosen });
    el.current?.toggleAttribute("data-snap", byKey && chosen);

    if (!byKey && chosen) stray.current = { until: performance.now() + STRAY_MS, at: lastPress() };
    // The answer ended as someone reached for Stop: what is under the finger now wasn't aimed at.
    else if (was === "status") stray.current = { until: performance.now() + STRAY_MS, at: null };

    const active = document.activeElement as HTMLElement | null;
    const inOld = !!active && !!panels[was].current?.contains(active);
    if (was === "compose" || was === "status") opener.current = byKey ? active : null;
    if (shape === "actions" || shape === "models") {
      const next = panels[shape].current;
      if (byKey && next) firstControl(next)?.focus({ preventScroll: true });
      else if (inOld) el.current?.focus({ preventScroll: true });
      return;
    }
    if (shape === "compose") {
      const back = opener.current;
      opener.current = null;
      const idle = !active || active === document.body || active === el.current || inOld;
      const nothingSelected = window.getSelection()?.isCollapsed ?? true;
      if (byKey && chosen && back?.isConnected) back.focus({ preventScroll: true });
      else if (was === "status" && refocus.current && idle && nothingSelected) {
        compose.current?.querySelector("textarea")?.focus({ preventScroll: true });
      } else if (inOld) el.current?.focus({ preventScroll: true });
      refocus.current = false;
    }
  }, [shape]);

  // The sheet follows its state; a drag that has just let go has already set it moving.
  const sheetShown = useRef(state.sheet);
  useLayoutEffect(() => {
    const open = state.sheet;
    if (sheetShown.current === open) return;
    sheetShown.current = open;
    const byKey = lastInput() === "keyboard";
    motion.current?.setSheet(open, { instant: byKey });
    if (open) {
      if (list.current && (motion.current?.progress ?? 0) <= 0.01) list.current.scrollTop = 0;
      if (byKey)
        sheet.current?.querySelector<HTMLElement>("a[href]")?.focus({ preventScroll: true });
      else el.current?.focus({ preventScroll: true });
    } else if (sheet.current?.contains(document.activeElement)) {
      const threads = base.current?.querySelector<HTMLElement>(
        ".tray-panel[data-on] .tray-threads",
      );
      if (byKey && threads) threads.focus({ preventScroll: true });
      else el.current?.focus({ preventScroll: true });
    }
  }, [state.sheet]);

  // Escape closes the topmost thing in the tray, before the thread behind hears it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      const { state: s } = now.current;
      if (trayReducer(s, { type: "back" }) === s) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch({ type: "back" });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dispatch]);

  // Drag the tray up for threads, and the sheet down to put them away.
  useEffect(() => {
    const trayEl = el.current;
    if (!trayEl) return;
    const stopDrag = verticalDrag(trayEl, {
      canStart(e) {
        const m = motion.current;
        const target = e.target as Element;
        if (!m || !now.current.threadsInTray) return false;
        if (e.pointerType === "mouse" && target.closest("textarea")) return false;
        let ok: boolean;
        if (m.sheetShowing) {
          ok = target.closest(".thread-list")
            ? (list.current?.scrollTop ?? 0) <= 0
            : !!target.closest(".tray-sheet");
        } else {
          const { shape: s } = now.current;
          ok = (s === "compose" || s === "status") && !target.closest("[data-scrolls]");
        }
        if (ok) m.hold();
        return ok;
      },
      onStart() {
        motion.current?.dragStart();
        if (compose.current?.contains(document.activeElement)) {
          trayEl.focus({ preventScroll: true });
        }
      },
      onMove(dy) {
        motion.current?.dragMove(dy);
      },
      onEnd(end) {
        const m = motion.current;
        if (!m) return;
        const open = m.dragEnd(end);
        noClickUntil.current = performance.now() + 120; // the click a mouse makes on letting go
        sheetShown.current = open;
        dispatch({ type: "sheet", open });
      },
    });
    const letGo = () => motion.current?.letGo();
    trayEl.addEventListener("pointerup", letGo);
    trayEl.addEventListener("pointercancel", letGo);
    trayEl.addEventListener("pointerleave", letGo);

    // Pulling down on the list when it is already at the top moves the sheet, not the list.
    let startY = 0;
    let atTop = false;
    let mode: "" | "sheet" | "scroll" = "";
    const touchStart = (e: TouchEvent) => {
      const listEl = list.current;
      const touch = e.touches[0];
      if (!touch || !listEl?.contains(e.target as Node)) return;
      startY = touch.clientY;
      atTop = listEl.scrollTop <= 0;
      mode = "";
    };
    const touchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch || !list.current?.contains(e.target as Node)) return;
      if (!mode) {
        const dy = touch.clientY - startY;
        if (Math.abs(dy) < 2) return;
        mode = atTop && dy > 0 ? "sheet" : "scroll";
      }
      if (mode === "sheet" && e.cancelable) e.preventDefault();
    };
    trayEl.addEventListener("touchstart", touchStart, { passive: true });
    trayEl.addEventListener("touchmove", touchMove, { passive: false });
    return () => {
      stopDrag();
      trayEl.removeEventListener("pointerup", letGo);
      trayEl.removeEventListener("pointercancel", letGo);
      trayEl.removeEventListener("pointerleave", letGo);
      trayEl.removeEventListener("touchstart", touchStart);
      trayEl.removeEventListener("touchmove", touchMove);
    };
  }, [dispatch]);

  const selected = state.selected && screen ? screen.answer(state.selected) : null;
  // An answer that is gone (deleted on another device) has no actions to show.
  const gone = state.selected !== null && selected === null;
  useEffect(() => {
    if (gone) dispatch({ type: "picked" });
  }, [gone, dispatch]);
  const reported = reporting && screen ? screen.answer(reporting) : null;

  return (
    <>
      <button
        type="button"
        ref={scrim}
        className="tray-scrim"
        tabIndex={-1}
        aria-label="Close threads"
        onClick={() => dispatch({ type: "sheet", open: false })}
      />
      <section
        ref={el}
        className="tray"
        aria-label="Message"
        tabIndex={-1}
        data-shape={shape}
        data-off={screen === null || undefined}
        inert={screen === null}
        onClickCapture={(e) => {
          const t = performance.now();
          const s = stray.current;
          const inBase = base.current?.contains(e.target as Node) ?? false;
          const near =
            s !== null &&
            t < s.until &&
            inBase &&
            (s.at === null || Math.hypot(e.clientX - s.at.x, e.clientY - s.at.y) < STRAY_PX);
          // A click made by a key (Enter on a button) has no place: it is always meant.
          const byPointer = e.detail > 0 || coarsePointer();
          if (t < noClickUntil.current || (near && byPointer)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <div ref={base} className="tray-base" inert={state.sheet}>
          <ComposePanel
            ref={compose}
            on={shape === "compose"}
            threadsInTray={props.threadsInTray}
            onSent={(hadFocus) => {
              refocus.current = hadFocus;
            }}
          />
          <StatusPanel ref={status} on={shape === "status"} threadsInTray={props.threadsInTray} />
          <ActionsPanel
            ref={actions}
            on={shape === "actions"}
            answer={selected}
            onReport={() => {
              setReporting(state.selected);
              dispatch({ type: "picked" });
            }}
          />
          <ModelsPanel ref={models} on={shape === "models"} answer={selected} />
        </div>
        <ThreadsSheet
          ref={sheet}
          listRef={list}
          inTray={props.threadsInTray}
          open={state.sheet}
          threads={props.threads}
        />
        <span ref={probe} className="tray-probe" aria-hidden="true" />
      </section>
      <div ref={fly} className="tray-fly" aria-hidden="true" />
      {reporting && reported && (
        <ReportDialog
          runId={reporting}
          question={reported.question}
          answer={reported.text}
          onClose={() => setReporting(null)}
        />
      )}
    </>
  );
}
