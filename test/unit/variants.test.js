// The variants of the rules of a party: only known kinds and values go through.
import {test} from "node:test";
import assert from "node:assert/strict";
import {VARIANTS, areVariants, readVariants} from "../../shared/variants.js";
import en from "../../client/src/i18n/en.js";

test("untrusted data gives only the known variants", () => {
	assert.deepEqual(readVariants({skills: "tlotrr", spells: "points", rests: "never", other: "x", constructor: "y"}), {skills: "tlotrr", spells: "points"});
	for (const bad of [null, undefined, "tlotrr", [], {}, {skills: {}}, {skills: "constructor"}, Object.create({skills: "tlotrr"})]) assert.equal(readVariants(bad), null);
	for (const good of [null, {}, {skills: null}, {skills: ""}, {skills: "tlotrr", spells: "points"}]) assert.equal(areVariants(good), true);
	for (const bad of [undefined, "tlotrr", [], {other: "x"}, {constructor: "x"}, {skills: "constructor"}, {skills: 1}]) assert.equal(areVariants(bad), false);
});

test("each variant has its texts", () => {
	const keys = Object.keys(VARIANTS).flatMap(kind => [`variant.${kind}`, `variant.${kind}.hint`, ...(kind === "skills" ? [] : VARIANTS[kind].map(v => `variant.${kind}.${v}`))]);
	assert.deepEqual(keys.filter(key => !en[key]), []);
});
