// The files of the hosted edition: only a build with WITH_DEMO=1 has the demo and the button for it.
import {test} from "node:test";
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {promisify} from "node:util";

const ROOT = path.resolve(import.meta.dirname, "../..");
const VITE = path.join(ROOT, "node_modules/vite/bin/vite.js");
const DEMO_LINK = "?demo#/c/demo-mara/sheet";

/** Builds the page into a folder of its own: {files, text}. `text` is the page and all its scripts. */
async function build (t, env) {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-hosted-"));
	t.after(() => fs.rm(dir, {recursive: true, force: true}));
	const {WITH_DEMO: _, ...rest} = process.env;
	await promisify(execFile)(process.execPath, [VITE, "build", "client", "--mode", "hosted", "--outDir", dir, "--logLevel", "error"], {cwd: ROOT, env: {...rest, ...env}});
	const files = (await fs.readdir(dir, {recursive: true})).map(name => name.replaceAll(path.sep, "/"));
	const pages = files.filter(name => name === "index.html" || /^assets\/.*\.js$/.test(name));
	return {files, text: (await Promise.all(pages.map(name => fs.readFile(path.join(dir, name), "utf8")))).join("\n")};
}

test("hosted build: without WITH_DEMO, there is no demo and no way to it", async t => {
	const {files, text} = await build(t, {});
	assert.ok(files.includes("index.html"));
	assert.deepEqual(files.filter(name => name.startsWith("demo")), []);
	assert.ok(!text.includes(DEMO_LINK), "the address of the button \"Try the demo\"");
	assert.doesNotMatch(text, /has a demo|content="[^"]*Try the demo/);
});

test("hosted build: with WITH_DEMO=1, the demo and its button are there", async t => {
	const {files, text} = await build(t, {WITH_DEMO: "1"});
	assert.ok(files.includes("demo/start.json") && files.includes("demo/data/class/class-wizard.json"));
	assert.ok(text.includes(DEMO_LINK));
	assert.match(text, /og:description" content="[^"]*Try the demo/);
});
