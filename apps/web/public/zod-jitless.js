// Runs before any app code. Zod decides when each schema is created whether to compile it with
// `new Function`, probing eval first; our Content Security Policy forbids eval, so the probe
// would be reported as a violation. With this set before the first schema, it never probes.
globalThis.__zod_globalConfig = Object.assign(globalThis.__zod_globalConfig || {}, {
  jitless: true,
});
