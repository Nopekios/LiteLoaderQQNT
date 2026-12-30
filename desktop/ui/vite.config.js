import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
    plugins: [vue()],
    // Tauri 用 file:// 加载前端，必须用相对路径
    base: "./",
    build: {
        outDir: "dist",
        emptyOutDir: true,
        target: "chrome110",
    },
    server: {
        port: 5183,
        strictPort: true,
    },
});
