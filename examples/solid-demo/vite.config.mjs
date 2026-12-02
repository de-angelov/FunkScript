import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { funscriptPlugin } from "../../dist/plugins/vite.js";

export default defineConfig({
  plugins: [
    funscriptPlugin(),
    solid({ extensions: [[".funx", { typescript: true }]] }),
  ],
});
