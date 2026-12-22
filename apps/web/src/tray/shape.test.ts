import { describe, expect, it } from "vitest";
import { clipPath, islandBox, mix, pillBox, sheetBox } from "./shape";

const phone = { W: 390, H: 780, safe: 0 };
const desktop = { W: 1280, H: 720, safe: 0 };

describe("the tray as an island", () => {
  it("sits 10 from the sides and the foot, as tall as its panel", () => {
    expect(islandBox(phone, 56)).toEqual({ T: 714, S: 10, B: 10, RT: 28, RB: 28 });
  });

  it("is never shorter than its resting row", () => {
    expect(islandBox(phone, 20).T).toBe(714);
  });

  it("clears the home indicator", () => {
    expect(islandBox({ ...phone, safe: 34 }, 56)).toMatchObject({ T: 680, B: 44 });
  });

  it("stops growing below the top of the screen, however tall its panel", () => {
    expect(islandBox(phone, 5_000).T).toBe(56);
  });

  it("is at most 720 wide and centred on a wide screen", () => {
    expect(islandBox(desktop, 56).S).toBe(280);
  });
});

describe("the tray as a pill", () => {
  it("is as wide as its words, centred, a little above the foot", () => {
    expect(pillBox(phone, 226)).toEqual({ T: 718, S: 82, B: 14, RT: 24, RB: 24 });
  });

  it("is never wider than the island", () => {
    expect(pillBox(phone, 900).S).toBe(10);
  });
});

describe("the tray as the threads sheet", () => {
  it("fills the screen below a strip of the page, square at the foot", () => {
    expect(sheetBox(phone)).toEqual({ T: 56, S: 0, B: 0, RT: 30, RB: 0 });
  });

  it("keeps the island's width on a wide screen", () => {
    expect(sheetBox(desktop).S).toBe(280);
  });
});

describe("between two shapes", () => {
  it("is the first at 0, the second at 1, and half way at 0.5", () => {
    const a = islandBox(phone, 56);
    const b = sheetBox(phone);
    expect(mix(a, b, 0)).toEqual(a);
    expect(mix(a, b, 1)).toEqual(b);
    expect(mix(a, b, 0.5)).toEqual({ T: 385, S: 5, B: 5, RT: 29, RB: 14 });
  });
});

describe("clipPath", () => {
  it("writes the box as an inset with rounded corners, to a tenth of a pixel", () => {
    expect(clipPath({ T: 714.04, S: 10, B: 10, RT: 28, RB: 28 })).toBe(
      "inset(714px 10px 10px 10px round 28px 28px 28px 28px)",
    );
    expect(clipPath({ T: 56.26, S: 0, B: 0, RT: 30, RB: 0 })).toBe(
      "inset(56.3px 0px 0px 0px round 30px 30px 0px 0px)",
    );
  });
});
