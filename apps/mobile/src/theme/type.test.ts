import { textStyle } from "./type";

it("uses the font file for the role's weight", () => {
  expect(textStyle("body", 1)).toMatchObject({
    fontFamily: "Commissioner_400Regular",
    fontSize: 17,
    lineHeight: 25,
  });
  expect(textStyle("lead", 1).fontFamily).toBe("Commissioner_600SemiBold");
  expect(textStyle("code", 1).fontFamily).toBe("SplineSansMono_400Regular");
});

it("grows 'full' roles with the text size setting exactly", () => {
  expect(textStyle("body", 2)).toMatchObject({ fontSize: 34, lineHeight: 50 });
});

it("grows 'half' roles half as fast, so headings don't crowd out the answer", () => {
  expect(textStyle("lead", 2)).toMatchObject({ fontSize: 34.5, lineHeight: 43.5 });
});

it("shrinks with a smaller setting, half roles by half", () => {
  expect(textStyle("lead", 0.8)).toMatchObject({ fontSize: 23 * 0.9 });
  expect(textStyle("body", 0.8).fontSize).toBeCloseTo(17 * 0.8);
});
