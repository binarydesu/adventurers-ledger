// The queue that saves a form by itself: client/src/lib/autosave.js.
import test from "node:test";
import assert from "node:assert/strict";
import {createAutosave} from "../../client/src/lib/autosave.js";

function setup (t, answer = async () => ({})) {
	t.mock.timers.enable({apis: ["setTimeout"]});
	const sent = [];
	const states = [];
	const saved = [];
	const queue = createAutosave({
		send: fields => {
			sent.push(fields);
			return answer(fields, sent.length);
		},
		onState: state => states.push(state),
		onSaved: (fields, result) => saved.push([fields, result]),
	});
	return {queue, sent, states, saved, last: () => states.at(-1)};
}
const settled = () => new Promise(resolve => setImmediate(resolve));
const failure = status => Object.assign(new Error(`status ${status}`), {status});

test("changes within the delay go out as one request", async t => {
	const {queue, sent, last} = setup(t);
	queue.change({name: "a"}, 600);
	queue.change({name: "ab"}, 600);
	queue.change({playersAddItems: false}, 600);
	assert.equal(sent.length, 0);
	assert.equal(queue.waiting(), true);
	t.mock.timers.tick(600);
	await settled();
	assert.deepEqual(sent, [{name: "ab", playersAddItems: false}]);
	assert.equal(last().status, "saved");
	assert.equal(queue.waiting(), false);
});

test("one request runs at a time, and a change during it goes out after it", async t => {
	let release;
	const {queue, sent, saved, last} = setup(t, (fields, n) => (n === 1 ? new Promise(resolve => {
		release = resolve;
	}) : Promise.resolve("second")));
	queue.change({name: "a"}, 0);
	t.mock.timers.tick(0);
	queue.change({name: "ab"}, 0);
	t.mock.timers.tick(0);
	assert.equal(sent.length, 1);
	release("first");
	await settled();
	assert.deepEqual(sent, [{name: "a"}, {name: "ab"}]);
	assert.deepEqual(saved.map(([, result]) => result), ["first", "second"]);
	assert.equal(last().status, "saved");
});

test("flush sends at once", async t => {
	const {queue, sent} = setup(t);
	queue.change({name: "a"}, 600);
	queue.flush();
	await settled();
	assert.deepEqual(sent, [{name: "a"}]);
});

test("after a failure the change stays, and a retry or the next change sends it", async t => {
	const {queue, sent, last} = setup(t, async (fields, n) => {
		if (n < 3) throw failure(0);
		return {};
	});
	queue.change({name: "a"}, 0);
	t.mock.timers.tick(0);
	await settled();
	assert.equal(last().status, "error");
	assert.equal(last().message, "status 0");
	assert.equal(queue.waiting(), true);
	queue.change({playersAddItems: false}, 0);
	t.mock.timers.tick(0);
	await settled();
	assert.deepEqual(sent[1], {name: "a", playersAddItems: false});
	queue.flush();
	await settled();
	assert.deepEqual(sent[2], {name: "a", playersAddItems: false});
	assert.equal(last().status, "saved");
});

test("a change that the server refuses is dropped, so that it does not block the next ones", async t => {
	const {queue, sent, last} = setup(t, async (fields, n) => {
		if (n === 1) throw failure(400);
		return {};
	});
	queue.change({ruleset: "2014"}, 0);
	t.mock.timers.tick(0);
	await settled();
	assert.equal(last().status, "error");
	assert.deepEqual(last().dropped, ["ruleset"]);
	assert.equal(queue.waiting(), false);
	queue.change({name: "a"}, 0);
	t.mock.timers.tick(0);
	await settled();
	assert.deepEqual(sent[1], {name: "a"});
});

test("a held back field is not sent", async t => {
	const {queue, sent} = setup(t);
	queue.change({name: "a"}, 600);
	queue.hold("name");
	t.mock.timers.tick(600);
	await settled();
	assert.equal(sent.length, 0);
});

test("cancel drops what waits", async t => {
	const {queue, sent} = setup(t);
	queue.change({name: "a"}, 600);
	queue.cancel();
	t.mock.timers.tick(600);
	await settled();
	assert.equal(sent.length, 0);
	assert.equal(queue.waiting(), false);
});
