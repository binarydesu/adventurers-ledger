// The attacks without an item in the export for Foundry VTT. All names are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const trait = (name, ...entries) => ({type: "entries", name, entries});
const ENTRIES = [
	trait("Barbs", "Your barbs are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal piercing damage equal to {@damage 1d6} + your Strength modifier."),
	trait("Cold Fang", "Your cold fang is a natural weapon, which counts as a simple melee weapon with which you are proficient. You add your Constitution modifier, instead of your Strength modifier, to the attack and damage rolls when you attack with this fang. It deals {@damage 1d4} piercing damage on a hit."),
	trait("Barb Frenzy", "As a bonus action, you can make a special attack with your barbs. You can use this trait a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest."),
	trait("Barb Rush", "After you dash, you can make one melee attack with your barbs as a bonus action."),
];
let idx;
before(async () => {
	const base = (await fixtureIndex()).idx;
	idx = {...base, races: new Map(base.races).set("barbling|hb", {name: "Barbling", source: "HB", size: ["M"], speed: 30, entries: ENTRIES})};
});
const hero = () => validateCharacter({
	...newCharacter({ruleset: "2014", name: "Barb"}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
	species: {key: "barbling|hb"}, levels: [{class: "fighter|tst", hp: null}], inventory: [{id: "w", ref: "longsword|tst", qty: 1, equipped: true}],
});
const exported = char => exportFoundryActor(char, evaluate(char, idx), idx);
const activitiesOf = item => Object.entries(item.system.activities || {});

test("each attack without an item is a natural weapon with an attack", () => {
	const actor = exported(hero());
	const weapons = actor.items.filter(i => i.type === "weapon");
	assert.deepEqual(weapons.map(w => [w.name, w.system.type.value]), [["Longsword", "martialM"], ["Barbs", "natural"], ["Cold Fang", "natural"], ["Unarmed Strike", "natural"]]);
	const summary = weapons.slice(1).map(({system: {damage: {base}, activities}}) => {
		const [{attack, damage, activation}] = Object.values(activities);
		return [base.number, base.denomination, base.bonus, base.custom.formula, base.types[0], attack.ability, attack.type.classification, damage.includeBase, activation.type];
	});
	assert.deepEqual(summary, [
		[1, 6, "@mod", "", "piercing", "str", "weapon", true, "action"],
		[1, 4, "@mod", "", "piercing", "con", "weapon", true, "action"],
		[null, null, "", "1 + @mod", "bludgeoning", "str", "unarmed", true, "action"],
	]);
	const ids = [actor._id, ...actor.items.flatMap(i => [i._id, ...activitiesOf(i).map(([id]) => id)])];
	assert.ok(ids.every(id => /^[A-Za-z0-9]{16}$/.test(id)) && new Set(ids).size === ids.length);
	for (const item of actor.items) for (const [id, activity] of activitiesOf(item)) assert.equal(activity._id, id);
	assert.deepEqual(exported(hero()), actor, "the ids stay the same");
});

test("a feature with a special attack has it as an activity, and it spends a use", () => {
	const {items} = exported(hero());
	const only = name => activitiesOf(items.find(i => i.type === "feat" && i.name === name)).map(([, a]) => a);
	const [frenzy] = only("Barb Frenzy");
	assert.deepEqual([frenzy.activation.type, frenzy.damage.includeBase, frenzy.damage.parts[0].bonus, frenzy.damage.parts[0].denomination], ["bonus", false, "@mod", 6]);
	assert.deepEqual(frenzy.consumption.targets.map(x => [x.type, x.value]), [["itemUses", "1"]]);
	assert.deepEqual(only("Barb Rush").map(a => a.consumption.targets), [[]], "no counter, no use");
	assert.deepEqual(only("Barbs"), []);
});

test("the import carries no natural weapon, with and without the flags of the app", () => {
	const actor = exported(hero());
	const back = importFoundryActor(actor, idx);
	assert.deepEqual(back.char.inventory.map(e => e.ref), ["longsword|tst"]);
	assert.deepEqual(back.result.sheet.attacks.map(a => [a.name, a.damage]), evaluate(hero(), idx).sheet.attacks.map(a => [a.name, a.damage]));
	const bare = structuredClone(actor);
	delete bare.flags;
	for (const item of bare.items) delete item.flags;
	const {char, report} = importFoundryActor(bare, idx);
	assert.deepEqual([char.inventory.length, report.unmatched.filter(u => u.kind === "item")], [1, []]);
	bare.items.at(-1).system.type = null;
	assert.doesNotThrow(() => importFoundryActor(bare, idx));
});

test("a reaction with a weapon of the inventory has the weapon that the player picked, with its magic bonus", () => {
	const entries = [trait("Answer", "When a foe misses you, you can use your reaction to make a melee weapon attack against it.")];
	const races = new Map(idx.races).set("answerer|hb", {name: "Answerer", source: "HB", size: ["M"], speed: 30, entries});
	const own = {...idx, races, items: new Map(idx.items).set("sharp blade|hb", {...idx.baseitems.get("longsword|tst"), name: "Sharp Blade", source: "HB", bonusWeapon: "+2", rarity: "rare"})};
	const char = {...hero(), species: {key: "answerer|hb"}, inventory: [{id: "a", ref: "longsword|tst", qty: 1, equipped: true}, {id: "b", ref: "sharp blade|hb", qty: 1, equipped: true}]};
	const activity = weapons => {
		const c = {...char, ...(weapons ? {actionList: {hidden: [], added: [], weapons}} : {})};
		const result = evaluate(c, own);
		const [found] = activitiesOf(exportFoundryActor(c, result, own).items.find(i => i.name === "Answer"));
		return {row: result.sheet.actions.rows.find(r => r.name === "Answer"), values: [found[1].activation.type, found[1].attack.bonus, found[1].damage.parts[0].bonus, found[1].damage.parts[0].denomination]};
	};
	const first = activity(null);
	assert.deepEqual(first.values, ["reaction", "", "@mod", 8]);
	const second = activity({[first.row.id]: "b"});
	assert.deepEqual([second.row.attack.toHit, second.row.attack.damage], [7, "1d8+5"]);
	assert.deepEqual(second.values, ["reaction", "2", "@mod + 2", 8]);
});

test("the damage of an attack can use another ability than the attack roll, or none", () => {
	const entries = [
		trait("Cold Barbs", "Your barbs are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal cold damage equal to {@damage 1d6} + your Constitution modifier."),
		trait("Lamp Ray", "Wisdom is your spellcasting ability for it. As an action, you can make a ranged spell attack against a creature within 60 feet of you. On a hit, it takes {@damage 1d8} cold damage."),
	];
	const own = {...idx, races: new Map(idx.races).set("barbling|hb", {name: "Barbling", source: "HB", size: ["M"], speed: 30, entries})};
	const {items} = exportFoundryActor(hero(), evaluate(hero(), own), own);
	assert.equal(items.find(i => i.name === "Cold Barbs" && i.type === "weapon").system.damage.base.bonus, "@abilities.con.mod");
	const damages = items.flatMap(activitiesOf).flatMap(([, activity]) => activity.damage?.parts || []);
	const ray = damages.find(part => part.denomination === 8);
	assert.equal(ray?.bonus, "");
});

test("an attack without the ability modifier has none in the export", () => {
	const entries = [trait("Second Blow", "You can make one attack with a weapon as a bonus action. You don't add your ability modifier to the damage of the bonus attack.")];
	const own = {...idx, races: new Map(idx.races).set("barbling|hb", {name: "Barbling", source: "HB", size: ["M"], speed: 30, entries})};
	const {items} = exportFoundryActor(hero(), evaluate(hero(), own), own);
	const [[, blow]] = activitiesOf(items.find(i => i.name === "Second Blow"));
	assert.deepEqual([blow.damage.parts[0].denomination, blow.damage.parts[0].bonus], [8, ""]);
});
