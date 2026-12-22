import { rowTime } from "./row-time";

const now = new Date(2026, 11, 22, 15, 0).getTime(); // Tuesday 22 Dec 2026, 15:00 local

it("shows the time for today", () => {
  expect(rowTime(new Date(2026, 11, 22, 9, 40).getTime(), now, "en-GB")).toBe("09:40");
});

it("shows the weekday within the last week", () => {
  expect(rowTime(new Date(2026, 11, 20, 9, 0).getTime(), now, "en-GB")).toBe("Sun");
});

it("shows the date for anything older", () => {
  expect(rowTime(new Date(2026, 10, 2, 9, 0).getTime(), now, "en-GB")).toBe("2 Nov");
});
