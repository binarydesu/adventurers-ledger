// The addresses of the pages.
import {test} from "node:test";
import assert from "node:assert/strict";
import {parseHash} from "../../client/src/lib/router.js";

test("a damaged link is a page that does not exist, and not an error", () => {
	for (const hash of ["#/join/%E0%A4%A", "#/join/ABC%", "#/c/%zz/sheet"]) assert.equal(parseHash(hash).name, "notfound", hash);
	assert.deepEqual(parseHash("#/join/AB%20C").params, {invite: "AB C"});
	assert.equal(parseHash("").name, "roster");
});
