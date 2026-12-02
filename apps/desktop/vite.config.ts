import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "./",
  resolve: {
    alias: {
      "@mvryks/client-framework": path.resolve(__dirname, "../../packages/client-framework/src/index.ts")
    }
  },
  build: {
    outDir: "dist-renderer",
    emptyOutDir: true
  }
})
