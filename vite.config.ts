import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { DEV_API_PROXY_TARGET, DEV_FRONTEND_PORT, DEV_HOST } from "./dev.network.js";

// https://vitejs.dev/config/
export default defineConfig({
  // Os testes de UI também iniciam o Vite e podem substituir o cache do servidor aberto.
  cacheDir: process.env.npm_lifecycle_event === "dev" ? "node_modules/.vite-dev" : undefined,
  optimizeDeps: {
    include: ["exceljs"],
  },
  server: {
    host: DEV_HOST,
    port: DEV_FRONTEND_PORT,
    proxy: {
      '/api': {
        target: DEV_API_PROXY_TARGET,
        changeOrigin: true,
        timeout: 300_000,
        proxyTimeout: 300_000,
      },
    },
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
