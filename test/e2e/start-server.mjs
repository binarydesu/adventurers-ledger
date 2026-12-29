// Starts the app with synthetic data and fresh storage for end-to-end tests.
import {rmSync} from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-e2e-"));
const end = () => {
	rmSync(root, {recursive: true, force: true});
	process.exit(0);
};
// The worker of the tests stops this server with a signal. After a crash of the worker, the channel to it closes.
for (const event of ["SIGTERM", "SIGINT", "disconnect"]) process.once(event, end);
process.env.FIVETOOLS_DIR = await writeFixtures(path.join(root, "5etools"));
process.env.STORAGE_DIR = path.join(root, "storage");
process.env.PORT = process.env.E2E_PORT || "8099";
process.env.HOST = "127.0.0.1";
process.env.LOG_REQUESTS = "false";
process.env.STATIC_DIR = path.resolve(import.meta.dirname, "../../client/dist");
// One user of the tests, on one computer, makes more parties, and brings more characters into them, than the limits of the server allow.
const {RateLimiter} = await import("../../server/http.js");
const {take} = RateLimiter.prototype;
RateLimiter.prototype.take = function (key, capacity, ...rest) {
	return take.call(this, key, /^(?:join|join-ip|partycreate):/.test(key) ? capacity * 10 : capacity, ...rest);
};
await import("../../server/index.js").then(async m => (await m.createServer()).start());
