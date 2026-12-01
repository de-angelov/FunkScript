import { defineConfig, configDefaults } from "vitest/config";
import { funscriptPlugin } from "./dist/plugins/vite.js";

export default defineConfig({
  plugins: [funscriptPlugin()],
  test: {
    globals: true,
    // Integration tests spawn compilers and language servers; keep CI runners
    // from oversubscribing their limited CPU and memory.
    maxWorkers: process.env.CI ? 2 : 8,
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
      "slopboss/workspaces/**",
      "funscript-board/**",
    ],
  },
});
