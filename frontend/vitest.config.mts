import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // "server-only" throws outside the react-server condition; tests import server modules.
      "server-only": path.resolve(import.meta.dirname, "src/test/empty.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // *.audit.test.ts record defects that are still open (docs/audit/FINDINGS.md); they fail on
    // purpose. Run them with `npm run test:audit`; each moves into the normal suite when fixed.
    exclude: process.env.ULAK_AUDIT ? configDefaults.exclude : [...configDefaults.exclude, "**/*.audit.test.ts"],
  },
});
