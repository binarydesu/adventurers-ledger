// Development mode: API server with auto-restart (port 8080) + Vite dev server with hot reload (port 5173).
// Usage: npm run dev   (set FIVETOOLS_DIR or FIVETOOLS_URL, or configure the data source in the admin page)

import {spawn} from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const env = {...process.env, STORAGE_DIR: process.env.STORAGE_DIR || path.join(root, "storage-dev"), HOST: process.env.HOST || "127.0.0.1", PORT: "8080"};

const procs = [
	spawn(process.execPath, ["--watch-path=server", "--watch-path=shared", "server/index.js"], {cwd: root, env, stdio: "inherit"}),
	spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "client", "--host", "127.0.0.1"], {cwd: root, env, stdio: "inherit"}),
];

let stopping = false;
function stop (code = 0) {
	if (stopping) return;
	stopping = true;
	for (const p of procs) if (p.exitCode == null) p.kill("SIGTERM");
	setTimeout(() => process.exit(code), 500);
}
for (const p of procs) p.on("exit", c => stop(c ?? 0));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
console.log("Dev servers starting: open http://127.0.0.1:5173 (API on :8080). Press Ctrl+C to stop.");
