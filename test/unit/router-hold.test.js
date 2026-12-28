// The page stays while something on it is not saved, and the last click on a link counts after that.
import {test} from "node:test";
import assert from "node:assert/strict";

const listeners = [];
const location = {hash: "#/party/p/initiative"};
globalThis.window = {location, addEventListener: (_, fn) => listeners.push(fn), removeEventListener () {}, history: {pushState: (a, b, hash) => (location.hash = hash)}};
const {holdPage} = await import("../../client/src/lib/router.js");
/** The event of the browser after a new address. Returns whether the pages hear of it. */
const event = () => {
	let heard = true;
	listeners[0]({stopImmediatePropagation: () => (heard = false)});
	return heard;
};
const go = hash => {
	location.hash = hash;
	return event();
};

test("a page that is held stays until its answer, and the last link counts", () => {
	const leaves = [];
	const release = holdPage(leave => leaves.push(leave));
	assert.deepEqual([go("#/a"), location.hash], [false, "#/party/p/initiative"]);
	assert.equal(go("#/b"), false);
	leaves[0]();
	assert.deepEqual([location.hash, event()], ["#/b", true]);
	leaves[1]();
	assert.equal(location.hash, "#/b", "the second answer changes nothing");
	release();
});

test("a click whose event is still on its way is not lost", () => {
	const leaves = [];
	holdPage(leave => leaves.push(leave));
	go("#/a");
	location.hash = "#/new";
	leaves[0]();
	assert.deepEqual([location.hash, event()], ["#/new", true]);
});

test("a page that holds itself while a new address is on its way goes there after the answer", () => {
	go("#/party/p/initiative");
	const leaves = [];
	location.hash = "#/party/p/notes"; // the click also changed the list, so the page holds itself before the event comes
	const release = holdPage(leave => leaves.push(leave));
	assert.deepEqual([event(), location.hash], [false, "#/party/p/initiative"]);
	leaves[0]();
	assert.deepEqual([location.hash, event()], ["#/party/p/notes", true]);
	release();
});
