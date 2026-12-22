import { motion } from "@prism/tokens";
import { prefersReducedMotion } from "./input";
import { springEasing } from "./spring";

const OUT = `cubic-bezier(${motion.easing.out.join(", ")})`;
/** A flight only belongs to a bubble that shows up this soon after the words left. */
const CLAIM_MS = 1_500;

function sendSpring(): { easing: string; ms: number } {
  const { duration, bounce } = motion.spring.send;
  const s = springEasing(duration, bounce);
  // Browsers without linear() (before 2023) get a plain curve of the same length.
  return CSS.supports("animation-timing-function", s.easing)
    ? s
    : { easing: "cubic-bezier(0.32, 0.72, 0, 1)", ms: Math.round(duration * 1000) };
}

/**
 * Things in flight between the tray and the page (ADR 0005): the words you typed travelling
 * to their place as your message, and a suggestion dropping into the composer. Each is a
 * stand-in element on its own layer, moved with transform and opacity only, and removed
 * however it ends.
 */
export class Flights {
  private layer: HTMLElement | null = null;
  private pending: { text: string; x: number; y: number; at: number } | null = null;
  private readonly running = new Set<Animation>();

  attach(layer: HTMLElement | null): void {
    if (!layer) this.cut();
    this.layer = layer;
  }

  /** Ends everything in the air at once, leaving each thing where it belongs. */
  cut(): void {
    for (const a of [...this.running]) a.cancel();
    this.pending = null;
  }

  /** The words in `field` are about to be sent. Remembers where they were. */
  depart(text: string, field: HTMLElement): void {
    const r = field.getBoundingClientRect();
    const cs = getComputedStyle(field);
    this.pending = {
      text: text.trim(),
      x: r.left + Number.parseFloat(cs.paddingLeft),
      y: r.top + Number.parseFloat(cs.paddingTop) - field.scrollTop,
      at: performance.now(),
    };
  }

  /** The send didn't happen after all. */
  stay(): void {
    this.pending = null;
  }

  /**
   * The message's bubble is on the page. If these are the words that just left the composer,
   * they travel to it; otherwise it simply fades in.
   */
  land(bubble: HTMLElement, text: string): void {
    const from = this.pending;
    this.pending = null;
    const layer = this.layer;
    const claimed =
      from !== null && from.text === text.trim() && performance.now() - from.at < CLAIM_MS;
    if (!claimed || !layer || prefersReducedMotion()) {
      if (claimed) this.play(bubble, [{ opacity: 0 }, { opacity: 1 }], motion.duration.word);
      return;
    }
    const home = layer.getBoundingClientRect();
    const b = bubble.getBoundingClientRect();
    const cs = getComputedStyle(bubble);
    const padX = Number.parseFloat(cs.paddingLeft);
    const padY = Number.parseFloat(cs.paddingTop);

    const flyer = document.createElement("div");
    flyer.className = "bubble flyer";
    flyer.setAttribute("aria-hidden", "true");
    Object.assign(flyer.style, {
      left: `${b.left - home.left}px`,
      top: `${b.top - home.top}px`,
      width: `${b.width}px`,
      height: `${b.height}px`,
    });
    const ground = document.createElement("span");
    ground.className = "flyer-ground";
    const landed = document.createElement("span");
    landed.className = "flyer-landed";
    landed.textContent = text;
    const leaving = document.createElement("span");
    leaving.className = "flyer-leaving";
    leaving.textContent = text;
    Object.assign(leaving.style, { left: `${padX}px`, right: `${padX}px`, top: `${padY}px` });
    flyer.append(ground, landed, leaving);
    layer.append(flyer);
    bubble.dataset.hold = "";

    const dx = from.x - (b.left + padX);
    const dy = from.y - (b.top + padY);
    const { easing, ms } = sendSpring();
    // The ground and the page's ink arrive as the tray's ink leaves: one message, changing sides.
    this.play(ground, [{ opacity: 0 }, { opacity: 1 }], 180);
    this.play(landed, [{ opacity: 0 }, { opacity: 1 }], 160);
    this.play(leaving, [{ opacity: 1 }, { opacity: 0 }], motion.duration.exit);
    this.play(
      flyer,
      [
        { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` },
        { transform: "translate(0, 0)" },
      ],
      ms,
      easing,
      () => {
        flyer.remove();
        delete bubble.dataset.hold;
      },
    );
  }

  /**
   * A suggestion's words drop into the composer. `chip` is what was pressed, `field` is
   * where the words now are.
   */
  drop(chip: HTMLElement, field: HTMLElement): void {
    const layer = this.layer;
    if (!layer || prefersReducedMotion()) {
      this.play(field, [{ opacity: 0 }, { opacity: 1 }], motion.duration.appear);
      return;
    }
    const words = chip.querySelector<HTMLElement>("[data-words]") ?? chip;
    const home = layer.getBoundingClientRect();
    const c = chip.getBoundingClientRect();
    const w = words.getBoundingClientRect();
    const f = field.getBoundingClientRect();
    const fs = getComputedStyle(field);
    const scale =
      Number.parseFloat(fs.fontSize) / (Number.parseFloat(getComputedStyle(words).fontSize) || 15);

    const ghost = document.createElement("div");
    ghost.className = `${chip.className} ghost`;
    ghost.setAttribute("aria-hidden", "true");
    Object.assign(ghost.style, {
      left: `${c.left - home.left}px`,
      top: `${c.top - home.top}px`,
      width: `${c.width}px`,
      height: `${c.height}px`,
      transformOrigin: `${(w.left - c.left).toFixed(1)}px ${(w.top - c.top).toFixed(1)}px`,
    });
    const ground = document.createElement("span");
    ground.className = "ghost-ground";
    const text = document.createElement("span");
    text.className = "ghost-words";
    text.textContent = words.textContent;
    ghost.append(ground, text);
    layer.append(ghost);

    const { easing, ms } = sendSpring();
    const dx = f.left + Number.parseFloat(fs.paddingLeft) - w.left;
    const dy = f.top + Number.parseFloat(fs.paddingTop) - w.top;
    const fade = (el: HTMLElement, hold: number, gone: number) =>
      this.play(
        el,
        [
          { opacity: 1 },
          { opacity: 1, offset: hold },
          { opacity: 0, offset: gone },
          { opacity: 0 },
        ],
        ms,
      );
    fade(ground, 0.3, 0.7);
    fade(text, 0.25, 0.55);
    this.play(field, [{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], ms);
    this.play(
      ghost,
      [
        { transform: "translate(0, 0) scale(1)" },
        {
          transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`,
        },
      ],
      ms,
      easing,
      () => ghost.remove(),
    );
  }

  /** A WAAPI animation that always cleans up, whether it finishes or is cut short. */
  private play(
    el: HTMLElement,
    frames: Keyframe[],
    duration: number,
    easing: string = OUT,
    after?: () => void,
  ): void {
    const a = el.animate(frames, { duration, easing, fill: "both" });
    this.running.add(a);
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      this.running.delete(a);
      a.cancel(); // drop the fill, so the element is itself again
      after?.();
    };
    a.onfinish = end;
    a.oncancel = end;
  }
}
