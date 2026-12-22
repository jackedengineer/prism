import { describe, expect, it } from "vitest";
import {
  countWords,
  sheetRelease,
  statusLabel,
  TRAY_AT_REST,
  type TrayEvent,
  type TrayState,
  trayReducer,
  trayShape,
} from "./tray";

const after = (...events: TrayEvent[]): TrayState => events.reduce(trayReducer, TRAY_AT_REST);

describe("the tray's shape", () => {
  it("rests as the composer", () => {
    expect(trayShape(TRAY_AT_REST)).toBe("compose");
  });

  it("is the status pill while an answer is being written, whatever was open", () => {
    const s = after({ type: "select", runId: "r1" }, { type: "answering", on: true });
    expect(trayShape(s)).toBe("status");
    expect(s.selected).toBeNull();
  });

  it("returns to the composer when the answer ends", () => {
    const s = after({ type: "answering", on: true }, { type: "answering", on: false });
    expect(trayShape(s)).toBe("compose");
  });
});

describe("an answer's actions", () => {
  it("open for the answer that was tapped", () => {
    const s = after({ type: "select", runId: "r1" });
    expect(trayShape(s)).toBe("actions");
    expect(s.selected).toBe("r1");
  });

  it("move to another answer without closing", () => {
    const s = after({ type: "select", runId: "r1" }, { type: "select", runId: "r2" });
    expect(trayShape(s)).toBe("actions");
    expect(s.selected).toBe("r2");
  });

  it("close when the same answer is tapped again", () => {
    expect(after({ type: "select", runId: "r1" }, { type: "select", runId: "r1" })).toEqual(
      TRAY_AT_REST,
    );
  });

  it("don't open while an answer is being written", () => {
    const s = after({ type: "answering", on: true }, { type: "select", runId: "r1" });
    expect(s.selected).toBeNull();
    expect(trayShape(s)).toBe("status");
  });
});

describe("the model list", () => {
  it("opens from the composer for the next message", () => {
    const s = after({ type: "models" });
    expect(trayShape(s)).toBe("models");
    expect(s.modelsFor).toBe("next");
  });

  it("opens from an answer's actions to answer it again, and keeps the answer", () => {
    const s = after({ type: "select", runId: "r1" }, { type: "retry" });
    expect(trayShape(s)).toBe("models");
    expect(s).toMatchObject({ modelsFor: "retry", selected: "r1" });
  });

  it("ignores Try another model when no answer is selected", () => {
    expect(after({ type: "retry" })).toEqual(TRAY_AT_REST);
  });

  it("closes back to the actions it came from", () => {
    const s = after({ type: "select", runId: "r1" }, { type: "retry" }, { type: "close" });
    expect(trayShape(s)).toBe("actions");
    expect(s.selected).toBe("r1");
  });

  it("closes to the composer when it came from there", () => {
    expect(after({ type: "models" }, { type: "close" })).toEqual(TRAY_AT_REST);
  });

  it("rests once a model is picked, whichever way it was opened", () => {
    expect(after({ type: "models" }, { type: "picked" })).toEqual(TRAY_AT_REST);
    expect(after({ type: "select", runId: "r1" }, { type: "retry" }, { type: "picked" })).toEqual(
      TRAY_AT_REST,
    );
  });

  it("doesn't open while an answer is being written", () => {
    expect(trayShape(after({ type: "answering", on: true }, { type: "models" }))).toBe("status");
  });
});

describe("the threads sheet", () => {
  it("opens over the composer and puts away whatever was open", () => {
    const s = after({ type: "select", runId: "r1" }, { type: "sheet", open: true });
    expect(s).toMatchObject({ sheet: true, panel: "compose", selected: null });
  });

  it("can open while an answer is being written, and the pill is there when it closes", () => {
    const s = after({ type: "answering", on: true }, { type: "sheet", open: true });
    expect(s.sheet).toBe(true);
    expect(trayShape(trayReducer(s, { type: "sheet", open: false }))).toBe("status");
  });

  it("stays open when an answer starts or ends behind it", () => {
    const s = after({ type: "sheet", open: true }, { type: "answering", on: true });
    expect(s.sheet).toBe(true);
  });
});

describe("Back (Escape, Android's back button)", () => {
  it("closes the sheet first", () => {
    const s = after({ type: "sheet", open: true }, { type: "back" });
    expect(s.sheet).toBe(false);
  });

  it("then steps out of the open panel, one level at a time", () => {
    const open = after({ type: "select", runId: "r1" }, { type: "retry" });
    const once = trayReducer(open, { type: "back" });
    expect(trayShape(once)).toBe("actions");
    expect(trayReducer(once, { type: "back" })).toEqual(TRAY_AT_REST);
  });

  it("returns the same state when there is nothing to close, so the app can leave the screen", () => {
    expect(trayReducer(TRAY_AT_REST, { type: "back" })).toBe(TRAY_AT_REST);
    const answering = after({ type: "answering", on: true });
    expect(trayReducer(answering, { type: "back" })).toBe(answering);
  });
});

describe("leaving the thread", () => {
  it("puts everything away, the sheet too", () => {
    const s = after({ type: "select", runId: "r1" }, { type: "sheet", open: true });
    expect(trayReducer(s, { type: "left" })).toEqual(TRAY_AT_REST);
  });

  it("keeps knowing an answer is being written", () => {
    const s = after({ type: "answering", on: true }, { type: "left" });
    expect(s.answering).toBe(true);
  });
});

describe("unchanged state", () => {
  it("is returned as the same object, so nothing redraws", () => {
    const answering = after({ type: "answering", on: true });
    expect(trayReducer(answering, { type: "answering", on: true })).toBe(answering);
    expect(trayReducer(TRAY_AT_REST, { type: "close" })).toBe(TRAY_AT_REST);
    expect(trayReducer(TRAY_AT_REST, { type: "sheet", open: false })).toBe(TRAY_AT_REST);
  });
});

describe("the status pill's words", () => {
  it("names the model while it thinks", () => {
    expect(statusLabel({ model: "Opus", phase: "thinking", words: 0 })).toBe("Opus is thinking");
    expect(statusLabel({ model: "Opus", phase: "starting", words: 0 })).toBe("Opus is thinking");
  });

  it("counts words once text arrives", () => {
    expect(statusLabel({ model: "Opus", phase: "writing", words: 35 })).toBe("Writing · 35 words");
    expect(statusLabel({ model: "Opus", phase: "writing", words: 1 })).toBe("Writing · 1 word");
    expect(statusLabel({ model: "Opus", phase: "writing", words: 1204 })).toBe(
      "Writing · 1,204 words",
    );
  });

  it("says a message that hasn't left this device is waiting", () => {
    expect(statusLabel({ model: "Opus", phase: "unsent", words: 0 })).toBe("Waiting to send");
  });
});

describe("countWords", () => {
  it("counts runs of non-space characters", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   ")).toBe(0);
    expect(countWords("one")).toBe(1);
    expect(countWords("  one   two\nthree\t")).toBe(3);
  });

  it("counts text without spaces between words as one", () => {
    expect(countWords("日本語のテキスト")).toBe(1);
  });
});

describe("letting go of the threads sheet", () => {
  const rule = { flick: 0.4, settle: 0.25 };

  it("a flick up opens it and a flick down closes it, wherever it was", () => {
    expect(sheetRelease({ wasOpen: false, progress: 0.05, velocity: -0.5, ...rule })).toBe(true);
    expect(sheetRelease({ wasOpen: true, progress: 0.95, velocity: 0.5, ...rule })).toBe(false);
  });

  it("without a flick, a quarter of the way decides", () => {
    expect(sheetRelease({ wasOpen: false, progress: 0.3, velocity: 0, ...rule })).toBe(true);
    expect(sheetRelease({ wasOpen: false, progress: 0.2, velocity: 0, ...rule })).toBe(false);
    expect(sheetRelease({ wasOpen: true, progress: 0.7, velocity: 0, ...rule })).toBe(false);
    expect(sheetRelease({ wasOpen: true, progress: 0.8, velocity: 0, ...rule })).toBe(true);
  });

  it("a slow drag is not a flick", () => {
    expect(sheetRelease({ wasOpen: false, progress: 0.1, velocity: -0.3, ...rule })).toBe(false);
  });
});
