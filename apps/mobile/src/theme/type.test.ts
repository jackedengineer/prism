import { textStyle } from "./type";

it("uses the font file for the role's weight", () => {
  expect(textStyle("body", 1)).toMatchObject({
    fontFamily: "Figtree_400Regular",
    fontSize: 17,
    lineHeight: 26,
  });
  expect(textStyle("lead", 1).fontFamily).toBe("Figtree_600SemiBold");
  expect(textStyle("code", 1).fontFamily).toBe("GeistMono_400Regular");
});

it("sets the greeting in the display face", () => {
  expect(textStyle("display", 1)).toMatchObject({
    fontFamily: "BricolageGrotesque_600SemiBold",
    fontSize: 34,
    lineHeight: 36,
  });
});

it("grows 'full' roles with the text size setting exactly", () => {
  expect(textStyle("body", 2)).toMatchObject({ fontSize: 34, lineHeight: 52 });
});

it("grows 'half' roles half as fast, so headings don't crowd out the answer", () => {
  expect(textStyle("lead", 2)).toMatchObject({ fontSize: 30, lineHeight: 39 });
});

it("shrinks with a smaller setting, half roles by half", () => {
  expect(textStyle("lead", 0.8)).toMatchObject({ fontSize: 20 * 0.9 });
  expect(textStyle("body", 0.8).fontSize).toBeCloseTo(17 * 0.8);
});
