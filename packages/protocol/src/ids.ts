import { z } from "zod";

/** All ids are UUIDv7, made on the device, so retries are harmless (architecture §7). */
export const Id = z.uuid({ version: "v7" });
export type Id = z.infer<typeof Id>;
