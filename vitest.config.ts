import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    restoreMocks: true,
    // Sur les postes lents, Vitest 5 fait expirer les forks parallèles avant
    // que jsdom soit prêt. La suite reste courte : on préfère la fiabilité.
    fileParallelism: false,
  },
});
