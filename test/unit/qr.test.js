// The QR code of the invite link. A reader outside the repository (jsQR) read the symbols of texts up to the longest one,
// and the hashes below are of symbols that it read.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {qrCode} from "../../shared/qr.js";

const hash = text => createHash("sha256").update(qrCode(text).map(row => row.map(Number).join("")).join("\n")).digest("hex").slice(0, 16);
const link = length => "https://example.org/ledger.html#/join/".padEnd(length, "ABCDEFGH234567");
const SAMPLES = {short: "ledger", link: link(500), umlaut: "Gruppe Ümlaut ✓", long: link(2953)};

test("a symbol has the size of the smallest version that takes the text", () => {
	const size = text => qrCode(text).length;
	assert.equal(size("a".repeat(14)), 21); // version 1, level M
	assert.equal(size("a".repeat(15)), 25);
	assert.equal(size(link(500)), 85); // version 17
});

test("a symbol has its three corners", () => {
	const modules = qrCode(link(100));
	const corner = (x0, y0) => Array.from({length: 7}, (_, y) => modules[y0 + y].slice(x0, x0 + 7).map(d => d ? "#" : ".").join(""));
	const expected = ["#######", "#.....#", "#.###.#", "#.###.#", "#.###.#", "#.....#", "#######"];
	const far = modules.length - 7;
	for (const [x, y] of [[0, 0], [far, 0], [0, far]]) assert.deepEqual(corner(x, y), expected);
});

test("the symbols do not change", () => {
	assert.deepEqual(Object.fromEntries(Object.entries(SAMPLES).map(([name, text]) => [name, hash(text)])), {short: "2c67234410c8cb90", link: "cacbebac4d549edf", umlaut: "18233fa64e27cdfc", long: "5b65544f2cf6489d"});
});

test("a long text takes level L, and a longer one has no code", () => {
	assert.equal(qrCode("a".repeat(2953)).length, 177);
	assert.equal(qrCode("a".repeat(2954)), null);
});
