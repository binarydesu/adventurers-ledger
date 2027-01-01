import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import {demoFiles} from "./demo/start.mjs";
import {buildVersion} from "../scripts/build-version.mjs";
import {writeServiceWorker} from "../scripts/hosted-sw.mjs";
import {legalPage} from "../scripts/legal-page.mjs";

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
	// One file for the whole app. Its parts would have fixed names too, so a browser could mix the parts of two versions.
	codeSplitting: false,
	assetFileNames: asset => (asset.names?.some(n => n.endsWith(".css")) ? "css/ledger/[name][extname]" : "js/ledger/[name][extname]"),
};

/** PeerJS and the packages inside its file. */
const PEERJS = ["peerjs", "peerjs-js-binarypack", "eventemitter3", "webrtc-adapter", "sdp", "@msgpack/msgpack"];
const packageFile = (name, file) => fs.readFileSync(here(`../node_modules/${name}/${file}`), "utf8");
const licenseOf = name => `${name} ${JSON.parse(packageFile(name, "package.json")).version}\n\n${packageFile(name, name === "webrtc-adapter" ? "LICENSE.md" : "LICENSE")}`;

/** A new version of PeerJS gets a new address, so the service worker never mixes it with an old page. */
const PEERJS_FILE = `lib/peerjs.js?v=${JSON.parse(packageFile("peerjs", "package.json")).version}`;

const LEGAL_PAGE = legalPage(process.env);

/**
 * The demo has the free rules (SRD), and people who host the page for their own data do not need them twice. So only a build
 * with WITH_DEMO=1 has the folder "demo" and the button for it, for example the public page of this project.
 */
const WITH_DEMO = Boolean(process.env.WITH_DEMO);
const namesDemo = html => html.replace("It runs in the browser.", "It runs in the browser and has a demo.")
	.replace(/(property="og:description" content="[^"]*)"/, "$1 Try the demo without your own data.\"");

/**
 * The picture in the preview of a link needs a complete address. The build knows it only from PAGE_ADDRESS, for example
 * "https://example.org/ledger/". Without it, the preview has only text.
 */
const PAGE_ADDRESS = process.env.PAGE_ADDRESS ? new URL(process.env.PAGE_ADDRESS).href : null;
const PREVIEW = "preview.png";
/** The width and the height of a PNG stand at a fixed place in its header. */
function pngSize (file) {
	const header = fs.readFileSync(file);
	return [header.readUInt32BE(16), header.readUInt32BE(20)].map(String);
}
const [previewWidth, previewHeight] = PAGE_ADDRESS ? pngSize(new URL(PREVIEW, import.meta.url)) : [];
const previewTags = PAGE_ADDRESS ? [
	["property", "og:url", PAGE_ADDRESS], ["property", "og:image", new URL(PREVIEW, PAGE_ADDRESS).href],
	["property", "og:image:width", previewWidth], ["property", "og:image:height", previewHeight], ["name", "twitter:card", "summary_large_image"],
].map(([key, name, content]) => ({tag: "meta", attrs: {[key]: name, content}, injectTo: "head"})) : [];

/**
 * The hosted edition is a page of its own, so its page is the "index.html" of the folder. The icons are the ones of the
 * server edition. The licenses come along, because people copy this folder to a web server. PeerJS lies where a 5etools
 * site has it, and the app loads it only for a table.
 */
const hostedFiles = {
	name: "ledger-hosted-files",
	// The test page beside the real page, see src/lib/test-page.js. Search engines leave it out.
	transformIndexHtml (page) {
		const html = WITH_DEMO ? namesDemo(page) : page;
		return process.env.VITE_TEST_PAGE ? html.replace("<title>", "<meta name=\"robots\" content=\"noindex\">\n\t<title>Test: ") : {html, tags: previewTags};
	},
	generateBundle: {
		order: "post",
		async handler (_, bundle) {
			bundle["hosted.html"].fileName = "index.html";
			for (const f of ["icon-192.png", "icon-512.png", "icon-maskable-512.png"]) this.emitFile({type: "asset", fileName: `icons/${f}`, source: fs.readFileSync(here(`public/icons/${f}`))});
			this.emitFile({type: "asset", fileName: "lib/peerjs.js", source: packageFile("peerjs", "dist/peerjs.min.js").replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n")});
			this.emitFile({type: "asset", fileName: "lib/LICENSES.txt", source: ["react", "react-dom", "scheduler", ...PEERJS].map(licenseOf).join("\n\n----------\n\n")});
			// The browser loads the demo only after the click on its button, so the service worker does not have these files.
			const demo = WITH_DEMO ? await demoFiles() : {};
			for (const [fileName, source] of Object.entries(demo)) this.emitFile({type: "asset", fileName, source});
			if (PAGE_ADDRESS) this.emitFile({type: "asset", fileName: PREVIEW, source: fs.readFileSync(here(PREVIEW))});
			if (LEGAL_PAGE) this.emitFile({type: "asset", fileName: "legal.html", source: LEGAL_PAGE});
			for (const f of ["LICENSE", "NOTICE.md"]) this.emitFile({type: "asset", fileName: f, source: fs.readFileSync(here(`../${f}`))});
		},
	},
	// All files are final here.
	writeBundle: {order: "post", handler: ({dir}) => writeServiceWorker(dir, PEERJS_FILE)},
};

// `vite build client` builds the server edition. Two modes build an edition without a Ledger server: `--mode static` for a
// page of a 5etools site, and `--mode hosted` for a page of its own.
export default defineConfig(({mode}) => {
	const inSite = mode === "static";
	const hosted = mode === "hosted";
	const isStatic = inSite || hosted;
	return {
		root: here("."),
		base: isStatic ? "./" : "/",
		publicDir: inSite ? "public-static" : hosted ? "public-hosted" : "public",
		plugins: [react(), ...(hosted ? [hostedFiles] : [])],
		define: {"import.meta.env.APP_VERSION": JSON.stringify(buildVersion(JSON.parse(fs.readFileSync(here("../package.json"), "utf8")).version)), "import.meta.env.WITH_DEMO": JSON.stringify(hosted && WITH_DEMO), "import.meta.env.LEGAL_PAGE": JSON.stringify(hosted && LEGAL_PAGE ? "legal.html" : ""), "import.meta.env.PEERJS_FILE": JSON.stringify(hosted ? PEERJS_FILE : "lib/peerjs.js")},
		css: inSite ? {postcss: {plugins: [scopedStyles]}} : {},
		resolve: {alias: [
			{find: "@shared", replacement: here("../shared")},
			{find: "@backend", replacement: here(isStatic ? "src/backend/static.js" : "src/backend/server.js")},
			{find: "@edition", replacement: here(`src/edition/${inSite ? "site" : "own"}.jsx`)},
			{find: "@source", replacement: here(`src/backend/static/${hosted ? "hosted" : "site"}-source.js`)},
			// Without a server, the app runs the API and the data build of the server in the browser. The API gets another
			// HTTP module and no backup routes, and every module of Node is a stand-in.
			...(isStatic ? [
				{find: /^node:.+$/, replacement: here("src/backend/static/node-shims.js")},
				{find: /^\.\/http\.js$/, replacement: here("src/backend/static/http.js")},
				{find: /^\.\/backup-api\.js$/, replacement: here("src/backend/static/no-backup.js")},
			] : []),
		]},
		worker: {format: "es", rolldownOptions: inSite ? {output: siteFiles} : {}},
		server: {
			port: 5173,
			fs: {allow: [here("..")]},
			proxy: {"/api": {target: "http://127.0.0.1:8080", changeOrigin: false}},
		},
		build: {
			outDir: here(inSite ? "dist-static" : hosted ? "dist-hosted" : "dist"),
			rolldownOptions: inSite ? {input: here("ledger.html"), output: siteFiles} : hosted ? {input: here("hosted.html")} : {},
			emptyOutDir: true,
			sourcemap: false,
			chunkSizeWarningLimit: 1200,
		},
	};
});
