import { motion } from "@prism/tokens";

export interface DragHandlers {
  /** Whether a press here may become a drag. */
  canStart?: (e: PointerEvent) => boolean;
  onStart?: () => void;
  /** Distance from where the drag began, in px. */
  onMove?: (dy: number) => void;
  /** `vy` is the finger's speed over its last 100 ms, px per ms, downward positive. */
  onEnd?: (end: { vy: number; cancelled: boolean }) => void;
}

/**
 * A vertical drag that starts on `el`. It begins only once the pointer has moved a few pixels,
 * mostly up or down, so taps and sideways swipes are left alone. After the press the pointer
 * is followed wherever it goes: a quick mouse can be outside the element before its first
 * move is reported. A second finger is ignored.
 */
export function verticalDrag(el: HTMLElement, h: DragHandlers): () => void {
  let id: number | null = null;
  let startX = 0;
  let startY = 0;
  let live = false;
  let samples: { t: number; y: number }[] = [];

  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!live) {
      if (Math.hypot(dx, dy) < motion.gesture.startDistance) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        release(); // sideways: not ours
        return;
      }
      live = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone; the drag ends on its own.
      }
      h.onStart?.();
    }
    samples.push({ t: e.timeStamp, y: e.clientY });
    if (samples.length > 12) samples.shift();
    h.onMove?.(dy);
  };

  const end = (e: PointerEvent, cancelled: boolean) => {
    if (e.pointerId !== id) return;
    release();
    if (!live) return;
    live = false;
    const recent = samples.filter((s) => e.timeStamp - s.t <= 100);
    const from = recent[0] ?? samples[samples.length - 1];
    const dt = from ? Math.max(1, e.timeStamp - from.t) : 1;
    h.onEnd?.({ vy: from ? (e.clientY - from.y) / dt : 0, cancelled });
  };
  const up = (e: PointerEvent) => end(e, false);
  const cancel = (e: PointerEvent) => end(e, true);

  /** Stops following the pointer. */
  function release() {
    id = null;
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", cancel, true);
  }

  const down = (e: PointerEvent) => {
    if (id !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (h.canStart && !h.canStart(e)) return;
    id = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    live = false;
    samples = [{ t: e.timeStamp, y: startY }];
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
  };

  el.addEventListener("pointerdown", down);
  return () => {
    el.removeEventListener("pointerdown", down);
    release();
  };
}
