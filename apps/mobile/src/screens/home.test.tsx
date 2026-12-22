import { render, screen } from "@testing-library/react-native";
import { Home } from "./home";

it("shows the app's name as a heading", async () => {
  await render(<Home />);
  expect(screen.getByRole("header", { name: "Prism" })).toBeTruthy();
});
