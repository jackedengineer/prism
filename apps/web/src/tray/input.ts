/**
 * Whether the last thing a person did was press a key or use a pointer. What a key opens
 * appears at once; what a finger or mouse opens may travel (notes: keyboard actions never
 * animate).
 */
let last: "keyboard" | "pointer" = "pointer";
let point: { x: number; y: number } | null = null;
let watching = false;

function watch(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Shift" && e.key !== "Control" && e.key !== "Alt" && e.key !== "Meta") {
        last = "keyboard";
      }
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    (e) => {
      last = "pointer";
      point = { x: e.clientX, y: e.clientY };
    },
    true,
  );
}

export function lastInput(): "keyboard" | "pointer" {
  watch();
  return last;
}

/** Where the last press landed, if the last input was a press. */
export function lastPress(): { x: number; y: number } | null {
  watch();
  return last === "pointer" ? point : null;
}

export const startWatchingInput = watch;

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function coarsePointer(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}
