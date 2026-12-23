import { defineConfig, configDefaults } from "vitest/config";
import { funkscriptPlugin } from "./dist/plugins/vite.js";

// Some suites spawn the native TypeScript 7 compiler, which can exhaust memory
// when many workers run at once. FS_TEST_WORKERS overrides the default without
// editing this file.
const requestedWorkers = Number(process.env.FS_TEST_WORKERS);
const maxWorkers =
  Number.isInteger(requestedWorkers) && requestedWorkers > 0
    ? requestedWorkers
    : process.env.CI
      ? 2
      : 4;

export default defineConfig({
  plugins: [funkscriptPlugin()],
  test: {
    globals: true,
    // Integration tests spawn compilers and language servers; keep CI runners
    // from oversubscribing their limited CPU and memory.
    maxWorkers,
    minWorkers: 1,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    include: [
      ...configDefaults.include,
      "**/*.{test,spec}.fun",
      "**/*.{test,spec}.funx",
    ],
    exclude: [
      ...configDefaults.exclude,
      // site:check runs the playground suite with node:test.
      "site/tests/playground-types.test.mjs",
      "slopboss/workspaces/**",
      "*-board/**",
    ],
  },
});
