import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {separateStorage} from "../../client/src/lib/test-page.js";

const src = path.resolve(import.meta.dirname, "../../client/src");
const read = file => fs.readFileSync(path.join(src, file), "utf8");

test("test page: all names in the browser storage get a mark", () => {
	const names = [];
	const log = name => {
		names.push(name);
		return name;
	};
	class Storage { getItem (k) { return log(k); } setItem (k, v) { log(`${k}=${v}`); } removeItem (k) { log(k); } }
	class IDBFactory { open (k, version) { return log(`${k}@${version}`); } deleteDatabase (k) { log(k); } }
	class BroadcastChannel { constructor (name) { this.name = log(name); } }
	class LockManager { request (name) { log(name); } }
	const scope = {Storage, IDBFactory, BroadcastChannel, LockManager};
	separateStorage(scope);
	const store = new Storage();
	store.getItem("a");
	store.setItem("b", "1");
	store.removeItem("c");
	new IDBFactory().open("d", 2);
	new IDBFactory().deleteDatabase("e");
	assert.ok(new scope.BroadcastChannel("f") instanceof BroadcastChannel);
	new LockManager().request("g", () => {});
	assert.deepEqual(names, ["test-page:a", "test-page:b=1", "test-page:c", "test-page:d@2", "test-page:e", "test-page:f", "test-page:g"]);
	assert.doesNotThrow(() => separateStorage({}), "a worker has no Storage");
});

test("test page: nothing gets past the marks", () => {
	// The mark must be there before other code runs.
	for (const [file, first] of [["main.jsx", "./lib/test-page.js"], ["backend/static/data-worker.js", "../../lib/test-page.js"]]) {
		assert.equal(/^import .*?"([^"]+)";$/m.exec(read(file))?.[1], first, `${file} imports the module first`);
	}
	// These would need a mark of their own.
	const other = /\bcaches\.|document\.cookie|navigator\.locks\.query|(?:local|session)Storage\.(?:key|clear|length)\b|(?:local|session)Storage\[|indexedDB\.databases|new SharedWorker/;
	const files = fs.readdirSync(src, {recursive: true}).filter(f => /\.jsx?$/.test(f));
	assert.deepEqual(files.filter(f => other.test(read(f))), []);
	// The service worker of the hosted edition has a file of its own. The names of its caches have the folder of the page.
	const worker = read("../hosted-sw.js");
	assert.match(worker, /const PREFIX = `ledger \$\{new URL\(PAGE\)\.pathname\} \| `;/);
	assert.equal(worker.match(/caches\.keys\(\)/g).length, 1, "only ownCaches() reads the names, and it leaves out the ones of other pages");
	const workers = files.filter(f => /new Worker\(/.test(read(f)));
	assert.deepEqual(workers, [path.join("backend", "static.js")], "a new worker needs the import too");
});
