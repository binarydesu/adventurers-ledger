// A web server for one test: it has two versions of the built page, and it can fail in the ways that a real one does.
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {writeServiceWorker} from "../../scripts/hosted-sw.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";

const TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png"};
const BUILT = path.resolve(import.meta.dirname, "../../client/dist-hosted");
const FOLDER = "/ledger/";

/** A copy of the build with other names and another title, as a later version has them. */
async function makeVersion (dir, number) {
	await fs.cp(BUILT, dir, {recursive: true});
	const [, peerjs] = /"(lib\/peerjs\.js[^"]*)"/.exec(await fs.readFile(path.join(dir, "sw.js"), "utf8"));
	const names = await fs.readdir(path.join(dir, "assets"));
	const renamed = text => names.reduce((all, name) => all.replaceAll(name, `v${number}-${name}`), text);
	for (const name of names) {
		const file = path.join(dir, "assets", name);
		await fs.writeFile(path.join(dir, "assets", `v${number}-${name}`), renamed(await fs.readFile(file, "utf8")));
		await fs.rm(file);
	}
	const page = path.join(dir, "index.html");
	await fs.writeFile(page, renamed(await fs.readFile(page, "utf8")).replace("<title>", `<title>Version ${number}: `));
	writeServiceWorker(dir, peerjs);
}

/**
 * Starts the server. `state` says what it does: `version` is 1 or 2, `test` is the version in the folder "test/" or null,
 * `down` drops every request, `hang` never answers one, `broken` is a function (path) for files that fail, `login` wants Basic Auth, and `age` is how long
 * the browser may use its own copy of the rules data.
 * `asked` has the paths of all requests, without the ones that only ask for the state of a file (HEAD). The rules data and its pictures are in "/5etools/" and, without CORS, in "/closed/".
 */
export async function startVersions (dir) {
	const versions = {1: path.join(dir, "v1"), 2: path.join(dir, "v2")};
	for (const number of [1, 2]) await makeVersion(versions[number], number);
	const data = await writeFixtures(path.join(dir, "data"));
	const state = {version: 1, test: null, down: false, hang: false, broken: () => false, login: false, age: "max-age=600"};
	const asked = [];
	const server = http.createServer(async (req, res) => {
		const {pathname} = new URL(req.url, "http://localhost");
		if (state.down) return req.socket.destroy();
		if (state.hang) return undefined;
		if (req.method !== "HEAD") asked.push(pathname);
		const send = (status, body = "", headers = {}) => {
			res.writeHead(status, {"Cache-Control": "max-age=600", ...headers});
			res.end(body);
		};
		const [, folder, rest] = /^\/([^/]*)\/(.*)$/.exec(pathname) || [];
		if (["5etools", "closed"].includes(folder)) {
			// A picture of any name, so that a test can use many.
			const file = path.join(data, /\/many\//.test(pathname) ? "img/races/TST/Testling.png" : decodeURIComponent(rest));
			const body = await fs.readFile(file).catch(() => null);
			const fileState = body ? {"Content-Length": body.length, "Last-Modified": (await fs.stat(file)).mtime.toUTCString()} : {};
			return send(body ? 200 : 404, body || "", {"Content-Type": TYPES[path.extname(rest)] || "text/plain", "Cache-Control": state.age, ...fileState, ...(folder === "5etools" ? {"Access-Control-Allow-Origin": "*"} : {})});
		}
		if (state.login && req.headers.authorization !== `Basic ${btoa("me:secret")}`) return send(401, "", {"WWW-Authenticate": "Basic realm=\"x\"", "Cache-Control": "no-store"});
		if (!pathname.startsWith(FOLDER)) return send(404);
		const inTest = pathname.startsWith(`${FOLDER}test/`);
		const version = inTest ? state.test : state.version;
		const name = pathname.slice(FOLDER.length + (inTest ? 5 : 0)) || "index.html";
		if (state.broken(pathname)) return send(503);
		const body = version ? await fs.readFile(path.join(versions[version], name)).catch(() => null) : null;
		return send(body ? 200 : 404, body || "Not found", {"Content-Type": TYPES[path.extname(name)] || "text/plain"});
	});
	await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
	const {port} = server.address();
	return {
		state, asked, versions,
		/** The folder with the files of the rules data. */
		files: path.join(data, "data"),
		page: `http://127.0.0.1:${port}${FOLDER}`,
		// Another host for the browser.
		data: `http://localhost:${port}/5etools/`,
		closed: `http://closed.localhost:${port}/closed/`,
		close: () => new Promise(resolve => {
			server.close(resolve);
			server.closeAllConnections();
		}),
	};
}
