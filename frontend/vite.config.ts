import { fileURLToPath } from "node:url";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "TWO_TO_");
  const proxy = {
    "/api": {
      target:
        process.env.TWO_TO_API_TARGET ??
        env.TWO_TO_API_TARGET ??
        "http://127.0.0.1:8060",
      changeOrigin: true,
    },
  };

  return {
    plugins: [tailwindcss(), reactRouter()],
    resolve: {
      alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: { host: "127.0.0.1", port: 1202, strictPort: true, proxy },
    preview: { host: "127.0.0.1", port: 1203, strictPort: true, proxy },
  };
});
