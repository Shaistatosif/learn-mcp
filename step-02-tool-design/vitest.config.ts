import { defineConfig } from "vitest/config";
import cloudflare from "@cloudflare/vitest-plugin";

export default defineConfig({
  test: {
    globals: true,
    environment: "cloudflare",
    plugins: [cloudflare({
      server: "localhost",
    })],
  },
});