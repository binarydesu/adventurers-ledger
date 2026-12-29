// Shutdown: an open live connection of a party page must not keep the server alive.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import net from "node:net";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";

let fixtures;
before(async () => {
	fixtures = await writeFixtures(await tempDir("ledger-sd-fx-"));
});

const within = (promise, ms) => {
	let timer;
	return Promise.race([
		promise.then(() => true),
		new Promise(resolve => {
			timer = setTimeout(() => resolve(false), ms);
		}),
	]).finally(() => clearTimeout(timer));
};

/** A port that is free now. The start command takes no port 0. */
const freePort = () => new Promise(resolve => {
	const probe = net.createServer().listen(0, "127.0.0.1", () => {
		const {port} = probe.address();
		probe.close(() => resolve(port));
	});
});

/** Create an admin and a party, and open the live connection of the party as a browser page does. */
async function openLiveConnection (base, token) {
	let cookie = null;
	const send = async (url, body) => {
		const res = await fetch(base + url, {method: "POST", headers: {"X-Requested-With": "ledger", "Content-Type": "application/json", ...(cookie ? {Cookie: cookie} : {})}, body: JSON.stringify(body)});
		cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
		return res.json();
	};
	await send("/api/setup", {username: "gamemaster", password: "correct horse battery", ...(token ? {token} : {})});
	const {party} = await send("/api/parties", {name: "Night Watch", ruleset: "2024"});
	const events = await fetch(`${base}/api/parties/${party.id}/events`, {headers: {Cookie: cookie}});
	assert.equal(events.status, 200);
	const reader = events.body.getReader();
	await reader.read();
	/** Resolves when the server has ended the stream. */
	const ended = (async () => {
		try {
			while (!(await reader.read()).done);
		} catch { /* a cut connection ends the stream too */ }
	})();
	return {ended, cancel: () => reader.cancel().catch(() => {})};
}

test("stop() ends live connections and returns soon, also when it is called twice", async () => {
	process.env.FIVETOOLS_DIR = fixtures;
	const storageDir = await tempDir("ledger-sd-st-");
	const cfg = {...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(fixtures, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	const app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	const live = await openLiveConnection(`http://127.0.0.1:${addr.port}`);
	try {
		const first = app.stop();
		const second = app.stop();
		assert.equal(await within(Promise.all([first, second]), 3000), true, "the server did not stop");
		assert.equal(await within(live.ended, 1000), true, "the live connection stayed open");
		assert.equal(app.server.listening, false);
	} finally {
		await live.cancel();
		app.server.closeAllConnections();
	}
});

test("the process ends on Ctrl+C while a party page is open, also when Ctrl+C comes again", {skip: process.platform === "win32" && "Windows cannot send SIGINT to a child process"}, async () => {
	const storageDir = await tempDir("ledger-sd-st-");
	const script = fileURLToPath(new URL("../../server/index.js", import.meta.url));
	const port = await freePort();
	const child = spawn(process.execPath, [script], {env: {...process.env, FIVETOOLS_DIR: fixtures, STORAGE_DIR: storageDir, PORT: String(port), HOST: "127.0.0.1", LOG_REQUESTS: "false"}});
	let output = "";
	child.stdout.on("data", d => (output += d));
	child.stderr.on("data", d => (output += d));
	const exited = new Promise(resolve => child.on("exit", resolve));
	try {
		for (let i = 0; i < 200 && !output.includes("listening on"); ++i) await new Promise(resolve => setTimeout(resolve, 50));
		assert.match(output, /listening on/, "the server did not start");
		// The first account needs the setup token that the server prints.
		const token = /setup token: (\S+)/.exec(output)?.[1];
		const live = await openLiveConnection(`http://127.0.0.1:${port}`, token);
		for (let i = 0; i < 12; ++i) child.kill("SIGINT");
		assert.equal(await within(exited, 5000), true, `the process did not end: ${output}`);
		assert.equal(await exited, 0);
		assert.doesNotMatch(output, /MaxListenersExceededWarning/);
		await live.cancel();
	} finally {
		child.kill("SIGKILL");
	}
});
