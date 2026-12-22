import type { AccountApi } from "@prism/client";
import type { ContentReport } from "@prism/protocol";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { Signed, testServices } from "@/test/harness";
import { ReportSheet } from "./report-sheet";

const RUN = "0190f0f0-0000-7000-8000-00000000c0de";

it("reports an answer in two taps, and a second try is the same report", async () => {
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const sent: ContentReport[] = [];
  const account = {
    report: async (r: ContentReport) => {
      sent.push(r);
      if (sent.length === 1) throw new TypeError("offline");
      return "sent";
    },
  };
  const services = await testServices({ account: account as unknown as AccountApi });
  await render(
    <Signed services={services}>
      <ReportSheet runId={RUN} question="Why?" answer="Because." onClose={() => {}} />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Hateful or cruel" }));
  // What is sent is shown before it goes.
  expect(screen.getByText("Why?")).toBeTruthy();
  expect(screen.getByText("Because.")).toBeTruthy();
  await fireEvent.changeText(
    screen.getByLabelText("Anything to add? You can skip this."),
    " Rude ",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Send report" }));
  expect(await screen.findByText(/That didn’t send/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Send report" }));
  expect(await screen.findByText("Thank you. Your report is sent.")).toBeTruthy();
  // A screen reader hears it: the button that had the focus is gone.
  expect(announced).toHaveBeenCalledWith("Thank you. Your report is sent.");
  expect(sent[0]).toMatchObject({ runId: RUN, reason: "hateful", note: "Rude" });
  expect(sent[1]?.id).toBe(sent[0]?.id);
  services.app.workspace.close();
});
