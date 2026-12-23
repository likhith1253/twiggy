import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { mock } from "./dev/mock.ts";

const api = process.env.API_URL ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react(), process.env.MOCK && mock(api)],
  server: { proxy: { "/health": api, "/api": api, "/mcp": api, "/oauth": api } },
});
