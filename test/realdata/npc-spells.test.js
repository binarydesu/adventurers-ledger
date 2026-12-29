// Every spell of the data in a text of an NPC: its name survives the way into the field, to the server and back.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {parseNpc} from "../../shared/npc/npc.js";
import {entriesToText, insertSpell, textToEntries} from "../../shared/npc/npc-text.js";
import {parseUid} from "../../shared/util.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};

test("the link of each spell opens this spell, also after the NPC is saved and opened again", opts, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	assert.ok(idx.spells.size > 300);
	const opens = entry => {
		const [, uid] = /^Casts \{@spell ([^{}]+)\} at will\.$/.exec(entry) || [];
		return uid && idx.spells.get(parseUid(uid).key);
	};
	for (const [key, spell] of idx.spells) {
		const field = insertSpell({text: "Casts at will.", links: []}, {from: 5}, spell);
		assert.equal(field.text, `Casts [${spell.name}] at will.`, key);
		const {trait: [{entries}]} = parseNpc({name: "x", trait: [{name: "Magic", entries: textToEntries(field.text, field.links)}]});
		assert.equal(opens(entries[0]), spell, key);
		const again = entriesToText(entries);
		assert.deepEqual([again.text, textToEntries(again.text, again.links)], [field.text, entries], key);
	}
});
