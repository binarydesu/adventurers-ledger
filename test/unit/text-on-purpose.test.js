// The list of the values that stay text on purpose: each has one of the reasons, and the count uses it.
import {test} from "node:test";
import assert from "node:assert/strict";
import {allReasons, REASONS, reasonFor} from "../helpers/text-on-purpose.mjs";
import {MORE} from "../helpers/rule-coverage.mjs";
import {PROMISES} from "../../shared/engine/promises.js";

/** The values of promises.js, and the ones that the count finds in another way. */
const KINDS = new Set([...Object.keys(PROMISES), ...Object.keys(MORE.kinds), "uses", "spell", "action", "bonusAction", "reaction", "healing", "higherLevel", "spellDamage"]);

test("each entry has a name, a source, a kind that the count knows, and one of the reasons", () => {
	assert.ok(allReasons().length);
	for (const {key, kind, reason} of allReasons()) {
		assert.match(key, /^[^|A-Z]+\|[^|A-Z]+$/);
		assert.ok(KINDS.has(kind), `${key}: ${kind}`);
		assert.ok(Object.hasOwn(REASONS, reason), `${key}: ${reason}`);
	}
});

test("a reason counts for one kind of one feature in one book", () => {
	const [{key, kind, reason}] = allReasons();
	const [name, source] = key.split("|");
	assert.equal(reasonFor({name: name.toUpperCase(), source}, kind), reason);
	assert.equal(reasonFor({name, source: "other"}, kind), null);
	assert.equal(reasonFor({name, source}, "no kind"), null);
	assert.equal(reasonFor({name: "constructor", source: "x"}, kind), null);
});
