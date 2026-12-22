import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import { Markdown } from "./markdown";

it("shows headings as headings, and the first sentence as the lead", async () => {
  await render(<Markdown text={"Short answer. More detail follows here.\n\n## Why\n\nBecause."} />);
  expect(screen.getByRole("header", { name: "Why" })).toBeTruthy();
  expect(screen.getByText("Short answer.")).toBeTruthy();
  expect(screen.getByText("More detail follows here.", { exact: false })).toBeTruthy();
});

it("shows raw HTML as text, never as markup", async () => {
  await render(<Markdown text={"<script>alert(1)</script>"} />);
  expect(screen.getByText("<script>alert(1)</script>", { exact: false })).toBeTruthy();
});

it("opens safe links and leaves unsafe ones as plain text", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await render(
    <Markdown text={"See [docs](https://example.com) and [bad](javascript:alert(1))."} />,
  );
  await fireEvent.press(screen.getByRole("link", { name: "docs" }));
  expect(open).toHaveBeenCalledWith("https://example.com");
  expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
  expect(screen.getByText("bad", { exact: false })).toBeTruthy();
});

it("shows code blocks in full, and lists with their markers", async () => {
  await render(
    <Markdown text={"Intro.\n\n```ts\nconst a = 1;\n```\n\n- one\n- two\n\n1. first"} />,
  );
  expect(screen.getByText("const a = 1;")).toBeTruthy();
  expect(screen.getAllByText("•")).toHaveLength(2);
  expect(screen.getByText("1.")).toBeTruthy();
  expect(screen.getByText("first")).toBeTruthy();
});
