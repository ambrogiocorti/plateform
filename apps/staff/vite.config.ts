import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const hub = process.env.PLATEFORM_HUB_URL ?? "http://localhost:8080";

export default defineConfig({
  // Relative base: the same build works when served by the hub or under a sub-path.
  base: "./",
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": hub,
      "/ws": { target: hub.replace(/^http/, "ws"), ws: true },
    },
  },
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    environment: "jsdom",
  },
});
