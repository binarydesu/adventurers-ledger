// The files of an index can load in any order. The lists of the rules data keep the order of the index.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";

test("the files of an index come in the order of the index", async () => {
	const loader = new DataLoader({dir: "/nowhere"});
	const files = {A: "class-a.json", B: "class-b.json", C: "class-c.json"};
	const wait = {"class-a.json": 30, "class-b.json": 1, "class-c.json": 10};
	loader.loadJson = async file => {
		if (file === "class/index.json") return files;
		const name = file.slice("class/".length);
		await new Promise(done => setTimeout(done, wait[name]));
		return {name};
	};
	assert.deepEqual((await loader.loadIndexed("class")).map(f => f.name), Object.values(files));
});
