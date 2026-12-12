import { defineConfig } from "vite";
import wasm from "vite-plugin-wasm";

export default defineConfig({
  plugins: [wasm()],
  resolve: { alias: { assert: "assert/" } },
  css: { postcss: { plugins: [] } },
});
