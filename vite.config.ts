import react from "@vitejs/plugin-react";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { defineConfig, esmExternalRequirePlugin } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    esmExternalRequirePlugin({
      external: ["react", "react-dom", "react/jsx-runtime"],
    }),
  ],
  build: {
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, "src/index.ts"),
      name: "AntdDatasetTable",
      formats: ["es", "cjs"],
      fileName: (format) => `index.${format === "es" ? "mjs" : "cjs"}`,
    },
    rollupOptions: {
      // @dnd-kit 是普通依赖: 外部化避免与使用方的副本重复打包
      external: ["antd", "@ant-design/icons", "@dnd-kit/core", "@dnd-kit/sortable", "@dnd-kit/utilities"],
      output: {
        globals: {
          react: "React",
          "react-dom": "ReactDOM",
          antd: "antd",
        },
      },
    },
  },
});
