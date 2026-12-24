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

// The service worker of a 5etools site keeps the pages and all files in "js" and "css" for use without a connection.
// So the files of the static edition lie there. The names have no hash, as for all other files of that site: the page
// generator of 5etools names them, and an update replaces the old files.
const siteFiles = {
	entryFileNames: "js/ledger/[name].js",
	chunkFileNames: "js/ledger/[name].js",
	assetFileNames: asset => (asset.names?.some(n => n.endsWith(".css")) ? "css/ledger/[name][extname]" : "js/ledger/[name][extname]"),
};

// `vite build client` builds the normal edition. `vite build client --mode static` builds the edition without a server.
export default defineConfig(({mode}) => {
	const isStatic = mode === "static";
	return {
		root: here("."),
		base: isStatic ? "./" : "/",
		publicDir: isStatic ? "public-static" : "public",
		plugins: [react()],
		css: isStatic ? {postcss: {plugins: [scopedStyles]}} : {},
		resolve: {alias: [
			{find: "@shared", replacement: here("../shared")},
			{find: "@backend", replacement: here(isStatic ? "src/backend/static.js" : "src/backend/server.js")},
			// The static edition runs the API and the data build of the server in the browser. The API gets another
			// HTTP module and no backup routes, and every module of Node is a stand-in.
			...(isStatic ? [
				{find: /^node:.+$/, replacement: here("src/backend/static/node-shims.js")},
				{find: /^\.\/http\.js$/, replacement: here("src/backend/static/http.js")},
				{find: /^\.\/backup-api\.js$/, replacement: here("src/backend/static/no-backup.js")},
			] : []),
		]},
		worker: {format: "es", rolldownOptions: isStatic ? {output: siteFiles} : {}},
		server: {
			port: 5173,
			fs: {allow: [here("..")]},
			proxy: {"/api": {target: "http://127.0.0.1:8080", changeOrigin: false}},
		},
		build: {
			outDir: here(isStatic ? "dist-static" : "dist"),
			rolldownOptions: isStatic ? {input: here("ledger.html"), output: siteFiles} : {},
			emptyOutDir: true,
			sourcemap: false,
			chunkSizeWarningLimit: 1200,
		},
	};
});
