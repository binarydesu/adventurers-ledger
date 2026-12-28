// The outbound request guard for the data source: blocked address forms, redirects, credentials
// on redirects, decompression and size limits. All servers in these tests run on 127.0.0.1.
import {test} from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import {isBlockedAddress, safeFetch, guardedLookup, assertAllowedHost} from "../../server/data/net-guard.js";

test("link-local, unspecified, multicast and metadata addresses are blocked in every notation", () => {
	for (const a of [
		"169.254.169.254", "169.254.10.10", "0.0.0.0", "0.1.2.3", "224.0.0.1", "255.255.255.255", "100.100.100.200",
		"::", "::ffff:169.254.169.254", "::ffff:a9fe:a9fe", "[::ffff:a9fe:a9fe]", "0:0:0:0:0:ffff:a9fe:a9fe",
		"::ffff:0:a9fe:a9fe", "::a9fe:a9fe", "::169.254.10.10", "64:ff9b::a9fe:a9fe", "64:ff9b::169.254.169.254",
		"2002:a9fe:a9fe::1", "2001:0:4136:e378:8000:63bf:3fff:fdd2", "fe80::1", "fe80::1%eth0", "febf::1",
		"ff02::1", "fd00:ec2::254", "fd20:ce::254", "not an address",
	]) assert.equal(isBlockedAddress(a), true, a);
});

test("the local network, the same machine and public addresses stay allowed", () => {
	for (const a of [
		"127.0.0.1", "::1", "10.0.0.5", "172.16.4.2", "192.168.1.10", "100.64.1.2", "8.8.8.8", "185.199.108.133",
		"::ffff:192.168.1.10", "fd12:3456::1", "2001:db8::1", "2606:50c0:8000::154", "64:ff9b::808:808",
	]) assert.equal(isBlockedAddress(a), false, a);
});

test("host checks: IP literals and names", async () => {
	await assert.rejects(assertAllowedHost("169.254.10.10"), /not allowed/);
	await assert.rejects(assertAllowedHost("[::ffff:a9fe:a9fe]"), /not allowed/);
	await assertAllowedHost("127.0.0.1");
	await assertAllowedHost("localhost");
	await new Promise((resolve, reject) => guardedLookup("169.254.10.10", {}, (err) => (err?.code === "EADDRBLOCKED" ? resolve() : reject(new Error("not blocked")))));
	await new Promise((resolve, reject) => guardedLookup("localhost", {all: true}, (err, list) => (!err && list.length ? resolve() : reject(err || new Error("no address")))));
});

/** A local HTTP server; handler(req, res). Returns {url, close, seen}. */
async function serve (handler) {
	const seen = [];
	const server = http.createServer((req, res) => {
		seen.push({url: req.url, headers: req.headers, auth: req.headers.authorization || null});
		handler(req, res);
	});
	await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
	return {url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise(resolve => server.close(resolve))};
}

test("redirects are checked again; a redirect to a blocked address fails before any connection", async () => {
	const s = await serve((req, res) => {
		res.writeHead(302, {Location: "http://169.254.10.10:9/data/class/index.json"});
		res.end();
	});
	try {
		await assert.rejects(safeFetch(`${s.url}/start`), e => e.code === "EADDRBLOCKED");
		const mapped = await serve((req, res) => {
			res.writeHead(301, {Location: "http://[::ffff:a9fe:a9fe]:9/x"});
			res.end();
		});
		await assert.rejects(safeFetch(`${mapped.url}/start`), e => e.code === "EADDRBLOCKED");
		await mapped.close();
		await assert.rejects(safeFetch("http://169.254.10.10:9/x"), e => e.code === "EADDRBLOCKED");
		await assert.rejects(safeFetch("file:///etc/passwd"), /Only http and https/);
	} finally {
		await s.close();
	}
});

test("credentials stay with their origin, and redirect loops end", async () => {
	const other = await serve((req, res) => {
		res.writeHead(200, {"Content-Type": "application/json"});
		res.end("{}");
	});
	const first = await serve((req, res) => {
		if (req.url === "/same") {
			res.writeHead(307, {Location: "/final"});
			return res.end();
		}
		if (req.url === "/final") {
			res.writeHead(302, {Location: `${other.url}/elsewhere`});
			return res.end();
		}
		if (req.url === "/loop") {
			res.writeHead(302, {Location: "/loop"});
			return res.end();
		}
		res.writeHead(404);
		res.end();
	});
	try {
		const r = await safeFetch(`${first.url}/same`, {headers: {Authorization: "Basic dXNlcjpwYXNz", "X-Api-Key": "secret", "User-Agent": "test"}, siteHeaders: {"If-None-Match": "own"}});
		assert.equal(r.status, 200);
		assert.equal(first.seen.find(x => x.url === "/final").auth, "Basic dXNlcjpwYXNz", "same origin keeps the credentials");
		assert.equal(other.seen[0].auth, null, "another origin does not get them");
		assert.deepEqual(["x-api-key", "if-none-match", "user-agent"].map(k => other.seen[0].headers[k]), [undefined, undefined, "test"]);
		assert.equal(first.seen.find(x => x.url === "/final").headers["x-api-key"], "secret");
		await assert.rejects(safeFetch(`${first.url}/loop`), /Too many redirects/);
	} finally {
		await first.close();
		await other.close();
	}
});

test("compressed answers are decoded, and the size limit counts the decoded bytes", async () => {
	const json = JSON.stringify({class: Array.from({length: 50}, (_, i) => ({name: `Class ${i}`}))});
	const bomb = zlib.gzipSync(Buffer.alloc(5 * 1024 * 1024));
	const s = await serve((req, res) => {
		if (req.url === "/gz") {
			res.writeHead(200, {"Content-Type": "application/json", "Content-Encoding": "gzip"});
			return res.end(zlib.gzipSync(json));
		}
		if (req.url === "/br") {
			res.writeHead(200, {"Content-Type": "application/json", "Content-Encoding": "br"});
			return res.end(zlib.brotliCompressSync(json));
		}
		res.writeHead(200, {"Content-Encoding": "gzip"});
		res.end(bomb);
	});
	try {
		assert.equal((await safeFetch(`${s.url}/gz`)).buf.toString(), json);
		assert.equal((await safeFetch(`${s.url}/br`)).buf.toString(), json);
		await assert.rejects(safeFetch(`${s.url}/bomb`, {maxBytes: 1024 * 1024}), /too large/);
	} finally {
		await s.close();
	}
});
