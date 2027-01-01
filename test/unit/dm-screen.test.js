// When the page is a panel of the DM Screen of a 5etools site (client/src/lib/dm-screen.js).
import test from "node:test";
import assert from "node:assert/strict";
import {inDmScreen} from "../../client/src/lib/dm-screen.js";

const framed = location => ({parent: {location}});

test("only a frame in the DM Screen counts", () => {
	assert.equal(inDmScreen(framed({pathname: "/5etools/dmscreen.html"})), true);
	assert.equal(inDmScreen(framed({pathname: "/dmscreen"})), true);
	assert.equal(inDmScreen(framed({pathname: "/portal.html"})), false);
	const alone = {location: {pathname: "/dmscreen.html"}};
	alone.parent = alone;
	assert.equal(inDmScreen(alone), false);
});

test("a page of another host keeps its address, and the header stays", () => {
	const other = {get pathname () {
		throw new DOMException("Blocked a frame", "SecurityError");
	}};
	assert.equal(inDmScreen(framed(other)), false);
});
