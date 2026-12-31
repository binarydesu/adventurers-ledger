// How a connection over PeerJS fails: the pages say what the reader can do, so the reason must be right. The stand-in
// has only the part of the library that peer.js uses. test/hosted has the real library.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createTransport} from "../../client/src/backend/static/peer.js";

/** A broker that `peer` describes: whether it answers, and whether the browser of the DM answers after that. */
function withPeers (t, {broker = true, dm = false, failsAfter = 0, lost = false, error = null} = {}) {
	t.mock.timers.enable({apis: ["setTimeout"]});
	const made = [];
	class Emitter {
		handlers = {};

		on (name, fn) {
			(this.handlers[name] ||= []).push(fn);
		}

		emit (name, value) {
			for (const fn of this.handlers[name] || []) fn(value);
		}
	}
	class Connection extends Emitter {
		peerConnection = {remoteDescription: dm ? {sdp: ""} : null, addEventListener () {}};

		close () {
			this.peerConnection = null;
		}
	}
	globalThis.Peer = class extends Emitter {
		destroyed = false;
		disconnected = false;
		reconnects = 0;

		constructor () {
			super();
			made.push(this);
			queueMicrotask(() => {
				if (broker) this.emit("open");
				if (error) this.emit("error", Object.assign(new Error(error), {type: error}));
				if (lost) this.lose();
			});
		}

		lose () {
			this.disconnected = true;
			this.emit("error", Object.assign(new Error("Lost connection to server."), {type: "network"}));
			this.emit("disconnected");
		}

		reconnect () {
			this.reconnects++;
			this.disconnected = false;
		}

		connect () {
			const connection = this.connection = new Connection();
			// The browser gives up. PeerJS says it, and then it lets go of the WebRTC connection.
			if (failsAfter) setTimeout(() => {
				if (this.destroyed) return;
				connection.emit("error", Object.assign(new Error("Negotiation failed."), {type: "negotiation-failed"}));
				connection.close();
			}, failsAfter * 1000);
			return connection;
		}

		destroy () {
			this.destroyed = true;
			this.connection?.close();
		}
	};
	t.after(() => delete globalThis.Peer);
	return made;
}

/** Let the time pass, and all that waits for it. */
async function pass (t, seconds) {
	for (let i = 0; i < seconds; ++i) {
		await new Promise(resolve => setImmediate(resolve));
		t.mock.timers.tick(1000);
	}
	await new Promise(resolve => setImmediate(resolve));
}

async function reasonOf (t, options) {
	const made = withPeers(t, options);
	const failed = createTransport("https://site.example/").connect("table").then(() => assert.fail("it connected"), e => e);
	await pass(t, 27);
	assert.ok(made.every(peer => peer.destroyed));
	return (await failed).reason;
}

test("the DM answers and no direct way opens: the reason is the network", async t => {
	assert.equal(await reasonOf(t, {dm: true}), "blocked");
});
test("the browser gives up before the time is over: the reason is the network too", async t => {
	assert.equal(await reasonOf(t, {dm: true, failsAfter: 15}), "blocked");
});
test("the browser gives up at once: there is a second try, and the reason is the network", async t => {
	const made = withPeers(t, {dm: true, failsAfter: 1});
	const failed = createTransport("https://site.example/").connect("table").catch(e => e);
	await pass(t, 4);
	const {reason, type} = await failed;
	assert.deepEqual([reason, made.length], ["blocked", 2]);
	assert.equal(type, undefined, "a type is an answer of the broker, and the player could not join later");
});
test("the broker does not answer: the reason is the broker", async t => {
	assert.equal(await reasonOf(t, {broker: false}), "broker");
});
test("the broker refuses the connection: the reason is the broker", async t => {
	assert.equal(await reasonOf(t, {broker: false, error: "network"}), "broker");
});
test("nobody has the table open: no reason of the network or the broker", async t => {
	assert.equal(await reasonOf(t, {error: "peer-unavailable"}), undefined);
});
test("the browser of the DM never answers: no reason either", async t => {
	assert.equal(await reasonOf(t, {}), undefined);
});

async function listen (t, options) {
	const made = withPeers(t, options);
	const events = [];
	await createTransport("https://site.example/").listen("table", {onLine () {}, onOpen: () => events.push("open"), onEnd: () => events.push("end")});
	return {made, events};
}

test("the DM hears after 10 seconds that the broker is silent or away", async t => {
	for (const lost of [false, true]) {
		const {made, events} = await listen(t, {broker: false, lost});
		await pass(t, 9);
		assert.deepEqual(events, []);
		await pass(t, 2);
		assert.deepEqual(events, ["end"]);
		assert.equal(made[0].destroyed, true);
		t.mock.timers.reset();
	}
});
test("an open table stays when the broker goes away later", async t => {
	const {made, events} = await listen(t);
	await pass(t, 1);
	made[0].lose();
	await pass(t, 30);
	assert.deepEqual([events, made[0].destroyed, made[0].reconnects], [["open"], false, 1]);
});
