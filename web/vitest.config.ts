import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 30000,
    // The service-level tests start a real mongod; allowing one at a time keeps
    // four replica sets from competing for memory in a small CI container.
    fileParallelism: false,
    hookTimeout: 120000,
  },
});
