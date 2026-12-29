// The picture of an NPC: the path of a picture of the data, with the same check as the one of a monster.
import {test} from "node:test";
import assert from "node:assert/strict";
import {npcMonster, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {newMonsters, npcFields} from "../../shared/initiative.js";
import {IMAGE_PATH_RE} from "../../shared/util.js";
import {IMAGE_PATH_RE as ofLoader} from "../../server/data/loader.js";
import {npcForm, npcOf} from "../../client/src/lib/npc-form.js";

const token = "bestiary/tokens/T/Wolf (Old).webp";

test("an NPC takes only the path of a picture of the data", () => {
	assert.equal(ofLoader, IMAGE_PATH_RE, "one check for all pictures");
	assert.equal(parseNpc({name: "Mira", token}).token, token);
	for (const none of [null, undefined, ""]) assert.ok(!("token" in parseNpc({name: "Mira", token: none})));
	for (const bad of ["https://evil.example/x.png", "//evil.example/x.png", "/etc/x.png", "a/../../x.png", "data:image/png;base64,AA", "x.svg", "javascript:x.png", `${"a".repeat(301)}.png`, 5, {}, [token]]) assert.throws(() => parseNpc({name: "Mira", token: bad}), /picture/, String(bad));
});

test("the picture is not in the stat block, and it goes into the fight as a copy", () => {
	const npc = parseNpc({name: "Mira", token});
	assert.ok(!("token" in npcMonster(npc)));
	assert.ok(!JSON.stringify(npcStat(npc)).includes("Wolf"));
	const row = {id: "aaaaaaaaaaaaaaaa", name: "Mira", hp: 9, ac: 12, init: 1, token};
	assert.deepEqual(newMonsters([], "Mira", 2, npcFields(row), {group: false, roll: () => 1, newId: () => "x"}).map(c => c.token), [token, token]);
});

test("the form keeps, changes and removes the picture", () => {
	const npc = parseNpc({name: "Mira", token});
	const start = npcForm(npc);
	assert.equal(start.token, token);
	assert.equal(npcOf({...start, name: "Mo"}, npc, start).npc.token, token);
	assert.equal(npcOf({...start, token: "a/b.png"}, npc, start).npc.token, "a/b.png");
	const {npc: without, errors} = npcOf({...start, token: ""}, npc, start);
	assert.deepEqual([without.token, errors], [undefined, {}]);
	assert.equal(npcForm(parseNpc({name: "Mira"})).token, "");
});
