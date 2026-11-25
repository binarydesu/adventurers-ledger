import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
	root: path.resolve(import.meta.dirname),
	plugins: [react()],
	resolve: {alias: {"@shared": path.resolve(import.meta.dirname, "../shared")}},
	server: {
		port: 5173,
		fs: {allow: [path.resolve(import.meta.dirname, "..")]},
		proxy: {"/api": {target: "http://127.0.0.1:8080", changeOrigin: false}},
	},
	build: {
		outDir: path.resolve(import.meta.dirname, "dist"),
		emptyOutDir: true,
		sourcemap: false,
		chunkSizeWarningLimit: 1200,
	},
});
