import { describe, expect, it } from "vitest";
import { type DraftBox, draftReducer, emptyBox } from "./draft";

const typed = (box: DraftBox, text: string) => draftReducer(box, { type: "typed", text });
const read = (box: DraftBox, key: string, text: string) =>
  draftReducer(box, { type: "read", key, text });

describe("the message box's text for one thread", () => {
  it("fills an untouched box with the saved draft the first time it is read", () => {
    const box = read(emptyBox("t1"), "t1", "half a thought");
    expect(box.text).toBe("half a thought");
  });

  it("keeps what was typed before the saved draft had been read", () => {
    const box = read(typed(emptyBox("t1"), "typed while loading"), "t1", "");
    expect(box.text).toBe("typed while loading");
  });

  it("keeps it even when that first read comes after the text was saved", () => {
    // The thread was slow to load: typing, a second's pause and the save all came first.
    let box = typed(emptyBox("t1"), "Once more");
    box = draftReducer(box, { type: "saved" });
    box = read(box, "t1", "");
    expect(box.text).toBe("Once more");
    // And an older draft read late doesn't replace it either.
    expect(read(box, "t1", "an older draft").text).toBe("Once more");
  });

  it("ignores a draft read for another thread", () => {
    const box = read(emptyBox("t2"), "t1", "belongs to the first thread");
    expect(box).toEqual(emptyBox("t2"));
  });

  it("starts empty and untouched when another thread is opened", () => {
    const first = typed(emptyBox("t1"), "for the first thread");
    const second = draftReducer(first, { type: "opened", key: "t2" });
    expect(second).toEqual(emptyBox("t2"));
    expect(read(second, "t2", "the second thread's own").text).toBe("the second thread's own");
  });

  it("is the same box when the thread it shows is opened again", () => {
    const box = typed(emptyBox("t1"), "still here");
    expect(draftReducer(box, { type: "opened", key: "t1" })).toBe(box);
  });

  it("takes a draft that arrives later only while the box is empty and saved", () => {
    const loaded = read(emptyBox("t1"), "t1", "");
    // A withdrawn message comes back as a draft.
    expect(read(loaded, "t1", "withdrawn").text).toBe("withdrawn");
    // Not over something being typed.
    expect(read(typed(loaded, "new words"), "t1", "withdrawn").text).toBe("new words");
    // Nor into a box emptied a moment ago, before that is saved.
    expect(read(typed(loaded, ""), "t1", "withdrawn").text).toBe("");
  });

  it("is empty after sending, and can take a withdrawn message back", () => {
    let box = typed(read(emptyBox("t1"), "t1", ""), "sent words");
    box = draftReducer(box, { type: "sent" });
    expect(box.text).toBe("");
    expect(box.unsaved).toBe(false);
    expect(read(box, "t1", "sent words").text).toBe("sent words");
  });

  it("returns the same box when nothing changed, so nothing redraws", () => {
    const box = read(emptyBox("t1"), "t1", "kept");
    expect(read(box, "t1", "kept")).toBe(box);
    expect(draftReducer(box, { type: "saved" })).toBe(box);
  });
});
