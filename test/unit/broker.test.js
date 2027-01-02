// The stand-in broker of the browser tests (test/static/broker.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import {once} from "node:events";
import {broker} from "../static/broker.mjs";

test("a browser that leaves in the middle of a message does not stop the broker", async t => {
	let answered;
	const firstAnswer = new Promise((resolve, reject) => {
		answered = {resolve, reject};
	});
	const server = http.createServer((req, res) => broker(req, res, "nobody").then(answered.resolve, answered.reject));
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => server.close());
	const {port} = server.address();

	const socket = net.connect(port, "127.0.0.1");
	const [[req]] = await Promise.all([
		once(server, "request"),
		new Promise(resolve => socket.write("POST /broker HTTP/1.1\r\nHost: localhost\r\nContent-Length: 100\r\n\r\nhalf", resolve)),
	]);
	assert.equal(req.method, "POST");
	socket.destroy();
	await firstAnswer;

	const response = await fetch(`http://127.0.0.1:${port}/broker`, {method: "POST", body: "{}"});
	assert.equal(response.status, 404, "the broker still answers, and nobody has this id");
});
