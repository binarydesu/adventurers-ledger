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

both("a part of an item with its own words about the use counts, whatever the text before it starts", ruleset => {
	const story = "When you hit with this pick, the target takes 3 thunder damage.";
	const part = (first, items, name = "Mastery") => ({type: "entries", name, entries: [first, {type: "list", items}]});
	const list = ["You have {@sense tremorsense} out to a range of 60 feet.", "You can cast {@spell glow|HB}. Once you have done so, the pick can't be used this way again until the next dawn."];
	const senses = entries => sheetWith({entries}, {ruleset}).senses.tremorsense;
	assert.equal(senses([story, part("You gain the following benefits while you hold this pick:", list)]), 60);
	assert.equal(senses([story, "While you hold this pick, you gain the following benefits:", {type: "list", items: list}]), 60);
	assert.equal(senses([story, part("While you hold this pick in this state, you gain the following benefits:", list)]), undefined, "a state of the item");
	assert.equal(senses([story, part("You gain the following benefits while you hold this pick:", list, "Awakened")]), undefined, "a state of the item in the name");
	assert.equal(senses(["Each dawn, choose one of the following options.", part("You gain the following benefits while you hold this pick:", list)]), undefined, "one of several");
});

both("the text of an item can improve the unarmed strike", ruleset => {
	const strike = text => sheetWith(text, {ruleset}).attacks.find(({id}) => id === "unarmed");
	const usual = plain(ruleset).attacks.find(({id}) => id === "unarmed");
	const worn = strike("While wearing this glove, your unarmed strikes deal 1d8 force damage.");
	assert.match(worn.damage, /^1d8/);
	assert.deepEqual([worn.damageType, worn.toHit], ["force", usual.toHit]);
	const claws = strike("The armor's iron gloves turn unarmed strikes with your hands into magic weapons that deal slashing damage, with a +1 bonus to attack and damage rolls and a damage die of 1d8.");
	assert.match(claws.damage, /^1d8/);
	assert.deepEqual([claws.damageType, claws.toHit], ["slashing", usual.toHit + 1]);
	assert.ok(claws.toHitParts.some(({name, value}) => name === "Item 0" && value === 1), "the reason has a name");
});

both("a weapon can use another ability, when its text says so", ruleset => {
	const blade = text => ({type: "M", weaponCategory: "martial", dmg1: "1d8", dmgType: "S", entries: [text]});
	const abilities = {method: "manual", base: {str: 8, dex: 10, con: 10, int: 10, wis: 10, cha: 18}};
	const abilityOf = text => sheetWith(blade(text), {ruleset, char: {abilities}}).attacks.find(({id}) => id === "i0").ability;
	for (const [text, ability] of [
		["You can use your Charisma modifier instead of your Strength modifier for attack and damage rolls made with the weapon.", "cha"],
		["You can use your Charisma modifier, instead of Strength, for its attack and damage rolls.", "cha"],
		["When you make an attack with this weapon, you can use your Charisma modifier, instead of Strength or Dexterity, for the attack and damage rolls.", "cha"],
		["You can use your Charisma modifier for the attack and damage rolls of this weapon.", "cha"],
		["You can use your Wisdom modifier instead of Strength for its attack and damage rolls.", "wis"],
		["If you are a bard, you can use your Charisma modifier instead of your Strength modifier for attack and damage rolls made with the weapon.", "str"],
		["You can use your Charisma modifier for the spell attack rolls of this weapon.", "str"],
	]) assert.equal(abilityOf(text), ability, text);
	const strong = {...abilities, base: {...abilities.base, str: 20}};
	assert.equal(sheetWith(blade("You can use your Charisma modifier, instead of Strength, for its attack and damage rolls."), {ruleset, char: {abilities: strong}}).attacks[0].ability, "str", "the better one counts");
});

both("a die for initiative counts in the roll", ruleset => {
	for (const text of [
		"You add 1d10 to your Initiative rolls.",
		"While the sword is on your person, you add a d10 to your initiative at the start of every combat.",
		"Whenever you roll Initiative while the bow is on your person, you can roll 1d10 and add the number rolled to the total.",
	]) {
		const {rollMods} = sheetWith(text, {ruleset});
		assert.deepEqual(rollMods.filter(({dice}) => dice).map(({name, targets, dice}) => [name, targets, dice]), [["Item 0", ["initiative"], "+1d10"]], text);
	}
	assert.equal(sheetWith("As an action, you add 1d10 to the initiative rolls of your allies.", {ruleset}).rollMods?.length ?? 0, 0);
});

/** An item and things of the fixtures in use, with a high Dexterity and training in all of them. */
const ready = (item, refs, ruleset) => sheetWith({name: "Moss Charm", ...item}, {
	ruleset, cls: {startingProficiencies: {armor: ["light", "medium", "heavy"], weapons: ["simple", "martial"]}},
	char: {
		abilities: {method: "manual", base: {str: 10, dex: 18, con: 10, int: 10, wis: 10, cha: 10}},
		inventory: [{id: "i0", ref: "moss charm|hb", qty: 1, equipped: true, attuned: true}, ...refs.map((ref, i) => ({id: `r${i}`, ref, qty: 1, equipped: true}))],
	},
});

both("medium armor can have the whole Dexterity modifier", ruleset => {
	const ac = text => ready({entries: [text]}, ["scale mail|tst"], ruleset).ac.value;
	assert.equal(ac("The charm is green."), 16, "14 and at most 2");
	assert.equal(ac("While you wear the charm, you can add your full Dexterity modifier to your AC."), 18);
});

both("a bonus for melee or ranged weapons counts for these attacks only", ruleset => {
	const damageOf = text => Object.fromEntries(ready({entries: [text]}, ["dagger|tst", "longbow|tst"], ruleset).attacks.map(({name, damage}) => [name, damage]));
	const plainDamage = damageOf("The charm is green.");
	const melee = damageOf("You gain a +2 bonus to damage rolls with melee weapons.");
	const ranged = damageOf("You gain a +2 bonus to damage rolls with ranged weapons.");
	assert.notDeepEqual(melee.Dagger, plainDamage.Dagger);
	assert.deepEqual(melee.Longbow, plainDamage.Longbow);
	assert.deepEqual(ranged.Dagger, plainDamage.Dagger);
	assert.notDeepEqual(ranged.Longbow, plainDamage.Longbow);
});

both("other words for what an item gives", ruleset => {
	const before = plain(ruleset);
	assert.equal(sheetWith("The crown gives the user a +1 bonus to AC.", {ruleset}).ac.value, before.ac.value + 1);
	assert.equal(sheetWith("The wearer receives resistance to cold damage.", {ruleset}).resist.includes("cold"), true);
	const {skills} = sheetWith("While wearing it, you have a passive +5 to Charisma ({@skill Persuasion}) checks.", {ruleset});
	assert.equal(skills.persuasion.total, before.skills.persuasion.total + 5);
});

both("what an item gives after an action is a note with the action", ruleset => {
	const notesOf = text => (sheetWith({name: "Moss Charm", entries: [text]}, {ruleset}).rollNotes || []).map(({value, targets, condition}) => [value, targets.join(), condition]);
	const [[value, target, condition]] = notesOf("As a bonus action, you click the heels together. Doing so doubles your walking speed for 10 minutes.");
	assert.deepEqual([value, target], ["doubles your walking speed", "speed"]);
	assert.match(condition, /bonus action/);
	assert.deepEqual(notesOf("As an action, you can grant a +2 bonus to the saving throws of your twin."), [], "the bonus of somebody else");
	assert.deepEqual(notesOf("You gain a +1 bonus to ability checks and saving throws while you wear this charm."), [], "the numbers have it");
	assert.deepEqual(notesOf("If you take damage, the glow ends. It does nothing while your speed is 0."), []);
	assert.deepEqual(notesOf("If your attunement to the vial ends, it breaks. You gain a +1 bonus to the saving throw DCs of your spells."), []);
	const [[, , open]] = notesOf("You can read the book whenever you make an Intelligence check about moss. When you do so, you gain advantage on the check.");
	assert.equal(open, null, "the sheet sends the player to the text");
});

both("the sheet names the bonus to unarmed strikes of an item once", ruleset => {
	const {attacks} = sheetWith("You gain a +1 bonus to the attack and damage rolls of your unarmed strikes.", {ruleset});
	const before = plain(ruleset).attacks.find(({name}) => /unarmed/i.test(name));
	const after = attacks.find(({name}) => /unarmed/i.test(name));
	assert.equal(after.toHit, before.toHit + 1);
});

both("a free sentence counts, and the time of a later one does not limit it", ruleset => {
	const sheet = sheetWith("While wearing the cloak, you have resistance to cold damage. As an action, you can let it glow for 1 minute, and you have resistance to fire damage until it ends.", {ruleset});
	assert.deepEqual(sheet.resist, ["cold"]);
});

both("the data has the text of a better state only in the item of this state", ruleset => {
	const entries = [
		{type: "entries", name: "Dormant", entries: ["While you wear the crown, you have resistance to cold damage."]},
		{type: "entries", name: "Exalted", entries: ["When the Crown of Moss reaches an exalted state, you gain the following benefits:", {type: "list", items: ["You have truesight out to a range of 60 feet."]}]},
	];
	assert.equal(sheetWith({name: "Crown of Moss (Exalted)", entries}, {ruleset}).senses.truesight, 60);
});

both("a choice of one damage type gives nothing for good, and a choice of creatures changes nothing", ruleset => {
	const of = text => sheetWith(text, {ruleset}).resist;
	assert.deepEqual(of("While wearing the ring, you have resistance to cold damage. You can choose up to three creatures of your choice."), ["cold"]);
});

both("what an item gives in other words", ruleset => {
	const sheet = text => sheetWith(text, {ruleset});
	assert.equal(sheet("While wearing these boots, you have a flying speed of 40 feet and can hover.").speed.fly, 40);
	assert.equal(sheet("While wearing the cloak, you receive a +1 bonus to AC.").ac.value, plain(ruleset).ac.value + 1);
	assert.equal(sheet("While you wear the belt, your hit point maximum increases by 10 + your Constitution modifier.").hp.max > plain(ruleset).hp.max + 9, true);
});

both("the action stays in front of what it gives", ruleset => {
	const sheet = sheetWith(["While wearing this cloak, you can use an action to speak its word. This turns the cloak into wings for 1 hour. The wings give you a flying speed of 60 feet."], {ruleset});
	assert.equal(sheet.speed.fly, undefined);
	assert.deepEqual(sheet.rollNotes.map(({targets, value, condition}) => [targets, value, condition]), [[["speed"], "a flying speed of 60 feet", "when you use an action to speak its word"]]);
	const greaves = sheetWith(["While wearing the greaves, your long jump is up to 25 feet. Further, your walking speed increases by 5 feet.", "While wearing the greaves, you can use an action to hum."], {ruleset});
	assert.equal(greaves.speed.walk, plain(ruleset).speed.walk + 5);
});

both("a value that the item gives only in another form stays with this form", ruleset => {
	const text = "While holding this shield, you can take a Magic action to expand it. While holding the expanded shield in place, your speed becomes 0, and you have disadvantage on Dexterity checks.";
	const sheet = sheetWith([text], {ruleset});
	assert.equal(sheet.speed.walk, plain(ruleset).speed.walk);
	assert.deepEqual(sheet.rollNotes.filter(({targets}) => targets.includes("speed")).map(({condition}) => condition), ["while holding the expanded shield in place"]);
});
