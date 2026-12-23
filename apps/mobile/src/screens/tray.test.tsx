import { type StreamState, threadView } from "@prism/client";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { AccessibilityInfo, BackHandler, StyleSheet } from "react-native";
import { State } from "react-native-gesture-handler";
import {
  createGestureController,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";
import { answer, endRun, Signed, testServices } from "@/test/harness";
import { Chat } from "./chat";

jest.mock("expo-router", () => require("@/test/router-mock").routerMock());
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

const REAL = ["anthropic/claude-opus-5-6", "anthropic/claude-haiku-5-5"];
const taps = () =>
  jest.mocked(Haptics.impactAsync).mock.calls.length +
  jest.mocked(Haptics.performAndroidHapticsAsync).mock.calls.length;

/** A thread with one finished answer, on screen. */
async function answered(models?: readonly string[]) {
  const services = await testServices({}, models);
  if (models) await services.actions.allowCompany("anthropic");
  const id = await services.actions.startThread("Which index?", models?.[0] ?? "sim/echo");
  await answer(services, "Use the one on lower(email).");
  await render(
    <Signed services={services}>
      <Chat initialThreadId={id} />
    </Signed>,
  );
  await screen.findByText("Use the one on lower(email).");
  return { services, id };
}

beforeEach(() => jest.clearAllMocks());

describe("an answer's actions", () => {
  it("open in the tray from the answer's own button, in place of the composer", async () => {
    const { services } = await answered();
    expect(screen.getByRole("button", { name: "Threads" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
    for (const name of ["Copy", "Try another model", "Report", "Close"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "Threads" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Threads" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
    services.app.workspace.close();
  });

  it("open with a tap on the answer, and close with a second tap", async () => {
    const { services } = await answered();
    await fireEvent.press(screen.getByText("Use the one on lower(email)."));
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    await fireEvent.press(screen.getByText("Use the one on lower(email)."));
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
    services.app.workspace.close();
  });

  it("copy the answer, say so, then close by themselves", async () => {
    jest.useFakeTimers();
    try {
      const { services } = await answered();
      await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
      await fireEvent.press(screen.getByRole("button", { name: "Copy" }));
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith("Use the one on lower(email).");
      expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
      await act(async () => jest.advanceTimersByTime(1100));
      expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
      expect(screen.getByRole("button", { name: "Threads" })).toBeTruthy();
      services.app.workspace.close();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ["throws", () => Promise.reject(new Error("no clipboard"))],
    ["says it did not copy", () => Promise.resolve(false)],
  ])("say so when the clipboard %s, log a code and no words, and stay open", async (_, fails) => {
    jest.mocked(Clipboard.setStringAsync).mockImplementationOnce(fails);
    const { services } = await answered();
    const warned = jest.spyOn(services.app.log, "warn");
    await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
    await fireEvent.press(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByRole("button", { name: "Couldn’t copy" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
    expect(warned).toHaveBeenCalledWith(
      "answer.copy_failed",
      expect.objectContaining({ runId: expect.any(String) }),
    );
    expect(JSON.stringify(warned.mock.calls)).not.toContain("lower(email)");
    // The actions stay, and Copy comes back to be tried again.
    expect(await screen.findByRole("button", { name: "Copy" }, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    services.app.workspace.close();
  });

  it("open the report sheet as it was, with its own words", async () => {
    const { services } = await answered();
    await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
    await fireEvent.press(screen.getByRole("button", { name: "Report" }));
    expect(await screen.findByRole("header", { name: /wrong with this answer\?/ })).toBeTruthy();
    services.app.workspace.close();
  });

  it("ask again with another model, only after that model is allowed", async () => {
    const { services, id } = await answered(REAL);
    const retry = jest.spyOn(services.actions, "retry");
    await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
    await fireEvent.press(screen.getByRole("button", { name: "Try another model" }));
    expect(screen.getByRole("header", { name: "Ask again with" })).toBeTruthy();
    // The model that wrote the answer is the one ticked.
    expect(screen.getByRole("radio", { name: /^Claude Opus 5.6/, checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: /^Claude Haiku 5.5/ }));
    await waitFor(() =>
      expect(retry).toHaveBeenCalledWith(id, expect.any(String), "anthropic/claude-haiku-5-5"),
    );
    // The tray is now the status pill for the new answer.
    expect(await screen.findByRole("button", { name: "Stop" })).toBeTruthy();
    services.app.workspace.close();
  });

  it("offer Report as soon as the answer is saved, even when they were opened a moment before", async () => {
    const services = await testServices();
    // The run has ended and its words are on screen from the stream; the saved answer,
    // which a report quotes, reaches this phone a moment later.
    jest.spyOn(services.streams, "get").mockReturnValue({
      subscribe: (tell: (s: StreamState) => void) => {
        tell({
          text: "Use the one on lower(email).",
          status: "done",
          nextOffset: 1,
          firstTextAt: 0,
          error: null,
          unreachable: false,
        });
        return () => {};
      },
    } as unknown as ReturnType<typeof services.streams.get>);
    const id = await services.actions.startThread("Which index?", "sim/echo");
    const run = await endRun(services);
    await render(
      <Signed services={services}>
        <Chat initialThreadId={id} />
      </Signed>,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Answer actions" }));
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Report" })).toBeNull();
    await act(async () => {
      await run.save("Use the one on lower(email).");
    });
    expect(await screen.findByRole("button", { name: "Report" })).toBeTruthy();
    services.app.workspace.close();
  });

  it("offer another model only for the thread's latest answer", async () => {
    const { services, id } = await answered();
    const view = await threadView(services.app.workspace.store, id);
    if (!view) throw new Error("no thread");
    await services.actions.reply(view, "And for the other table?", "sim/echo");
    await answer(services, "The same one.");
    await screen.findByText("The same one.");
    const [first, latest] = screen.getAllByRole("button", { name: "Answer actions" });
    if (!first || !latest) throw new Error("expected two answers");
    await fireEvent.press(first);
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try another model" })).toBeNull();
    await fireEvent.press(latest);
    expect(screen.getByRole("button", { name: "Try another model" })).toBeTruthy();
    services.app.workspace.close();
  });
});

describe("the threads sheet", () => {
  it("opens from the composer, lists threads, and puts the one you pick on the page", async () => {
    const { services } = await answered();
    const other = await services.actions.startThread("A second thread", "sim/echo");
    await answer(services, "Second answer.");
    expect(screen.queryByRole("header", { name: "Threads" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    expect(screen.getByRole("header", { name: "Threads" })).toBeTruthy();
    // The page behind is not reachable while the sheet is open.
    expect(screen.queryByRole("button", { name: "Answer actions" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Which index\?/, selected: true })).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: /^A second thread/ }));
    expect(await screen.findByText("Second answer.")).toBeTruthy();
    expect(screen.queryByRole("header", { name: "Threads" })).toBeNull();
    expect(other).toBeTruthy();
    services.app.workspace.close();
  });

  it("starts a new thread, and leads to Settings", async () => {
    const { services } = await answered();
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    await fireEvent.press(screen.getByRole("button", { name: "New thread" }));
    expect(
      await screen.findByRole("header", { name: "What do you want to figure out?" }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    await fireEvent.press(screen.getByRole("button", { name: "Settings" }));
    expect(router.push).toHaveBeenCalledWith("/settings");
    expect(screen.queryByRole("header", { name: "Threads" })).toBeNull();
    services.app.workspace.close();
  });

  it("keeps Settings and the sync line in view under the list, however many threads there are", async () => {
    const services = await testServices();
    for (let i = 0; i < 40; i++) await services.actions.startThread(`Thread ${i}`, "sim/echo");
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Threads" }));
    /** Whether something scrolls with the list. */
    const scrolls = (el: ReturnType<typeof screen.getByText>) => {
      for (let up = el.parent; up; up = up.parent) {
        if (/ScrollView/.test(String(up.type))) return true;
      }
      return false;
    };
    expect(scrolls(await screen.findByRole("button", { name: /^Thread 39/ }))).toBe(true);
    expect(scrolls(screen.getByRole("button", { name: "Settings" }))).toBe(false);
    const sync = await screen.findByText(/40 messages waiting to send/, {}, { timeout: 4000 });
    expect(scrolls(sync)).toBe(false);
    services.app.workspace.close();
  });
});

describe("Android's back button", () => {
  it("closes the sheet, then the open panel, then goes Home, then leaves it to the system", async () => {
    const listen = jest.spyOn(BackHandler, "addEventListener");
    const { services } = await answered();
    const back = async () => {
      const pressed = listen.mock.calls.at(-1)?.[1] as
        | (() => boolean | null | undefined)
        | undefined;
      let handled: boolean | null | undefined;
      await act(async () => {
        handled = pressed?.();
      });
      return handled;
    };
    await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
    await fireEvent.press(screen.getByRole("button", { name: "Try another model" }));
    expect(await back()).toBe(true);
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(await back()).toBe(true);
    expect(screen.getByRole("button", { name: "Threads" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    expect(await back()).toBe(true);
    expect(screen.queryByRole("header", { name: "Threads" })).toBeNull();
    expect(screen.getByText("Use the one on lower(email).")).toBeTruthy();
    expect(await back()).toBe(true);
    expect(
      await screen.findByRole("header", { name: "What do you want to figure out?" }),
    ).toBeTruthy();
    expect(await back()).toBe(false);
    services.app.workspace.close();
  });
});

describe("a finger on the tray", () => {
  it("drags the threads sheet open from the tray, and closed again by its heading", async () => {
    const { services } = await answered();
    const up = createGestureController("tray");
    await act(async () => {
      up.begin();
      up.activate({ translationY: 0 });
      up.update({ translationY: -400 });
      up.end({ translationY: -400, velocityY: 0 });
    });
    expect(await screen.findByRole("header", { name: "Threads" })).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    const down = createGestureController("threads-head");
    await act(async () => {
      down.begin();
      down.activate({ translationY: 0 });
      down.update({ translationY: 400 });
      down.end({ translationY: 400, velocityY: 0 });
    });
    await waitFor(() => expect(screen.queryByRole("header", { name: "Threads" })).toBeNull());
    services.app.workspace.close();
  });

  it("leaves the sheet where it was after a drag too short to count", async () => {
    const { services } = await answered();
    const up = createGestureController("tray");
    await act(async () => {
      up.begin();
      up.activate({ translationY: 0 });
      up.update({ translationY: -60 });
      up.end({ translationY: -60, velocityY: 0 });
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(screen.queryByRole("header", { name: "Threads" })).toBeNull();
    services.app.workspace.close();
  });
});

describe("Android's back button, pressed while the threads sheet is being dragged", () => {
  it("closes the sheet, and the end of the drag it cut short does not open it again", async () => {
    const listen = jest.spyOn(BackHandler, "addEventListener");
    const { services } = await answered();
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    expect(screen.getByRole("header", { name: "Threads" })).toBeTruthy();
    // Let the sheet come to rest open before a finger takes it.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    const drag = createGestureController("threads-head");
    await act(async () => {
      drag.begin();
      drag.activate({ translationY: 0 });
      drag.update({ translationY: 60 });
    });
    const pressed = listen.mock.calls.at(-1)?.[1] as (() => boolean | null | undefined) | undefined;
    await act(async () => {
      expect(pressed?.()).toBe(true);
    });
    expect(screen.queryByRole("header", { name: "Threads" })).toBeNull();
    // The sheet's drag is switched off with the sheet, and the system ends it as cancelled.
    // The test controller won't speak to a gesture that is off, so this is said to it directly.
    const head = getByGestureTestId("threads-head") as unknown as {
      handlerTag: number;
      detectorCallbacks: { jsEventHandler?: (event: Record<string, unknown>) => void };
    };
    await act(async () => {
      head.detectorCallbacks.jsEventHandler?.({
        oldState: State.ACTIVE,
        state: State.CANCELLED,
        handlerTag: head.handlerTag,
        handlerData: { translationY: 60, velocityY: 0 },
      });
    });
    expect(screen.queryByRole("header", { name: "Threads" })).toBeNull();
    expect(screen.getByText("Use the one on lower(email).")).toBeTruthy();
    services.app.workspace.close();
  });
});

describe("a tap in the hand", () => {
  it("answers a change the person made, and not one the app made", async () => {
    const { services, id } = await answered();
    expect(taps()).toBe(0);
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    expect(taps()).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "Close threads" }));
    expect(taps()).toBe(2);
    // An answer starting and finishing is the app's doing.
    const view = await threadView(services.app.workspace.store, id);
    if (!view) throw new Error("no thread");
    await services.actions.reply(view, "Again?", "sim/echo");
    await screen.findByRole("button", { name: "Stop" });
    await answer(services, "Again.");
    await screen.findByText("Again.");
    expect(taps()).toBe(2);
    services.app.workspace.close();
  });
});

describe("for a screen reader", () => {
  const moves = () =>
    jest
      .mocked(AccessibilityInfo.sendAccessibilityEvent)
      .mock.calls.filter(([, type]) => type === "focus");
  const focused = () => moves().length;
  /**
   * The control a screen reader was last put on, as what it says it is. Under Jest a ref is
   * the mocked component and not the host element a query returns, so the two can't be
   * compared as objects: its role and its label (or its words) say which control it is.
   */
  const landed = () => {
    const on = moves().at(-1)?.[0] as unknown as {
      props: { accessibilityRole?: string; accessibilityLabel?: string; children?: unknown };
    };
    return `${on.props.accessibilityRole}: ${on.props.accessibilityLabel ?? on.props.children}`;
  };
  const settle = () => act(async () => jest.advanceTimersByTime(600));

  it("moves into what a person opened, and back to the answer when its actions close", async () => {
    jest.useFakeTimers();
    try {
      const { services } = await answered();
      await settle();
      expect(focused()).toBe(0);
      await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
      await settle();
      expect(focused()).toBe(1);
      expect(landed()).toBe("button: Copy");
      await fireEvent.press(screen.getByRole("button", { name: "Close" }));
      await settle();
      expect(focused()).toBe(2);
      expect(landed()).toBe("button: Answer actions");
      await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
      await settle();
      expect(focused()).toBe(3);
      expect(landed()).toBe("header: Threads");
      // A different page: it starts at the top of it.
      await fireEvent.press(screen.getByRole("button", { name: "New thread" }));
      await settle();
      expect(focused()).toBe(4);
      expect(landed()).toBe("header: Prism");
      // The model list, and back to the composer when it is closed.
      await fireEvent.press(screen.getByRole("button", { name: /^Model: / }));
      await settle();
      expect(focused()).toBe(5);
      // On the model that is ticked; what the list is for is the heading beside its chip.
      expect(landed()).toMatch(/^radio: Simulated/);
      expect(screen.getByRole("header", { name: "Answer with" })).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: /^Model: /, expanded: true }));
      await settle();
      expect(focused()).toBe(6);
      expect(landed()).toBe("button: Threads");
      services.app.workspace.close();
    } finally {
      jest.useRealTimers();
    }
  });

  it("goes back to the answer when its actions close after a copy, since what it was on is gone", async () => {
    jest.useFakeTimers();
    try {
      const { services } = await answered();
      await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
      await settle();
      expect(focused()).toBe(1);
      await fireEvent.press(screen.getByRole("button", { name: "Copy" }));
      expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
      await act(async () => jest.advanceTimersByTime(1000));
      await settle();
      expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
      expect(focused()).toBe(2);
      expect(landed()).toBe("button: Answer actions");
      services.app.workspace.close();
    } finally {
      jest.useRealTimers();
    }
  });

  it("is left where it is reading when the app changes the tray by itself", async () => {
    const { services, id } = await answered();
    const view = await threadView(services.app.workspace.store, id);
    if (!view) throw new Error("no thread");
    await services.actions.reply(view, "Again?", "sim/echo");
    await screen.findByRole("button", { name: "Stop" });
    await answer(services, "Again.");
    await screen.findByText("Again.");
    await new Promise((r) => setTimeout(r, 600));
    expect(focused()).toBe(0);
    services.app.workspace.close();
  });

  it("keeps the way to the threads in the status pill, as a button a finger can hit", async () => {
    const services = await testServices();
    const id = await services.actions.startThread("Waiting", "sim/echo");
    await render(
      <Signed services={services}>
        <Chat initialThreadId={id} />
      </Signed>,
    );
    await screen.findByRole("button", { name: "Stop" });
    // The composer and its threads button are hidden while the pill shows: this is the pill's.
    const threads = screen.getByRole("button", { name: "Threads" });
    const { width, height } = StyleSheet.flatten(threads.props.style);
    expect(Math.min(Number(width), Number(height))).toBeGreaterThanOrEqual(44);
    await fireEvent.press(threads);
    expect(await screen.findByRole("header", { name: "Threads" })).toBeTruthy();
    services.app.workspace.close();
  });
});

describe("a second tap on the same spot", () => {
  it("does not pick whatever the tray just put under the finger", async () => {
    const { services } = await answered(REAL);
    const choose = jest.spyOn(services.actions, "chooseModel");
    const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });
    await fireEvent.press(
      screen.getByRole("button", { name: "Model: Claude Opus 5.6" }),
      at(300, 790),
    );
    // Straight away and on the same spot, as the second half of a double tap would be.
    await fireEvent.press(screen.getByRole("radio", { name: /^Claude Haiku 5.5/ }), at(304, 786));
    expect(choose).not.toHaveBeenCalled();
    expect(screen.getByRole("header", { name: "Answer with" })).toBeTruthy();
    // Somewhere else is a choice, however quick.
    await fireEvent.press(screen.getByRole("radio", { name: /^Claude Haiku 5.5/ }), at(200, 600));
    await waitFor(() => expect(choose).toHaveBeenCalledWith("anthropic/claude-haiku-5-5"));
    services.app.workspace.close();
  });
});

describe("how long a second tap on the same spot is refused", () => {
  it("is a quarter of a second, less than a panel's contents take to arrive (ADR 0005, decision 9)", async () => {
    const { services } = await answered(REAL);
    const choose = jest.spyOn(services.actions, "chooseModel");
    const clock = jest.spyOn(Date, "now");
    try {
      const opened = Date.UTC(2026, 11, 22);
      const at = { nativeEvent: { pageX: 300, pageY: 790 } };
      clock.mockReturnValue(opened);
      await fireEvent.press(screen.getByRole("button", { name: "Model: Claude Opus 5.6" }), at);
      clock.mockReturnValue(opened + 240);
      await fireEvent.press(screen.getByRole("radio", { name: /^Claude Haiku 5.5/ }), at);
      expect(choose).not.toHaveBeenCalled();
      clock.mockReturnValue(opened + 260);
      await fireEvent.press(screen.getByRole("radio", { name: /^Claude Haiku 5.5/ }), at);
      await waitFor(() => expect(choose).toHaveBeenCalledWith("anthropic/claude-haiku-5-5"));
    } finally {
      clock.mockRestore();
    }
    services.app.workspace.close();
  });
});

describe("a second tap on the pill's threads button", () => {
  it("does not open the thread the sheet just put under the finger", async () => {
    const services = await testServices();
    await services.actions.startThread("An older thread", "sim/echo");
    await answer(services, "Older answer.");
    const id = await services.actions.startThread("Being answered", "sim/echo");
    await render(
      <Signed services={services}>
        <Chat initialThreadId={id} />
      </Signed>,
    );
    await screen.findByRole("button", { name: "Stop" });
    const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }), at(40, 780));
    const row = await screen.findByRole("button", { name: /^An older thread/ });
    await fireEvent.press(row, at(44, 776));
    expect(screen.getByRole("header", { name: "Threads" })).toBeTruthy();
    expect(screen.queryByText("Older answer.")).toBeNull();
    // Somewhere else is a choice.
    await fireEvent.press(row, at(200, 300));
    expect(await screen.findByText("Older answer.")).toBeTruthy();
    services.app.workspace.close();
  });
});

describe("a draft", () => {
  it("stays with its own thread when another is opened straight after typing", async () => {
    const { services } = await answered();
    await services.actions.startThread("A second thread", "sim/echo");
    await answer(services, "Second answer.");
    await fireEvent.changeText(screen.getByLabelText("Reply"), "half a thought");
    // Before the draft's one-second save: open the other thread.
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^A second thread/ }));
    await screen.findByText("Second answer.");
    expect(screen.getByLabelText("Reply").props.value).toBe("");
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Which index\?/ }));
    await screen.findByText("Use the one on lower(email).");
    await waitFor(() => expect(screen.getByLabelText("Reply").props.value).toBe("half a thought"));
    services.app.workspace.close();
  });

  it("is saved if the screen itself goes away before the second is up", async () => {
    const { services, id } = await answered();
    const save = jest.spyOn(services.actions, "saveDraft");
    await fireEvent.changeText(screen.getByLabelText("Reply"), "half a thought");
    await screen.unmount();
    expect(save.mock.calls).toEqual([[id, "half a thought"]]);
    services.app.workspace.close();
  });

  it("is saved once: leaving a thread does not save again what was already saved", async () => {
    const { services, id } = await answered();
    await services.actions.startThread("A second thread", "sim/echo");
    await answer(services, "Second answer.");
    const save = jest.spyOn(services.actions, "saveDraft");
    await fireEvent.changeText(screen.getByLabelText("Reply"), "half a thought");
    await waitFor(() => expect(save).toHaveBeenCalledWith(id, "half a thought"), { timeout: 3000 });
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^A second thread/ }));
    await screen.findByText("Second answer.");
    expect(save.mock.calls.filter(([thread]) => thread === id)).toHaveLength(1);
    services.app.workspace.close();
  });

  it("that arrives after the box was emptied is not wiped on leaving the thread", async () => {
    const { services, id } = await answered();
    await services.actions.startThread("A second thread", "sim/echo");
    await answer(services, "Second answer.");
    const save = jest.spyOn(services.actions, "saveDraft");
    await fireEvent.changeText(screen.getByLabelText("Reply"), "half a thought");
    await fireEvent.changeText(screen.getByLabelText("Reply"), "");
    await waitFor(() => expect(save).toHaveBeenCalledWith(id, ""), { timeout: 3000 });
    // A message taken back puts its text in this thread's draft; the empty box takes it.
    await act(async () => {
      await services.actions.saveDraft(id, "taken back");
    });
    await waitFor(() => expect(screen.getByLabelText("Reply").props.value).toBe("taken back"));
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^A second thread/ }));
    await screen.findByText("Second answer.");
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Which index\?/ }));
    await screen.findByText("Use the one on lower(email).");
    await waitFor(() => expect(screen.getByLabelText("Reply").props.value).toBe("taken back"));
    services.app.workspace.close();
  });
});

describe("the list of models", () => {
  const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });

  it("closes from the model's chip, which is the only thing that closes it", async () => {
    const { services } = await answered(REAL);
    const choose = jest.spyOn(services.actions, "chooseModel");
    expect(
      screen.getByRole("button", { name: "Model: Claude Opus 5.6", expanded: false }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Model: Claude Opus 5.6" }));
    expect(screen.getByRole("header", { name: "Answer with" })).toBeTruthy();
    // The same chip, now saying the list is open; no close button anywhere else.
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: "Model: Claude Opus 5.6", expanded: true }),
    );
    expect(screen.queryByRole("header", { name: "Answer with" })).toBeNull();
    expect(screen.getByLabelText("Reply")).toBeTruthy();
    expect(choose).not.toHaveBeenCalled();
    services.app.workspace.close();
  });

  it("is not closed by the second half of the tap that opened it", async () => {
    const { services } = await answered(REAL);
    await fireEvent.press(
      screen.getByRole("button", { name: "Model: Claude Opus 5.6" }),
      at(300, 790),
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Model: Claude Opus 5.6", expanded: true }),
      at(302, 791),
    );
    expect(screen.getByRole("header", { name: "Answer with" })).toBeTruthy();
    // A press a moment later, in the same place, is meant.
    await act(async () => new Promise((r) => setTimeout(r, 300)));
    await fireEvent.press(
      screen.getByRole("button", { name: "Model: Claude Opus 5.6", expanded: true }),
      at(302, 791),
    );
    expect(screen.queryByRole("header", { name: "Answer with" })).toBeNull();
    services.app.workspace.close();
  });

  it("opened from an answer, has a close button where the chip would be", async () => {
    const { services } = await answered(REAL);
    await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
    await fireEvent.press(screen.getByRole("button", { name: "Try another model" }));
    expect(screen.getByRole("header", { name: "Ask again with" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Model: / })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("header", { name: "Ask again with" })).toBeNull();
    services.app.workspace.close();
  });
});
