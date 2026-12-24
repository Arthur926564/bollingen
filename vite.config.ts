import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: "es2022" },
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/bindings/**", "src/test/**", "src/**/*.test.{ts,tsx}"],
    },
    projects: [
      // Pure helpers need no page; components do.
      {
        extends: true,
        test: { name: "lib", environment: "node", include: ["src/**/*.test.ts", "site/*.test.js"] },
      },
      {
        extends: true,
        test: { name: "ui", environment: "jsdom", include: ["src/**/*.test.tsx"] },
      },
    ],
  },
});
