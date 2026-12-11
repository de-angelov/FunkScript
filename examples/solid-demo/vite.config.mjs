import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { funkscriptPlugin } from "../../dist/plugins/vite.js";

export default defineConfig({
  plugins: [
    funkscriptPlugin(),
    solid({ extensions: [[".funx", { typescript: true }]] }),
  ],
});
