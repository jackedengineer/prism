import { sheetRelease, type TrayShape } from "@prism/client";
import { motion as tokens, tray } from "@prism/tokens";
import {
  BOX_KEYS,
  type Box,
  clipPath,
  islandBox,
  mix,
  pillBox,
  type Stage,
  sheetBox,
} from "./shape";
import { advance, makeSpring, rubber, type Spring, tune } from "./spring";

export interface TrayParts {
  /** The reading column: the tray is measured against it. */
  stage: HTMLElement;
  /** What is behind the tray; it steps back when the threads sheet opens. */
  page: HTMLElement;
  /** The tray: one full-size element, shown through a clip-path. */
  tray: HTMLElement;
  /** The island's panels. */
  base: HTMLElement;
  sheet: HTMLElement;
  scrim: HTMLElement;
  /** Zero-size, padded by the home indicator's inset, so it can be measured. */
  probe: HTMLElement;
  panels: Record<TrayShape, HTMLElement>;
}

export interface TrayMotionOptions {
  /** Reduced motion: shapes snap and fades stay. */
  reduced: () => boolean;
  /** The phone layout, where the page steps back behind the sheet. */
  narrow: () => boolean;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round1 = (n: number) => Math.round(n * 10) / 10;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** How far the sheet stretches when pulled past open, and gives when pushed down at rest. */
const STRETCH = 44;
const GIVE = 16;
/** The island's controls are gone by this much of the way open; the sheet's arrive after. */
const HANDOVER = 0.12;

/**
 * Moves the tray (ADR 0005). Five springs describe the island (top, sides, bottom, two corner
 * radii) and one number says how far it has opened into the threads sheet. Everything tied to
 * the sheet (the page stepping back, the dimming, which contents show) is derived from that
 * one number, so nothing can drift out of step with a finger.
 *
 * It writes styles straight to the elements; React never renders a frame of this.
 */
export class TrayMotion {
  private stageSize: Stage = { W: 0, H: 0, safe: 0 };
  private readonly box: Record<(typeof BOX_KEYS)[number], Spring> = {
    T: makeSpring(0, 0.05),
    S: makeSpring(tray.edge, 0.05),
    B: makeSpring(tray.edge, 0.05),
    RT: makeSpring(28, 0.05),
    RB: makeSpring(28, 0.05),
  };
  /** 0: the island. 1: the threads sheet. */
  private readonly open = makeSpring(0, 0.0004);
  private shape: TrayShape = "compose";
  private sheetOpen = false;
  private frame = 0;
  private last = 0;
  private dead = false;
  /** The shape doesn't travel (reduced motion, or a keyboard action). */
  private flat = false;
  private dragging = false;
  /** Caught mid-flight by a press that may become a drag. */
  private held = false;
  private grab: { from: number; travel: number } | null = null;
  private readonly watch: ResizeObserver;

  constructor(
    private readonly parts: TrayParts,
    private readonly opts: TrayMotionOptions,
  ) {
    this.watch = new ResizeObserver(() => this.measure());
    this.watch.observe(parts.stage);
    for (const panel of Object.values(parts.panels)) this.watch.observe(panel);
    this.measure();
  }

  destroy(): void {
    this.dead = true;
    this.watch.disconnect();
    cancelAnimationFrame(this.frame);
    const { page, tray: el, base, sheet, scrim, stage } = this.parts;
    for (const part of [page, el, base, sheet, scrim]) part.removeAttribute("style");
    stage.style.removeProperty("--tray-height");
    stage.style.removeProperty("--tray-lift");
    stage.style.removeProperty("--tray-rise");
  }

  /** 0 closed, 1 open, and beyond either while a finger pulls past the end. */
  get progress(): number {
    return this.open.x;
  }

  /** The sheet is open, opening, or part of the way under a finger. */
  get sheetShowing(): boolean {
    return this.sheetOpen || this.open.x > 0.02;
  }

  setShape(shape: TrayShape, how: { instant?: boolean } = {}): void {
    this.shape = shape;
    this.retarget(how.instant ? "snap" : "shape");
  }

  setSheet(open: boolean, how: { velocity?: number; instant?: boolean } = {}): void {
    if (this.dead) return;
    const was = this.sheetOpen;
    const settled = this.open.rest && this.open.x === (open ? 1 : 0);
    if (was === open && (settled || !this.open.rest) && how.velocity === undefined) return;
    this.sheetOpen = open;
    this.flat = how.instant === true || this.opts.reduced();
    this.held = false;
    this.open.to = open ? 1 : 0;
    const feel = open ? tokens.spring.sheetOpen : tokens.spring.sheetClose;
    tune(this.open, this.flat ? 0.3 : feel.duration, this.flat ? 0 : feel.bounce);
    this.open.v = Math.max(-14, Math.min(14, how.velocity ?? 0));
    this.open.rest = false;
    if (open !== was && this.opts.reduced()) this.dissolve();
    this.kick();
  }

  /** A press landed while the sheet was moving: it waits under the finger. */
  hold(): void {
    if (!this.open.rest && Math.abs(this.open.x - this.open.to) > 0.03) this.held = true;
  }

  /** The press ended without becoming a drag. */
  letGo(): void {
    if (this.held && !this.dragging) {
      this.held = false;
      this.kick();
    }
  }

  dragStart(): void {
    this.held = false;
    this.dragging = true;
    this.grab = { from: this.open.x, travel: this.travel() };
    this.open.v = 0;
    this.open.rest = true;
  }

  /** `dy` is how far the finger is from where the drag began; the sheet follows it 1:1. */
  dragMove(dy: number): void {
    if (!this.grab) return;
    this.open.x = this.grab.from - dy / this.grab.travel;
    this.paint();
  }

  /** Lets go. Returns whether the sheet will end up open. */
  dragEnd(end: { vy: number; cancelled: boolean }): boolean {
    const grab = this.grab;
    if (!grab) return this.sheetOpen;
    this.grab = null;
    this.dragging = false;
    const wasOpen = grab.from > 0.5;
    const open = end.cancelled
      ? wasOpen
      : sheetRelease({
          wasOpen,
          progress: this.open.x,
          velocity: end.vy,
          flick: tokens.gesture.flickVelocity,
          settle: tokens.gesture.settleFraction,
        });
    this.setSheet(open, { velocity: end.cancelled ? 0 : (-end.vy * 1000) / grab.travel });
    return open;
  }

  /** The stage or a panel changed size. */
  measure(): void {
    if (this.dead) return;
    const { stage, probe } = this.parts;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    const safe = Number.parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    const s = this.stageSize;
    const resized = W !== s.W || H !== s.H || safe !== s.safe;
    this.stageSize = { W, H, safe };
    if (resized) {
      this.retarget("snap"); // the window changed: nothing to animate from
      return;
    }
    const want = this.target();
    if (BOX_KEYS.some((k) => Math.abs(want[k] - this.box[k].to) > 0.5)) this.retarget("resize");
  }

  /** Where the island should be for the shape it has now. */
  private target(): Box {
    const panel = this.parts.panels[this.shape];
    return this.shape === "status"
      ? pillBox(this.stageSize, panel.offsetWidth)
      : islandBox(this.stageSize, panel.offsetHeight);
  }

  private travel(): number {
    return Math.max(1, this.box.T.to - tray.peek);
  }

  private retarget(why: "shape" | "resize" | "snap"): void {
    if (!this.stageSize.W) return;
    const want = this.target();
    const snap = why === "snap" || this.opts.reduced();
    const feel = why === "resize" ? tokens.spring.trayResize : tokens.spring.tray;
    for (const k of BOX_KEYS) {
      const s = this.box[k];
      s.to = want[k];
      if (snap) {
        s.x = want[k];
        s.v = 0;
        s.rest = true;
      } else if (s.x !== s.to || s.v !== 0) {
        tune(s, feel.duration, feel.bounce);
        s.rest = false;
      }
    }
    // For what sits just above the tray (the Latest button): where it will be, not where it is.
    const height = this.stageSize.H - want.T;
    const { style } = this.parts.stage;
    style.setProperty("--tray-height", `${Math.round(height)}px`);
    // How far the tray has grown past one row, whatever it is showing: on a wide window, what
    // is in the middle of the room above it stays in the middle of what room is left.
    const oneRow = tray.row + tray.edge + this.stageSize.safe;
    const grown = `${Math.max(0, Math.round(height - oneRow))}px`;
    style.setProperty("--tray-rise", grown);
    // And how far the message box has: what rests on the tray rises with it.
    if (this.shape === "compose") style.setProperty("--tray-lift", grown);
    if (snap) this.paint();
    else this.kick();
  }

  private kick(): void {
    if (this.frame || this.dead) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.step);
  }

  private readonly step = (now: number): void => {
    this.frame = 0;
    if (this.dead) return;
    const dt = this.last ? Math.min(0.034, Math.max(0, (now - this.last) / 1000)) : 1 / 60;
    this.last = now;
    let moving = false;
    for (const k of BOX_KEYS) {
      const s = this.box[k];
      if (s.rest) continue;
      advance(s, dt);
      moving ||= !s.rest;
    }
    if (!this.open.rest && !this.held && !this.dragging) {
      advance(this.open, dt);
      moving ||= !this.open.rest;
    }
    this.paint();
    if (moving) this.frame = requestAnimationFrame(this.step);
    else this.last = 0;
  };

  private paint(): void {
    const stage = this.stageSize;
    if (!stage.W) return;
    const { page, tray: el, base, sheet, scrim } = this.parts;
    const p = this.open.x;
    // Reduced motion: the shape is already where it is going, and only the fades run.
    const g = this.dragging || !this.flat ? p : this.open.to;
    const e = clamp01(g);
    const island: Box = {
      T: this.box.T.x,
      S: this.box.S.x,
      B: this.box.B.x,
      RT: this.box.RT.x,
      RB: this.box.RB.x,
    };
    const box = mix(island, sheetBox(stage), e);
    const travel = this.travel();
    let shift = 0;
    if (g > 1)
      box.T -= rubber((g - 1) * travel, STRETCH); // pulled past open: it stretches, then resists
    else if (g < 0) shift = rubber(-g * travel, GIVE); // pushed down at rest: it gives a little
    el.style.clipPath = clipPath(box);
    el.style.transform = shift ? `translateY(${round1(shift)}px)` : "";

    const o = clamp01(p);
    // The island's controls are gone before the sheet's content arrives: never both at once.
    if (this.flat && !this.dragging) {
      base.style.opacity = this.sheetOpen ? "0" : o > 0 ? String(round3(1 - o)) : "";
      base.style.visibility = this.sheetOpen ? "hidden" : "";
      sheet.style.opacity = this.sheetOpen ? String(round3(o)) : "0";
      sheet.style.visibility = this.sheetOpen ? "visible" : "hidden";
    } else {
      base.style.opacity = o > 0 ? String(round3(clamp01(1 - o / HANDOVER))) : "";
      base.style.visibility = o >= HANDOVER ? "hidden" : "";
      sheet.style.opacity = String(round3(clamp01((o - HANDOVER) / 0.3)));
      sheet.style.visibility = this.sheetOpen || o > HANDOVER ? "visible" : "hidden";
    }
    sheet.style.transform = `translateY(${round1(box.T - tray.peek)}px)`;
    scrim.style.opacity = String(round3(o));
    scrim.style.visibility = o > 0 ? "visible" : "hidden";
    scrim.style.pointerEvents = this.sheetOpen ? "auto" : "";

    if (e > 0 && this.opts.narrow()) {
      const { pageShift, pageScale, pageRadius } = tokens.sheet;
      const scale = 1 - (1 - pageScale) * e;
      page.style.transform = `translateY(${round1(pageShift * e)}px) scale(${scale.toFixed(4)})`;
      page.style.clipPath = `inset(0 round ${round1(pageRadius * e)}px)`;
    } else {
      page.style.transform = "";
      page.style.clipPath = "";
    }
  }

  /** Reduced motion: the shape can't travel, so the tray fades into its new shape. */
  private dissolve(): void {
    const el = this.parts.tray;
    for (const a of el.getAnimations()) if (a.id === "tray-dissolve") a.cancel();
    const a = el.animate([{ opacity: 0.2 }, { opacity: 1 }], {
      duration: tokens.duration.panel,
      easing: `cubic-bezier(${tokens.easing.out.join(", ")})`,
    });
    a.id = "tray-dissolve";
  }
}
