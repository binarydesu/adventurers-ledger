// What differs between the editions for the monkey: how to start one, and how to look into its storage.
import {spawn} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {useBroker} from "../hosted/broker.mjs";
import {ACCOUNT, HEADERS} from "../helpers/server.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const READY = 30_000;

/** Runs in the page: the documents of the characters and the parties in the storage of the browser, the oldest first. */
function storedInBrowser () {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open("adventurers-ledger");
		open.onerror = () => reject(open.error);
		open.onsuccess = () => {
			const db = open.result;
			if (!db.objectStoreNames.contains("rows")) return resolve({characters: [], parties: []});
			const all = db.transaction("rows").objectStore("rows").getAll();
			all.onsuccess = () => {
				db.close();
				const byAge = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
				const docs = kind => all.result.filter(r => r.doc && r.key.startsWith(`${kind}/`)).map(r => r.doc).sort(byAge);
				resolve({characters: docs("characters").filter(c => !c.deletedAt).map(({id, data}) => ({id, data})), parties: docs("parties").map(({id}) => ({id}))});
			};
		};
	});
}

async function storedOnServer (page) {
	const get = async url => (await page.request.get(new URL(url, page.url()).href, {headers: HEADERS})).json();
	const {characters = []} = await get("/api/characters");
	const {parties = []} = await get("/api/parties");
	const documents = await Promise.all(characters.map(async ({id}) => ({id, data: (await get(`/api/characters/${id}`)).character?.data})));
	return {characters: documents, parties: parties.map(({id}) => ({id}))};
}

/** The rules data of the hosted edition come from the second server (test/hosted/hosted-server.mjs). */
async function chooseData (page, {port, home}) {
	await page.goto(home);
	await page.getByLabel("Address of the 5etools copy").fill(`http://127.0.0.1:${port + 1}/5etools/`);
	await page.getByRole("button", {name: "Use this data"}).click();
	await page.getByText("No characters yet.").waitFor();
}

async function signIn (page, {home}) {
	const made = await page.request.post(new URL("/api/setup", home).href, {headers: HEADERS, data: ACCOUNT});
	if (!made.ok()) await page.request.post(new URL("/api/login", home).href, {headers: HEADERS, data: ACCOUNT});
}

/**
 * - `avoid`: buttons that end the walk, because nothing in the page leads back.
 * - `fresh`: each walk needs a server of its own, because the server keeps the characters.
 * - `direct`: the browsers of a party connect directly, so a walk can have a player beside the DM.
 */
export const EDITIONS = {
	static: {
		port: 8298, build: "client/dist-static/ledger.html", script: "test/static/site-server.mjs", address: "/ledger.html", direct: true, avoid: [],
		stored: page => page.evaluate(storedInBrowser), prepare: async () => {},
	},
	hosted: {
		port: 8496, build: "client/dist-hosted/index.html", script: "test/hosted/hosted-server.mjs", address: "/adventurers-ledger/", direct: true,
		avoid: [/ Game data$/], stored: page => page.evaluate(storedInBrowser), prepare: chooseData, joinNet: useBroker,
	},
	server: {
		port: 8699, build: "client/dist/index.html", script: "test/e2e/start-server.mjs", address: "/", fresh: true, avoid: [/ Sign out$/, / Users$/, / Admin$/, /^a gamemaster$/],
		stored: storedOnServer, prepare: signIn,
	},
};

/** Starts the web server of an edition. `home` is the address of the app. */
export async function serve (name, slot = 0) {
	const edition = EDITIONS[name];
	await fs.access(path.join(ROOT, edition.build)).catch(() => {
		throw new Error(`${edition.build} is missing. Run: npm run build${name === "server" ? "" : `:${name}`}`);
	});
	const port = edition.port + slot * 2;
	const home = `http://127.0.0.1:${port}${edition.address}`;
	const up = () => fetch(home).then(res => res.ok, () => false);
	if (await up()) throw new Error(`Port ${port} is in use`);
	const folders = name === "static" && process.env.FIVETOOLS_DIR ? ["stand-in", process.env.FIVETOOLS_DIR] : [];
	const child = spawn(process.execPath, [path.join(ROOT, edition.script), ...folders], {env: {...process.env, E2E_PORT: String(port)}, stdio: ["ignore", "ignore", "inherit", "ipc"]});
	const ended = new Promise(resolve => child.once("exit", resolve));
	const stop = async () => {
		child.kill();
		await ended;
	};
	for (const end = Date.now() + READY; !await up();) {
		if (Date.now() > end || child.exitCode !== null) {
			await stop();
			throw new Error(`The server of the ${name} edition does not start`);
		}
		await new Promise(resolve => setTimeout(resolve, 100));
	}
	return {...edition, name, port, home, stop};
}
