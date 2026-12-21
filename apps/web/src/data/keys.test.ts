import { describe, expect, it } from "vitest";
import { type KeyInput, threadKey } from "./keys";

const base: KeyInput = {
  key: "",
  mod: false,
  shift: false,
  alt: false,
  inField: false,
  hasTextSelection: false,
  selected: null,
  count: 4,
  answering: false,
};
const press = (over: Partial<KeyInput>) => threadKey({ ...base, ...over });

describe("threadKey", () => {
  it("moves between messages with J and K once one is selected, staying in range", () => {
    expect(press({ key: "j" })).toBeNull();
    expect(press({ key: "j", selected: 1 })).toEqual({ type: "select", index: 2 });
    expect(press({ key: "j", selected: 3 })).toEqual({ type: "select", index: 3 });
    expect(press({ key: "k", selected: 0 })).toEqual({ type: "select", index: 0 });
    expect(press({ key: "K", shift: true, selected: 2 })).toBeNull();
  });

  it("copies the selected message with C", () => {
    expect(press({ key: "c", selected: 2 })).toEqual({ type: "copy" });
    expect(press({ key: "c" })).toBeNull();
    expect(press({ key: "c", selected: 2, mod: true })).toBeNull(); // the browser's own copy
  });

  it("never takes letters while the person is typing", () => {
    expect(press({ key: "j", selected: 1, inField: true })).toBeNull();
    expect(press({ key: "c", selected: 1, inField: true })).toBeNull();
  });

  it("stops a running answer with Cmd+. from anywhere, the composer included", () => {
    expect(press({ key: ".", mod: true, answering: true, inField: true })).toEqual({
      type: "stop",
    });
    expect(press({ key: ".", mod: true })).toBeNull();
  });

  it("takes one step back with Esc: selected words, then the answer, then select the last", () => {
    expect(press({ key: "Escape", hasTextSelection: true, answering: true })).toEqual({
      type: "clearTextSelection",
    });
    expect(press({ key: "Escape", answering: true })).toEqual({ type: "stop" });
    expect(press({ key: "Escape" })).toEqual({ type: "select", index: 3 });
    expect(press({ key: "Escape", count: 0 })).toBeNull();
  });

  it("leaves Esc in the composer alone unless an answer is running", () => {
    expect(press({ key: "Escape", inField: true })).toBeNull();
    expect(press({ key: "Escape", inField: true, answering: true })).toEqual({ type: "stop" });
  });
});
