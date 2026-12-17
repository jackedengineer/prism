// Wrangler can't infer this once the exported classes are wrapped by Sentry, so it is declared
// here, outside the generated file. Gives tests typed access to `exports.default`.
declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("./index");
  }
}
