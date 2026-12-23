import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts"],
    restoreMocks: true,
    // Integration tests share one broker; run files one at a time so they never consume each other's messages.
    fileParallelism: false
  }
});
