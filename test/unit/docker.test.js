// The build stage of the Docker image copies only some folders. A file that the build needs must be one of them.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("docker: the build stage has each file that the Vite config imports", () => {
	const copied = [...read("Dockerfile").split("RUN npm run build")[0].matchAll(/^COPY (.+) \S+$/gm)].flatMap(m => m[1].split(" "));
	const seen = new Set();
	const visit = file => {
		if (seen.has(file)) return;
		seen.add(file);
		for (const [, target] of read(file).matchAll(/^import [^"]*"(\.[^"]+)"/gm)) visit(path.posix.join(path.posix.dirname(file), target));
	};
	visit("client/vite.config.js");
	assert.ok(seen.size > 1);
	assert.deepEqual([...seen].filter(file => !copied.some(c => file === c || file.startsWith(`${c}/`))), []);
});
