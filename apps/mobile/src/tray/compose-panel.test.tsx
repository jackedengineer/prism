import { fireEvent, render, screen } from "@testing-library/react-native";
import { TextInput } from "react-native";
import { Chat } from "@/screens/chat";
import { Signed, testServices } from "@/test/harness";

jest.mock("expo-router", () => require("@/test/router-mock").routerMock());

beforeEach(() => jest.clearAllMocks());

async function home() {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Chat />
    </Signed>,
  );
  const input = await screen.findByLabelText("Ask anything");
  return { services, input };
}

/**
 * On Android a text field that is touched tells its parents not to take the touch, which
 * cancels a drag on the tray that starts on it. So the box takes touches only while it is
 * being typed in, and something else is pressed to start typing.
 */
describe("the message box", () => {
  it("takes no touches at rest, and a press where it rests starts typing", async () => {
    const { services, input } = await home();
    expect(input.parent?.props.pointerEvents).toBe("none");
    await fireEvent.press(screen.getByTestId("message-box-rest"));
    expect(TextInput.prototype.focus).toHaveBeenCalledTimes(1);
    services.app.workspace.close();
  });

  it("takes touches itself while it is being typed in", async () => {
    const { services, input } = await home();
    await fireEvent(input, "focus");
    expect(input.parent?.props.pointerEvents).toBe("auto");
    await fireEvent(input, "blur");
    expect(input.parent?.props.pointerEvents).toBe("none");
    services.app.workspace.close();
  });

  it("is pressed on its text when it holds a draft and is not being typed in", async () => {
    const { services, input } = await home();
    expect(screen.queryByTestId("message-box-draft")).toBeNull();
    await fireEvent.changeText(input, "half a thought");
    await fireEvent.press(screen.getByTestId("message-box-draft"));
    expect(TextInput.prototype.focus).toHaveBeenCalledTimes(1);
    // Typing in it, the text itself is what is touched.
    await fireEvent(input, "focus");
    expect(screen.queryByTestId("message-box-draft")).toBeNull();
    services.app.workspace.close();
  });

  it("is one field to a screen reader, not a field and the things pressed in its place", async () => {
    const { services, input } = await home();
    await fireEvent.changeText(input, "half a thought");
    for (const id of ["message-box-rest", "message-box-draft"]) {
      const stand = screen.getByTestId(id);
      expect(stand.props.accessible).toBe(false);
      expect(stand.props.importantForAccessibility).toBe("no");
    }
    expect(screen.getAllByLabelText("Ask anything")).toHaveLength(1);
    services.app.workspace.close();
  });
});
