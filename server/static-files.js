// The files of the built client. An address without a file, such as /party/1, gives the page of the app.

import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";

const MIME = {
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
	".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

/** The names of the files in /assets/ change with their content. */
const isAsset = name => name.startsWith("/assets/");

function refuse (res, status, text = null) {
	res.writeHead(status, text === null ? {} : {"Content-Type": "text/plain"});
	res.end(text ?? undefined);
}

/** The path in clear text, or null for one that is broken. */
function decodePath (pathname) {
	try {
		const name = decodeURIComponent(pathname);
		return name.includes("\0") ? null : name;
	} catch {
		return null;
	}
}

function headersOf (name, file, size) {
	return {
		"Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
		"Content-Length": size,
		"Cache-Control": isAsset(name) ? "public, max-age=31536000, immutable" : "no-cache",
		...(path.basename(file) === "sw.js" ? {"Service-Worker-Allowed": "/"} : {}),
	};
}

/** Returns `serve(req, res, pathname)` for the files in `root`. */
export function staticFiles (root) {
	const indexFile = path.join(root, "index.html");
	const isBuilt = fsSync.existsSync(indexFile);
	return async (req, res, pathname) => {
		if (!isBuilt) return refuse(res, 404, "Client not built. Run: npm run build");
		const name = decodePath(pathname);
		if (name === null) return refuse(res, 400);
		let file = path.resolve(root, `.${name}`);
		if (!file.startsWith(root + path.sep) && file !== root) return refuse(res, 403);
		let stat = await fs.stat(file).catch(() => null);
		if (!stat || stat.isDirectory()) {
			if (isAsset(name) || path.extname(name)) return refuse(res, 404, "Not found");
			file = indexFile;
			stat = await fs.stat(file);
		}
		res.writeHead(200, headersOf(name, file, stat.size));
		if (req.method === "HEAD") return res.end();
		fsSync.createReadStream(file).pipe(res);
	};
}
