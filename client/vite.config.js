import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const here = p => path.resolve(import.meta.dirname, p);

/** The static edition is a page of a 5etools site: its styles count only inside #ledger-app, and the night mode is the one of the site. */
const insideApp = selector => {
	if (/^(:root|html|body)$/.test(selector)) return "#ledger-app";
	if (selector.startsWith("html.night")) return `html.ve-night-mode #ledger-app${selector.slice("html.night".length)}`;
	if (selector.startsWith("body:")) return `#ledger-app${selector.slice("body".length)}`;
	return `#ledger-app ${selector}`;
};
const scopedStyles = {
	postcssPlugin: "ledger-scoped-styles",
	Once (root) {
		root.walkRules(rule => {
			if (!rule.parent.name?.endsWith("keyframes")) rule.selectors = rule.selectors.map(insideApp);
		});
	},
};

// `vite build client` builds the normal edition. `vite build client --mode static` builds the edition without a server.
export default defineConfig(({mode}) => {
	const isStatic = mode === "static";
	const shims = here("src/backend/static/node-shims.js");
	return {
		root: here("."),
		base: isStatic ? "./" : "/",
		publicDir: isStatic ? "public-static" : "public",
		plugins: [react()],
		css: isStatic ? {postcss: {plugins: [scopedStyles]}} : {},
		resolve: {alias: {
			"@shared": here("../shared"),
			"@backend": here(isStatic ? "src/backend/static.js" : "src/backend/server.js"),
			...(isStatic ? {"node:zlib": shims, "node:crypto": shims} : {}),
		}},
		worker: {format: "es"},
		server: {
			port: 5173,
			fs: {allow: [here("..")]},
			proxy: {"/api": {target: "http://127.0.0.1:8080", changeOrigin: false}},
		},
		build: {
			outDir: here(isStatic ? "dist-static" : "dist"),
			assetsDir: isStatic ? "ledger" : "assets",
			rolldownOptions: isStatic ? {input: here("ledger.html")} : {},
			emptyOutDir: true,
			sourcemap: false,
			chunkSizeWarningLimit: 1200,
		},
	};
});
