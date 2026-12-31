// What an item gives only in its text while the character uses it. All items are invented.
import assert from "node:assert/strict";
import {test} from "node:test";
import {runKeeper} from "../helpers/keeper.mjs";

/** The sheet with one item in use, or with several. */
const sheetWith = (items, opts = {}) => runKeeper({...opts, items: [items].flat().map(item => (typeof item === "string" ? {entries: [item]} : item))}).sheet;
const both = (name, check) => {
	for (const ruleset of ["2014", "2024"]) test(`${name} (${ruleset})`, () => check(ruleset));
};
const plain = ruleset => sheetWith([], {ruleset});

both("senses and speeds count while the item is in use", ruleset => {
	const text = "While wearing these goggles, you have {@sense darkvision} out to a range of 60 feet, and you gain a swimming speed of 40 feet.";
	const worn = sheetWith(text, {ruleset});
	assert.equal(worn.senses.darkvision, 60);
	assert.equal(worn.speed.swim, 40);
	const stored = sheetWith(text, {ruleset, char: {inventory: [{id: "i0", ref: "item 0|hb", qty: 1, equipped: false}]}});
	assert.equal(stored.senses.darkvision, undefined);
	assert.equal(stored.speed.swim, undefined);
});

both("an item needs its attunement", ruleset => {
	const item = {reqAttune: true, entries: ["You have immunity to fire damage while you wear this ring."]};
	assert.deepEqual(sheetWith(item, {ruleset}).immune, ["fire"]);
	const loose = {inventory: [{id: "i0", ref: "item 0|hb", qty: 1, equipped: true, attuned: false}]};
	assert.deepEqual(sheetWith(item, {ruleset, char: loose}).immune, []);
});

both("a field of the data counts, and the text does not count again", ruleset => {
	const ring = {bonusAc: "+1", bonusSavingThrow: "+1", entries: ["You gain a +1 bonus to AC while wearing this ring.", "You gain a +1 bonus to saving throws while wearing this ring."]};
	const [before, after] = [plain(ruleset), sheetWith(ring, {ruleset})];
	assert.equal(after.ac.value, before.ac.value + 1);
	assert.equal(after.saves.dex.total, before.saves.dex.total + 1);
	const onlyText = sheetWith({entries: ring.entries}, {ruleset});
	assert.equal(onlyText.ac.value, before.ac.value + 1);
	assert.equal(onlyText.saves.dex.total, before.saves.dex.total + 1);
});

both("bonuses to checks, initiative and spells", ruleset => {
	const before = plain(ruleset);
	const skill = sheetWith("While wearing them, you gain a +5 bonus to Dexterity ({@skill Stealth}) checks.", {ruleset});
	assert.equal(skill.skills.stealth.total, before.skills.stealth.total + 5);
	assert.equal(skill.skills.acrobatics.total, before.skills.acrobatics.total);
	const all = sheetWith("While you wear it, the necklace grants you a +1 bonus to ability checks and saving throws.", {ruleset});
	assert.equal(all.skills.arcana.total, before.skills.arcana.total + 1);
	assert.equal(all.initiative, before.initiative + 1);
	assert.equal(all.saves.wis.total, before.saves.wis.total + 1);
	const mind = sheetWith("You gain a +1 bonus to Intelligence checks while this faceted sphere orbits your head.", {ruleset});
	assert.equal(mind.skills.arcana.total, before.skills.arcana.total + 1);
	assert.equal(mind.skills.stealth.total, before.skills.stealth.total);
	const ready = sheetWith("The shield whispers warnings to its bearer, granting a +2 bonus to initiative if the bearer isn't incapacitated.", {ruleset});
	assert.equal(ready.initiative, before.initiative + 2);

	const cls = {spellcastingAbility: "int", casterProgression: "full", cantripProgression: [2, 2, 2, 2, 2, 2], preparedSpellsProgression: [3, 3, 3, 3, 3, 3]};
	const amulet = "While wearing this amulet, you can use it as a focus, and it grants a +2 bonus to your spell save DC and spell attack bonus.";
	const [own] = sheetWith([], {ruleset, cls}).spellcasting.classes;
	const [more] = sheetWith(amulet, {ruleset, cls}).spellcasting.classes;
	assert.deepEqual([more.dc, more.attack], [own.dc + 2, own.attack + 2]);
});

both("a bonus for only some checks stays text", ruleset => {
	const before = plain(ruleset);
	const gloves = sheetWith("While wearing these gloves, you gain a +5 bonus to Strength ({@skill Athletics}) checks made to climb or swim.", {ruleset});
	assert.equal(gloves.skills.athletics.total, before.skills.athletics.total);
	const broth = sheetWith("For the next hour, you gain a +3 bonus to Strength ({@skill Athletics}) checks.", {ruleset});
	assert.equal(broth.skills.athletics.total, before.skills.athletics.total);
});

both("unarmed strikes and named weapons", ruleset => {
	const strikeOf = sheet => sheet.attacks.find(a => a.id === "unarmed");
	const before = strikeOf(plain(ruleset));
	const wraps = strikeOf(sheetWith("While wearing these wraps, you have a +2 bonus to attack rolls and damage rolls made with your Unarmed Strikes.", {ruleset}));
	assert.equal(wraps.toHit, before.toHit + 2);
	assert.equal(Number(wraps.damage), Number(before.damage) + 2);

	const bow = {name: "Longbow", type: "R", weaponCategory: "martial", dmg1: "1d8", dmgType: "P", entries: []};
	const bracers = "While wearing these bracers, you have proficiency with the longbow and shortbow, and you gain a +2 bonus to damage rolls on ranged attacks made with such weapons.";
	const change = data => data.baseitem.push({...bow, source: "HB"});
	const inventory = [{id: "bow", ref: "longbow|hb", qty: 1, equipped: true}, {id: "i0", ref: "item 0|hb", qty: 1, equipped: true}];
	const bowOf = items => sheetWith(items, {ruleset, change, char: {inventory}}).attacks.find(a => a.id === "bow");
	const [without, withBracers] = [bowOf("Nothing."), bowOf(bracers)];
	assert.equal(without.proficient, false);
	assert.equal(withBracers.proficient, true);
	assert.equal(withBracers.damage, "1d8+2");
	assert.equal(without.damage, "1d8");
});

both("speeds: all of them, and a walking speed that is at least a number", ruleset => {
	assert.equal(sheetWith("While you're wearing these bracers, all your speeds increase by 10 feet.", {ruleset}).speed.walk, 40);
	const swift = sheetWith(["While you're wearing these bracers, all your speeds increase by 10 feet.", "While wearing it, you have a flying speed of 20 feet."], {ruleset});
	assert.equal(swift.speed.fly, 30);
	const boots = "While you wear these boots, your walking speed becomes 30 feet, unless your walking speed is higher, and your speed isn't reduced if you are encumbered.";
	assert.equal(sheetWith(boots, {ruleset, species: {speed: 25}}).speed.walk, 30);
	assert.equal(sheetWith(boots, {ruleset, species: {speed: 35}}).speed.walk, 35);
});

both("hit points, a score and an armor class", ruleset => {
	const before = plain(ruleset);
	const armor = "While wearing this armor, your hit point maximum increases by an amount equal to 10 + your level.";
	assert.equal(sheetWith(armor, {ruleset}).hp.max, before.hp.max + 16);
	const axe = "In addition, while you are attuned to this weapon, your hit point maximum increases by 1 for each level you have attained.";
	assert.equal(sheetWith(axe, {ruleset}).hp.max, before.hp.max + 6);
	const club = sheetWith("While you are attuned to this magic weapon, your Strength is 20 unless your Strength is already equal to or greater than that score.", {ruleset});
	assert.equal(club.scores.str, 20);
	const robe = "If you aren't wearing armor, your base Armor Class is 15 + your Dexterity modifier.";
	assert.equal(sheetWith(robe, {ruleset}).ac.value, before.ac.value + 5);
});

both("an immunity instead of a second resistance", ruleset => {
	const mask = {resist: ["fire"], entries: ["While wearing it: You have resistance to fire damage. If you already have resistance to fire damage from another source, you instead have immunity to fire damage."]};
	assert.deepEqual(sheetWith(mask, {ruleset}).immune, []);
	assert.deepEqual(sheetWith(mask, {ruleset, species: {resist: ["fire"]}}).immune, ["fire"]);
	assert.deepEqual(sheetWith([mask, {resist: ["fire"]}], {ruleset}).immune, ["fire"]);
});

both("proficiencies, also with a bonus for a known skill and with the item itself", ruleset => {
	const stone = "You gain proficiency in the History skill, or a +1 bonus to checks with that skill if already proficient, while this polished sphere orbits your head.";
	const learned = sheetWith(stone, {ruleset});
	assert.equal(learned.skills.history.prof, 1);
	const known = {species: {skillProficiencies: [{history: true}]}};
	const [without, more] = [sheetWith([], {ruleset, ...known}), sheetWith(stone, {ruleset, ...known})];
	assert.equal(more.skills.history.total, without.skills.history.total + 1);

	const mail = {type: "MA", ac: 13, entries: ["You are considered proficient with this armor even if you lack proficiency with medium armor."]};
	const noted = item => runKeeper({ruleset, items: [item]}).warnings.map(w => w.key);
	assert.ok(noted({...mail, entries: ["Mail."]}).includes("warn.armorProficiency"));
	assert.ok(!noted(mail).includes("warn.armorProficiency"));
});

both("what needs an action, a time or a card gives nothing", ruleset => {
	const before = plain(ruleset);
	for (const entries of [
		["As an action, you can cause the cloak to spread. You have a flying speed of 40 feet for 1 minute."],
		["When you use an action to rub the coin, you gain resistance to cold damage."],
		["Draw a card from this deck.", {type: "list", items: ["You gain proficiency in the Persuasion skill.", "You are immune to fire damage."]}],
		["The weapon communicates with its wielder and can speak, read, and understand Elvish."],
	]) {
		const {speed, resist, immune, proficiencies} = sheetWith({entries}, {ruleset});
		assert.deepEqual({speed, resist, immune, proficiencies}, {speed: before.speed, resist: [], immune: [], proficiencies: before.proficiencies});
	}
});

both("a list of types in the data does not count when the text gives only one of them", ruleset => {
	const types = ["acid", "cold", "fire"];
	const chosen = "You gain immunity to one of the following damage types (choose when you attune to it): acid, cold, or fire.";
	const mace = {immune: types, conditionImmune: ["charmed"], entries: [chosen, "You are immune to the charmed condition."]};
	const {sheet, warnings} = runKeeper({ruleset, items: [mace]});
	assert.deepEqual([sheet.immune, sheet.conditionImmune], [[], ["charmed"]]);
	assert.deepEqual(warnings.filter(({key}) => key === "warn.data").map(({params}) => [params.code, params.field]), [["time", "immune"]]);
	const shard = {resist: types, entries: ["When you use this shard, you gain resistance to a damage type of your choice until the start of your next turn."]};
	assert.deepEqual(sheetWith(shard, {ruleset}).resist, []);
	const table = {resist: types, entries: ["Roll for a boon.", {type: "table", rows: [["1", "You have resistance to acid damage."], ["2", "You have resistance to cold damage."]]}]};
	assert.deepEqual(sheetWith(table, {ruleset}).resist, []);
	assert.deepEqual(sheetWith({resist: types, entries: ["You have resistance to acid, cold, and fire damage."]}, {ruleset}).resist, types);
	assert.deepEqual(sheetWith({resist: types, entries: ["A cloak of many colors."]}, {ruleset}).resist, types);
});

both("a mask adds an ability to the armor class without armor, and makes darkvision wider", ruleset => {
	const mask = {type: "WONDROUS", entries: [
		"While you are wearing the mask and attuned to it, you can access the following properties.",
		{type: "entries", name: "Majesty", entries: ["While you are wearing no armor, you can add your Charisma bonus to your Armor Class."]},
		{type: "entries", name: "Sight", entries: ["You gain {@sense darkvision} with a radius of 60 feet, or an additional 60 feet of {@sense darkvision} if you already have that sense. Once per day, you can gain {@sense blindsight} out to 30 feet for 5 minutes."]},
	]};
	const char = {abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16}}};
	const goggles = {entries: ["While wearing these goggles, you have {@sense darkvision} out to a range of 60 feet."]};
	const [alone, wide] = [sheetWith(mask, {ruleset, char}), sheetWith([goggles, mask], {ruleset, char})];
	assert.deepEqual([alone.ac.value, alone.senses.darkvision, alone.senses.blindsight], [13, 60, undefined]);
	assert.equal(wide.senses.darkvision, 120);
	const leather = {type: "LA", armor: true, ac: 11, entries: []};
	assert.equal(sheetWith([leather, mask], {ruleset, char}).ac.value, 11);
});

both("a resistance to nonmagical damage shows in words", ruleset => {
	const armor = "You have resistance to nonmagical damage while you wear this armor. Additionally, you can use an action to make yourself immune to nonmagical damage for 10 minutes.";
	const {resist, immune} = sheetWith(armor, {ruleset});
	assert.deepEqual([resist, immune], [["nonmagical damage"], []]);
});
