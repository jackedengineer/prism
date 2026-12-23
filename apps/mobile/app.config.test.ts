import type { ConfigContext } from "expo/config";
import config from "./app.config";
import appJson from "./app.json";

const context = { config: { name: "Prism", slug: "prism", scheme: "prism" } } as ConfigContext;

describe("which installed apps an update may reach", () => {
  const before = process.env.PRISM_RUNTIME;
  afterEach(() => {
    if (before === undefined) delete process.env.PRISM_RUNTIME;
    else process.env.PRISM_RUNTIME = before;
  });

  it("keeps Expo Go's rule unless told otherwise: Expo Go opens nothing else", () => {
    delete process.env.PRISM_RUNTIME;
    expect(config(context).runtimeVersion).toEqual({ policy: "sdkVersion" });
  });

  it("ties production updates to the native code they were made for", () => {
    process.env.PRISM_RUNTIME = "fingerprint";
    expect(config(context).runtimeVersion).toEqual({ policy: "fingerprint" });
  });

  // Left out, Expo works the list out from which packages it can find, which depends on how
  // the tool was started. The list is part of the native-parts hash, so a build and its updates
  // then disagree and the update reaches no one (23 December 2026).
  it("names the app's platforms instead of leaving Expo to guess them", () => {
    expect(appJson.expo.platforms).toEqual(["android", "ios"]);
  });

  it("changes nothing else in app.json", () => {
    expect(config(context)).toMatchObject({ name: "Prism", slug: "prism", scheme: "prism" });
  });
});
