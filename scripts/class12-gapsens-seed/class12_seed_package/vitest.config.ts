import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Run seed tests without Firebase — they test pure data/ID logic only
    // Pattern works whether vitest is invoked from the monorepo root or from
    // within the scripts/ directory itself.
    include: ["**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/.git/**"],
    pool: "forks",
    environment: "node",
  },
});
