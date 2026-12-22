import { appRedirect } from "./redirect";

const base = { projectId: "p1", created: "prism://auth" };

it("uses the app's own address in a build", () => {
  expect(appRedirect({ ...base, expoGo: false, devServer: false })).toBe("prism://auth");
});

it("uses one fixed address in Expo Go, with the channel the app was opened with", () => {
  // Expo's generated address for published updates is neither stable nor predictable.
  const created = "exp://u.expo.dev/p1/group/g9/--/auth?runtime-version=x";
  expect(appRedirect({ ...base, created, expoGo: true, devServer: false })).toBe(
    "exp://u.expo.dev/p1/--/auth?channel-name=preview",
  );
});

it("returns to the development server when running from one", () => {
  const created = "exp://192.168.1.2:8081/--/auth";
  expect(appRedirect({ ...base, created, expoGo: true, devServer: true })).toBe(created);
});
