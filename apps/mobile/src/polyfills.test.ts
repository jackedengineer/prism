const g = globalThis as { crypto?: unknown };

it("adds crypto.getRandomValues where the runtime has none", () => {
  const real = g.crypto;
  Object.defineProperty(globalThis, "crypto", {
    value: undefined,
    configurable: true,
    writable: true,
  });
  try {
    jest.isolateModules(() => require("./polyfills"));
    expect(typeof (g.crypto as { getRandomValues?: unknown })?.getRandomValues).toBe("function");
  } finally {
    Object.defineProperty(globalThis, "crypto", {
      value: real,
      configurable: true,
      writable: true,
    });
  }
});
