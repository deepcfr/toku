import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const sharedProxy = {
  "/v1/api": {
    target: "http://localhost:3000",
    changeOrigin: true,
    ws: true,
  },
};

const sharedAllowedHosts = [".trycloudflare.com"];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    allowedHosts: sharedAllowedHosts,
    proxy: sharedProxy,
  },
  preview: {
    port: 4173,
    allowedHosts: sharedAllowedHosts,
    proxy: sharedProxy,
  },
});
