// The server of the browser tests of the server edition. Each file with tests has a server of its own with empty storage,
// so the files run at the same time, in any order, and alone.
import {spawn} from "node:child_process";
import path from "node:path";
import {expect, test} from "@playwright/test";

/** Each worker of Playwright has a port of its own. The configuration takes it for the address of the pages. */
export const PORT = Number(process.env.E2E_PORT || 8099) + Number(process.env.TEST_PARALLEL_INDEX || 0);

export const ACCOUNT = {username: "gamemaster", password: "correct horse battery staple"};
export const HEADERS = {"X-Requested-With": "ledger"};

const up = () => fetch(`http://127.0.0.1:${PORT}/api/health`).then(res => res.ok, () => false);

async function startServer () {
	if (await up()) throw new Error(`Port ${PORT} is in use. Set E2E_PORT to another port.`);
	// The channel "ipc" ends with this process. So the server ends too, also after a crash of the worker.
	const child = spawn(process.execPath, [path.resolve(import.meta.dirname, "../e2e/start-server.mjs")], {env: {...process.env, E2E_PORT: String(PORT)}, stdio: ["ignore", "ignore", "inherit", "ipc"]});
	const ended = new Promise(resolve => child.once("exit", resolve));
	await expect.poll(() => child.exitCode === null ? up() : "ended", {message: `The server starts on port ${PORT}`, timeout: 30_000, intervals: [100]}).toBe(true);
	return async () => {
		child.kill();
		await ended;
	};
}

/** Call it at the top of a file with tests. */
export function useServer () {
	let stop;
	test.beforeAll(async () => {
		stop = await startServer();
	});
	test.afterAll(() => stop?.());
}
