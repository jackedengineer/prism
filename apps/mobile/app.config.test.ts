import type { ConfigContext } from "expo/config";
import config from "./app.config";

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

  it("changes nothing else in app.json", () => {
    expect(config(context)).toMatchObject({ name: "Prism", slug: "prism", scheme: "prism" });
  });
});
