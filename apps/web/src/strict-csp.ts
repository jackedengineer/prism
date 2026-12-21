import { z } from "zod";

/**
 * Imported first. Zod probes whether `eval` works so it can compile faster validators; under
 * our Content Security Policy (no 'unsafe-eval') the probe is refused and reported as a
 * violation. Validators run without it.
 */
z.config({ jitless: true });
