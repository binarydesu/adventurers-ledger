// The natural weapons in the text of a trait or a feat are attacks. All names are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {betterStrikes} from "../../shared/engine/better-strikes.js";
import {naturalWeapons, specialAttack} from "../../shared/engine/natural-weapons.js";
import {attackRows, hideAction} from "../../shared/engine/actions.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const OLD = "Your barbed tail is a natural weapon, which you can use to make unarmed strikes. If you hit with it, you deal piercing damage equal to {@damage 1d6} + your Strength modifier, instead of the bludgeoning damage normal for an unarmed strike.";
const NEW = "You have barbs that you can use to make unarmed strikes. When you hit with them, the strike deals {@damage 1d6} + your Strength modifier slashing damage, instead of the bludgeoning damage normal for an unarmed strike.";
const FANG = "Your cold fang is a natural weapon, which counts as a simple melee weapon with which you are proficient. You add your Constitution modifier, instead of your Strength modifier, to the attack and damage rolls when you attack with this fang. It deals {@damage 1d4} piercing damage on a hit. While you are hurt, you have advantage on attack rolls you make with this fang.";

const read = (...entries) => naturalWeapons([{name: "Barbs", origin: "species", entries}]);
const strike = (die, type) => [{name: "Barbs", die, type, ability: "str", unarmed: true, feature: "Barbs"}];

let idx;
before(async () => {
	const base = (await fixtureIndex()).idx;
	const species = (name, trait, text, ...more) => [`${name.toLowerCase()}|hb`, {name, source: "HB", size: ["M"], speed: 30, entries: [{type: "entries", name: trait, entries: [text]}, ...more]}];
	const FRENZY = {type: "entries", name: "Barb Frenzy", entries: ["As a bonus action, you can make a special attack with your {@b barbs}. If the attack hits, it deals its normal damage, and you gain temporary hit points equal to your proficiency bonus. You can use this trait a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest."]};
	const SNAP = {type: "entries", name: "Barb Snap", entries: ["As a bonus action, you can make a special attack with your barbs. If the attack hits, it deals its normal damage, and you gain temporary hit points (minimum of 1) equal to your Constitution modifier, and you can't use this trait again until you finish a short or long rest."]};
	const TAP = {type: "entries", name: "Tail Tap", entries: ["As a bonus action, you can make a special attack with your tail."]};
	idx = {...base, races: new Map([...base.races, species("Barbling", "Barbs", OLD, FRENZY, SNAP, TAP), species("Newling", "Barbs", NEW), species("Fangling", "Cold Fang", FANG)])};
});
const hero = (species, extra = {}) => ({
	...newCharacter({ruleset: "2014", name: "Barb"}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
	species: {key: `${species}|hb`}, levels: [{class: "fighter|tst", hp: null}], ...extra,
});
const attacks = (...args) => evaluate(hero(...args), idx).sheet.attacks;

test("a natural weapon has a row between the weapons and the unarmed strike", () => {
	for (const ruleset of ["2014", "2024"]) {
		const rows = attacks("barbling", {ruleset, inventory: [{id: "w", ref: "longsword|tst", qty: 1, equipped: true}]});
		assert.deepEqual(rows.map(a => a.name), ["Longsword", "Barbs", "Unarmed Strike"]);
		const {toHit, damage, damageType, reach, proficient, unarmed} = rows[1];
		assert.deepEqual([toHit, damage, damageType, reach, proficient, unarmed], [5, "1d6+3", "piercing", 5, true, undefined]);
		assert.deepEqual([rows[2].damage, rows[2].damageType], ["4", "B"], "the unarmed strike stays");
	}
	assert.deepEqual(attacks("newling").map(a => [a.name, a.damage, a.damageType])[0], ["Barbs", "1d6+3", "slashing"]);
});

test("a natural weapon with its own ability uses it for both rolls", () => {
	const [fang] = attacks("fangling");
	assert.deepEqual([fang.ability, fang.toHit, fang.damage], ["con", 4, "1d4+2"]);
});

test("modifiers count, and the player can hide the row", () => {
	const customModifiers = [{id: "m1", target: "attack", value: 1, label: "x"}, {id: "m2", target: "damage", value: 2, label: "y"}];
	const [barbs] = attacks("barbling", {customModifiers});
	assert.deepEqual([barbs.toHit, barbs.damage], [6, "1d6+5"]);
	const char = hideAction(hero("barbling"), {id: `attack:${barbs.id}`});
	assert.deepEqual(validateCharacter(char).actionList.hidden, ["attack:natural:barbs"]);
});

test("the sentences of the older and the newer books count", () => {
	assert.deepEqual(read(OLD), strike("1d6", "piercing"));
	assert.deepEqual(read(NEW), strike("1d6", "slashing"));
	assert.deepEqual(read("Each barb is also a natural weapon, which you can use to make an unarmed strike. If you hit with it, the target takes bludgeoning damage equal to {@damage 1d6} + your Strength modifier."), strike("1d6", "bludgeoning"));
	assert.deepEqual(read("You are proficient with your unarmed strikes, which deal {@damage 1d4} slashing damage on a hit."), strike("1d4", "slashing"));
	assert.deepEqual(read({type: "list", items: ["Your skin is hard.", OLD]}), strike("1d6", "piercing"));
	assert.deepEqual(read({type: "entries", name: "Tail", entries: [OLD]}).map(w => w.name), ["Tail"]);
});

test("a weapon for a time says when it is there, and an option gives no attack", () => {
	const inTime = when => [{...strike("1d6", "piercing")[0], when}];
	const [quick] = inTime({state: "shifted"});
	assert.deepEqual(read("While shifted, you can use your barbs to make an unarmed strike as a bonus action. If you hit with your barbs, you can deal piercing damage equal to {@damage 1d6} + your Strength modifier."), [{...quick, action: "bonus"}]);
	assert.deepEqual(read("Barbs grow for 1 minute. You can make unarmed strikes with them. If you hit with them, you deal piercing damage equal to {@damage 1d6} + your Strength modifier."), inTime({feature: "Barbs"}));
	assert.deepEqual(read({type: "list", items: [{type: "item", name: "Tail", entry: OLD, entries: [OLD]}]}), []);
	assert.deepEqual(read("You know much about natural weapons and unarmed strikes."), []);
	assert.deepEqual(read(null, 5, {type: "list"}, {entries: "x"}), []);
	assert.deepEqual(naturalWeapons([{name: "Barbs", origin: "class", entries: [OLD]}, {name: "x", origin: "feat"}]), strike("1d6", "piercing"), "a class can give one too");
});

test("a trait that attacks with a natural weapon as a bonus action has the values of the attack", () => {
	for (const ruleset of ["2014", "2024"]) {
		const {sheet} = evaluate(hero("barbling", {ruleset}), idx);
		const row = name => sheet.actions.rows.find(r => r.name === name);
		const {id, type, attack, uses} = row("Barb Frenzy");
		assert.deepEqual([type, attack.id, attack.name, attack.toHit, attack.damage, attack.damageType], ["bonus", id, "Barb Frenzy", 5, "1d6+3", "piercing"]);
		assert.deepEqual([uses.length, sheet.resources.find(r => r.id === uses[0]).max], [1, 2]);
		const snap = sheet.resources.find(r => r.name === "Barb Snap");
		assert.deepEqual([snap.max, snap.recharge, row("Barb Snap").uses, row("Barb Snap").attack.damage], [1, "short", [snap.id], "1d6+3"]);
		assert.equal(row("Tail Tap").attack, undefined, "the character has no such weapon");
	}
});

test("a monk uses the martial arts for strikes with a natural weapon", () => {
	const monk = {...idx.classes.get("fighter|tst"), name: "Monk", source: "HB", classTableGroups: [{colLabels: ["Martial Arts"], rows: [[{type: "dice", toRoll: [{number: 1, faces: 8}]}]]}]};
	const more = {...idx, classes: new Map([...idx.classes, ["monk|hb", monk]])};
	const base = {str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10};
	const [first] = evaluate(hero("barbling", {levels: [{class: "monk|hb", hp: null}], abilities: {method: "manual", base}}), more).sheet.attacks;
	assert.deepEqual([first.name, first.ability, first.damage, first.damageType], ["Barbs", "dex", "1d8+3", "piercing"]);
});

test("one trait with several weapons has a row for each of them", () => {
	const several = [
		"Your beak and your heavy tail are natural weapons, which you can use to make unarmed strikes.",
		"If you hit with your beak, you deal piercing damage equal to {@damage 1d4} + your Strength modifier, and your target must make a Constitution saving throw.",
		"If you hit with your tail attack, you deal bludgeoning damage equal to {@damage 1d6} + your Strength modifier.",
	];
	assert.deepEqual(read(...several).map(w => [w.name, w.die, w.type, w.feature]), [["Beak", "1d4", "piercing", "Barbs"], ["Tail", "1d6", "bludgeoning", "Barbs"]]);
	assert.deepEqual(read(...several.slice(1)), [], "nothing says that these are natural weapons");
	assert.deepEqual(read("While shifted, you can make unarmed strikes with your beak.", several[1])[0].when, {state: "shifted"});
});

test("a better unarmed strike changes the row of the unarmed strike, and is no weapon of its own", () => {
	const texts = [
		"When you hit with your {@variantrule Unarmed Strike|XPHB} and deal damage, you can deal Bludgeoning damage equal to {@dice 1d4} plus your Strength modifier instead of the normal damage of an Unarmed Strike.",
		"Your unarmed strikes can deal bludgeoning damage equal to {@damage 1d6} + your Strength modifier on a hit.",
	];
	const features = texts.map((text, i) => ({name: `Fists ${i}`, origin: "feat", entries: [text]}));
	assert.deepEqual([naturalWeapons(features), betterStrikes(features, [], {}).map(b => b.die)], [[], ["1d4", "1d6"]]);
	const feats = new Map(idx.feats).set("fists|hb", {name: "Fists", source: "HB", category: "O", entries: [texts[1]]});
	const {attacks: rows} = evaluate(hero("barbling", {pools: {"extra:feats": ["fists|hb"]}}), {...idx, feats}).sheet;
	assert.deepEqual(rows.map(a => [a.name, a.damage]), [["Barbs", "1d6+3"], ["Unarmed Strike", "1d6+3"]]);
});

test("homebrew writes the same thing with other words", () => {
	const make = "You can use your barbs to make unarmed strikes.";
	const forms = [
		`${make} On a hit, the strike deals {@damage 1d6} + your Strength modifier piercing damage.`,
		`${make} When you hit with them, the attack deals {@damage 1d6} + your Strength modifier piercing damage.`,
		`${make} When you hit with your barbs, they deal piercing damage equal to {@damage 1d6} + your Strength modifier.`,
		`${make} If you hit with them, you deal damage equal to {@damage 1d6} + your Strength modifier as piercing damage.`,
		"You can use your barbs to make unarmed strikes, which deal {@damage 1d6} + your Strength modifier piercing damage on a hit.",
		"Your unarmed strikes with your barbs deal {@damage 1d6} piercing damage.",
	];
	for (const form of forms) assert.deepEqual(read(form), strike("1d6", "piercing"), form);
	const [either] = read(`${make} If you hit with them, you deal piercing damage equal to {@damage 1d6} + your Strength or Dexterity modifier.`);
	assert.equal(either.orAbility, "dex");
	for (const extra of ["you deal an extra {@damage 1d6} piercing damage.", "the damage die increases to {@dice 1d6}."]) assert.deepEqual(read(`${make} If you hit with them, ${extra}`), []);
});

test("a trait with a plain name takes the name of the weapon from its text", () => {
	const names = text => naturalWeapons([{name: "Natural Weapons", origin: "species", entries: [text]}]).map(w => w.name);
	const hit = "If you hit with them, you deal piercing damage equal to {@damage 1d6} + your Strength modifier.";
	assert.deepEqual(names(`Your barbs are natural weapons, which you can use to make unarmed strikes. ${hit}`), ["Barbs"]);
	assert.deepEqual(names(`Your barbs and tail are natural weapons, which you can use to make unarmed strikes. ${hit}`), ["Natural Weapons"]);
});

test("a time or a choice in the text above counts for what stands below it", () => {
	const list = {type: "list", items: [OLD]};
	assert.deepEqual(read("As a bonus action, you change your arm until you end it.", list)[0].when, {feature: "Barbs"});
	assert.deepEqual(read("Choose what you grow:", list), []);
	const [tail] = read("It lasts for 1 hour.", {type: "entries", name: "Tail", entries: [OLD]});
	assert.deepEqual([tail.name, tail.when], ["Barbed tail", {feature: "Barbs"}], "the words of the text say more than the name of a form");
});

test("the words of an attack with a natural weapon", () => {
	const barbs = {id: "natural:barbs", name: "Sharp Barbs", natural: true, damage: "1d6"};
	const row = text => ({id: "r", name: "Rush", origin: {type: "species"}, entries: [text]});
	const found = text => Boolean(specialAttack(row(text), [barbs]));
	for (const text of [
		"After you dash, you can make one melee attack with your barbs as a bonus action.",
		"You can use your bonus action to make a special attack with your barbs.",
		"You can follow that attack with a bonus action, making one attack against the target with your barbs.",
		"As a bonus action, you can make an attack with your barbs to push a target.",
	]) assert.equal(found(text), true, text);
	for (const text of ["When you make an attack with your barbs, you shout.", "As a bonus action, you can make an attack with your sword."]) assert.equal(found(text), false, text);
});

test("a hit with an unarmed strike still is a weapon when the text names one", () => {
	const hit = "When you hit with your Unarmed Strike and deal damage, you can deal Piercing damage equal to {@damage 1d6} plus your Strength modifier.";
	assert.deepEqual(read(`Your barbs are sharp natural weapons. ${hit}`), strike("1d6", "piercing"));
	assert.deepEqual(read("If you hit with an unarmed strike using your barbs, you deal piercing damage equal to {@damage 1d6} + your Strength modifier."), strike("1d6", "piercing"));
	assert.deepEqual(read(hit), []);
});

test("the points of a list do not depend on each other, and a later level gives no attack", () => {
	assert.deepEqual(read({type: "list", items: ["While you wear no armor, your skin is hard.", OLD]}), strike("1d6", "piercing"));
	assert.deepEqual(read(`Beginning at 3rd level, your barbs grow. ${OLD}`), []);
	assert.deepEqual(read(`${OLD} At 5th level, the damage increases.`), strike("1d6", "piercing"));
});

test("the name comes from the words of the hit first", () => {
	const names = text => naturalWeapons([{name: "Natural Weapon", origin: "species", entries: [text]}]).map(w => w.name);
	assert.deepEqual(names("Your barbed maw is a natural weapon, which you can use to make unarmed strikes. If you hit with your nip, you deal piercing damage equal to {@damage 1d6} + your Strength modifier."), ["Nip"]);
	assert.deepEqual(names("You can use your barbs as a natural weapon to make unarmed strikes. If you hit with them, you deal piercing damage equal to {@damage 1d6} + your Strength modifier."), ["Barbs"]);
});

test("the longer forms of homebrew name the weapon, the damage and the ability", () => {
	const make = "You can use your barbs to make unarmed strikes.";
	const forms = [
		`${make} If you hit with them, you deal {@damage 1d6} piercing damage.`,
		"Your barbs are natural weapons, which you can use to make unarmed strikes. If you hit, you deal piercing damage equal to {@damage 1d6} + your Strength modifier.",
		"Your unarmed strikes with your barbs use a {@dice 1d6} as their damage die, and deal piercing damage.",
		`${make} When you make an unarmed strike with your barbs, you deal {@damage 1d6} + your Strength modifier piercing damage.`,
	];
	for (const form of forms) assert.deepEqual(read(form), strike("1d6", "piercing"), form);
	const [plain] = read(`${make} If you hit with them, you deal damage equal to {@damage 1d6} + your Strength modifier.`);
	assert.equal(plain.type, "bludgeoning", "without a type it is the one of an unarmed strike");
	const [free] = read(`${make} If you hit with them, you deal {@damage 1d6} slashing damage. You can use Strength or Dexterity for the attack and damage rolls.`);
	assert.deepEqual([free.orAbility, free.type], ["dex", "slashing"]);
	const [tough] = read(`${make} If you hit with them, you deal piercing damage equal to {@damage 1d6} + your Constitution modifier.`);
	assert.deepEqual([tough.ability, tough.orAbility], ["con", undefined]);
	const [melee] = read("Your barbs are natural melee weapons. Your barbs deal {@damage 1d6} piercing damage.");
	assert.deepEqual([melee.die, melee.unarmed], ["1d6", false]);
	assert.deepEqual(read(`${make} If you hit with them, you deal {@damage 1d6} poison damage.`), [], "poison comes on top of a hit");
});

test("the die of a natural weapon grows with the level of the character", () => {
	const hit = `${OLD} The damage increases to {@dice 1d8} at 5th level and to {@dice 1d10} at 11th level.`;
	const die = (text, level) => naturalWeapons([{name: "Barbs", origin: "species", entries: [text]}], level)[0]?.die;
	assert.deepEqual([1, 4, 5, 10, 11, 20].map(level => die(hit, level)), ["1d6", "1d6", "1d8", "1d8", "1d10", "1d10"]);
	assert.equal(die(`${OLD} The die becomes a {@dice d8} when you grow up.`, 5), undefined, "nobody knows when it grows");
});

test("texts that improve the unarmed strike without a weapon", () => {
	const better = text => {
		const features = [{name: "Fists", origin: "species", entries: [text]}];
		return [naturalWeapons(features).length, betterStrikes(features, [], {}).map(b => [b.die, b.type])];
	};
	assert.deepEqual(better("Your damage for an unarmed strike is {@damage 1d4} piercing damage."), [0, [["1d4", "piercing"]]]);
	assert.deepEqual(better("The damage die for your unarmed strikes is a {@dice d6}."), [0, [["1d6", null]]]);
	assert.deepEqual(better("You can use a {@dice d6} in place of the normal damage of your unarmed strikes."), [0, [["1d6", null]]]);
	assert.deepEqual(better("You have claws or some other natural weapon that you can use to make unarmed strikes that deal {@damage 1d8} damage."), [0, [["1d8", null]]]);
	assert.deepEqual(better("While you rage, you glow. The damage die for your unarmed strikes is a {@dice d6}."), [0, []]);
});

test("rare forms of homebrew and partnered books", () => {
	const make = "You can use your barbs to make unarmed strikes.";
	const forms = [
		"When you use your barb attack to make an unarmed strike, you deal piercing damage equal to {@damage 1d6} + your Strength modifier.",
		"You can use your unarmed strike to poke, dealing {@damage 1d6} + your Strength Modifier piercing damage on a hit.",
		"You can choose to poke as an unarmed strike that deals {@damage 1d6} points of piercing damage.",
		"Your barbs are natural weapons that you can use to make unarmed strikes When you hit with them, the strike deals {@damage 1d6} + your Strength modifier piercing damage.",
		`${make} When you do, you deal piercing damage equal to {@damage 1d6} + your Strength modifier. If your heart is dark, the die increases to a {@dice 1d8}.`,
	];
	for (const form of forms) assert.deepEqual(read(form), strike("1d6", "piercing"), form);
	const [both] = read(`${make} If you hit with them, you deal 1 piercing damage plus {@damage 1d4} psychic damage.`);
	assert.deepEqual([both.die, both.type, both.extra], [null, "piercing", [{dice: "1d4", type: "psychic"}]]);
	assert.equal(read(`${make} If you hit with them, you deal damage equal to {@damage 1d6} + your Strength modifier. This damage can be piercing or slashing damage.`)[0].type, "piercing");
	assert.deepEqual(read(`${make} If you hit with them, you deal {@damage 1d6} piercing damage + your chosen modifier.`), [], "nobody knows the ability");
});

test("a paragraph with several hits has a weapon for each of them", () => {
	const claws = "Your beak and tail are natural weapons with which you can make unarmed strikes. On a hit with your beak, you deal {@damage 1d6} + your Strength modifier as piercing damage. On a hit with your tail, you deal {@damage 1d8} + your Strength modifier as bludgeoning damage.";
	assert.deepEqual(read(claws).map(w => [w.name, w.die, w.type]), [["Beak", "1d6", "piercing"], ["Tail", "1d8", "bludgeoning"]]);
	const dragon = "These natural weapons count as melee weapons for you. Your maw deals {@damage 1d12} piercing damage on a hit. Your tail has a reach of 10 feet and deals {@damage 1d10} bludgeoning damage.";
	assert.deepEqual(read(dragon).map(w => [w.name, w.die, w.reach]), [["Maw", "1d12", undefined], ["Tail", "1d10", 10]]);
});

test("the growth of the die can stand in a later paragraph", () => {
	const die = (level, ...more) => naturalWeapons([{name: "Barbs", entries: [OLD, ...more]}], level)[0].die;
	const text = "When you reach 8th level the d6 becomes a {@dice d8}, and when you reach 14th level it becomes a {@dice d10}.";
	assert.deepEqual([7, 8, 14].map(level => die(level, text)), ["1d6", "1d8", "1d10"]);
	assert.equal(die(8, "You breathe fire. A creature makes a saving throw.", text), "1d6", "the damage of another thing");
});

test("a weapon from a feature of a class is there while its form lasts", () => {
	const inForm = (...entries) => naturalWeapons([{name: "Moon Form", origin: "class", entries}], 5).map(w => [w.name, w.die, w.when]);
	const strikes = "your unarmed strikes deal {@damage 1d8} slashing damage.";
	assert.deepEqual(inForm(`While raging, ${strikes}`), [["Moon Form", "1d8", {state: "raging"}]]);
	assert.deepEqual(inForm("As a bonus action, you change for 1 minute. While transformed, you gain the following benefits:", {type: "list", items: [{type: "item", name: "Moon Claws", entry: `Y${strikes.slice(1)}`}, "You are fast."]}), [["Moon Claws", "1d8", {state: "transformed"}]]);
	assert.deepEqual(inForm("While in this form, you glow.", `Y${strikes.slice(1)}`), [["Moon Form", "1d8", {feature: "Moon Form"}]]);
	assert.deepEqual(inForm(`${OLD} The transformation lasts for 1 minute.`)[0][2], {feature: "Moon Form"});
	assert.equal(inForm(`${OLD} The target is poisoned for 1 minute.`)[0][2], undefined, "this time is about the target");
	assert.deepEqual(inForm("In place of an unarmed strike, you can nip a creature. On a hit, you deal {@damage 1d6} piercing damage.", "You can use this trait a number of times equal to your proficiency bonus.")[0][2], {limited: true});
});

test("a weapon that attacks with a bonus action stands only there, with its values", () => {
	const hit = "If you hit with your barbs, you can deal piercing damage equal to {@damage 1d6} + your Strength modifier.";
	const sheetOf = text => {
		const feats = new Map(idx.feats).set("moon|hb", {name: "Moon", source: "HB", category: "O", entries: [text]});
		return evaluate(hero("nobody", {pools: {"extra:feats": ["moon|hb"]}}), {...idx, feats}).sheet;
	};
	const shown = ({attacks: all, actions}) => ({
		action: attackRows(all).rows.filter(r => r.type === "action").map(r => r.name),
		bonus: actions.rows.filter(r => r.type === "bonus" && r.origin.type === "feat").map(r => [r.name, r.attack?.damage, r.attack?.with.name, r.attack?.when]),
	});
	const quick = sheetOf(`While shifted, you can use your barbs to make an unarmed strike as a bonus action. ${hit}`);
	assert.deepEqual(shown(quick), {action: ["Unarmed Strike"], bonus: [["Moon", "1d6+3", "Barbs", {state: "shifted"}]]});
	const grown = sheetOf(`As a bonus action, you grow barbs for 1 minute, which you can use to make unarmed strikes. ${hit}`);
	assert.deepEqual(shown(grown), {action: ["Unarmed Strike", "Barbs"], bonus: [["Moon", undefined, undefined, undefined]]}, "the bonus action only brings the weapon");
	const both = sheetOf(`You can use your barbs to make unarmed strikes. ${hit} You can also make one attack with your barbs as a bonus action.`);
	assert.deepEqual(shown(both).action, ["Moon", "Unarmed Strike"]);
});

test("forms of partnered books that last for a time", () => {
	const inForm = (...entries) => naturalWeapons([{name: "Moon Form", origin: "optionalfeature", entries}], 5).map(({name, die, type, ability, orAbility, unarmed, when}) => [name, die, type, ability, orAbility, unarmed, when]);
	const list = text => ({type: "list", items: [text]});
	assert.deepEqual(
		inForm("While in your hybrid moon form, the following rules apply:", list("You gain a Claw attack that you may use in place of any weapon attack. This attack deals {@damage 1d8} plus your Strength or Dexterity modifier Slashing damage. This attack is not an Unarmed Strike, nor can it be used in place of an Unarmed Strike.")),
		[["Claw", "1d8", "slashing", "str", "dex", false, {state: "in hybrid moon form"}]],
	);
	assert.deepEqual(
		inForm("For 1 hour, you gain natural weapons. You can roll {@dice 1d6} in place of the normal damage of your Unarmed Strike. This damage can be Piercing or Slashing."),
		[["Moon Form", "1d6", "piercing", "str", undefined, true, {feature: "Moon Form"}]],
	);
	const claws = "Your claws are natural weapons, which you can use to make unarmed strikes. You can use your Wisdom modifier, instead of Strength, for the attack and damage rolls with your claws. If you hit with them, you deal slashing damage equal to {@damage 2d6} + your Strength or Wisdom modifier.";
	assert.deepEqual(
		inForm("You gain the following benefits while in that form:", {type: "list", items: [{type: "item", entries: [{type: "entries", name: "Claws", entries: [claws]}]}]}),
		[["Claws", "2d6", "slashing", "str", "wis", true, {feature: "Moon Form"}]],
	);
	assert.deepEqual(
		inForm("As a bonus action, you can grow your teeth into natural weapons, which you can use to make unarmed strikes for 1 minute. You can use Strength or Dexterity for the attack and damage rolls of your teeth, which deal {@damage 1d6} + your Strength or Dexterity modifier piercing damage instead of the normal damage."),
		[["Teeth", "1d6", "piercing", "str", "dex", true, {feature: "Moon Form"}]],
	);
});

test("a weapon that also works with the Attack action stays with it", () => {
	const hit = "If you hit with your barbs, you deal {@damage 1d6} piercing damage.";
	const actionOf = (...texts) => read(texts.join(" "))[0].action;
	const strikeWith = "you can use your barbs to make an unarmed strike.";
	assert.equal(actionOf(`When you shift and as a bonus action on your other turns while shifted, ${strikeWith}`, hit), "bonus");
	assert.equal(actionOf(`As a bonus action, ${strikeWith}`, hit), "bonus");
	assert.equal(actionOf(`As a bonus action, ${strikeWith}`, hit, "When you use the Attack action with an unarmed strike, you can make one unarmed strike as a bonus action."), undefined);
	assert.equal(actionOf(`As your reaction, ${strikeWith}`, hit), "reaction");
	assert.equal(actionOf(`As a bonus action, ${strikeWith}`, "You can make this attack a number of times equal to your proficiency bonus.", hit), "bonus");
	assert.equal(actionOf(`As a bonus action, ${strikeWith}`, hit, "You can also use them as part of the Attack action."), undefined);
	assert.equal(actionOf("Your barbs are natural weapons, which you can use to make unarmed strikes.", hit, "In addition, you may make a second unarmed strike as a bonus action."), undefined);
	assert.equal(actionOf("You have barbs, which are natural weapons.", hit, "While raging, you can use a bonus action to make one unarmed attack."), undefined);
});

test("a bite that stands in two sentences, and a better strike that grows or ends", () => {
	const [bite] = read("When you use your Unarmed Strike and deal damage, you can choose to bite with your barbs. You deal Piercing damage equal to {@damage 1d4} plus your Constitution modifier instead of the normal damage of an Unarmed Strike.");
	assert.deepEqual([bite.name, bite.die, bite.type, bite.ability], ["Barbs", "1d4", "piercing", "con"]);
	const fists = (level, ...entries) => betterStrikes([{name: "Fists", entries}], [], {}, level).map(b => b.die);
	const grows = ["Your unarmed strikes deal slashing damage equal to {@damage 1d6} + your Strength modifier on a hit.", "When you reach 8th level this damage becomes {@dice 1d8}, and at 14th level it becomes {@dice 1d10}."];
	assert.deepEqual([1, 8, 14].map(level => fists(level, ...grows)[0]), ["1d6", "1d8", "1d10"]);
	for (const start of ["For up to 1 minute, you glow.", "For the next hour, you glow.", "In this form, you glow.", "While you bear the mark, you glow.", "While you are in a frenzy, you glow.", "You can transform into a cloud."]) assert.deepEqual(fists(1, start, grows[0]), [], start);
});

/** Each sentence means the same as the usual one of the books. */
const WAYS_OF_A_WEAPON = [
	"You have barbs. They are Natural Weapons with the Light property that deal {@damage 1d6} piercing damage on hit.",
	"You grew barbs, which count as natural weapons and deal {@damage 1d6} piercing damage.",
	"Your barbs are natural weapons, which deal {@damage 1d6} piercing damage.",
	"You can use your barbs as a natural weapon, dealing {@damage 1d6} piercing damage.",
	"Your barbs are natural weapons that do 1d6 magical piercing damage.",
	"Your barbs are natural weapons that deal [[/r 1d6]] piercing damage.",
	"Your skin becomes a natural weapon that deals {@damage 1d6} piercing damage.",
	"You gain natural barbs, a natural weapon for melee attacks. If you hit with it, you deal {@damage 1d6} piercing damage.",
	"The barbs are a natural weapon. On a hit, it deals {@damage 1d6} piercing damage.",
	"You can use your barbs to make unarmed strikes. If you hit with them, you deal magical piercing damage equal to {@damage 1d6} + your Strength modifier.",
	"You can use your barbs to make unarmed strikes that deal {@damage 1d6} + your Strength modifier piercing damage.",
	"Unarmed strikes made with your barbs deal {@damage 1d6} piercing damage.",
];

test("a natural weapon in other words is the same weapon", () => {
	for (const text of WAYS_OF_A_WEAPON) assert.deepEqual(read(text).map(w => [w.die, w.type, w.ability]), [["1d6", "piercing", "str"]], text);
});

test("a weapon with its reach, its abilities and a second weapon in one sentence", () => {
	const facts = text => read(text).map(w => [w.name, w.die, w.ability, w.orAbility, w.reach]);
	assert.deepEqual(facts("You can use your tail to make unarmed strikes. It has a reach of 10 feet, and when you hit with it, the strike deals {@damage 1d8} + your Strength modifier piercing damage."), [["Barbs", "1d8", "str", undefined, 10]]);
	assert.deepEqual(facts("You can use your tail to make unarmed strikes that deal {@damage 1d8} + Strength modifier or Dexterity modifier piercing damage."), [["Barbs", "1d8", "str", "dex", undefined]]);
	assert.deepEqual(facts("Your horns and tail are natural weapons. Your horns deal piercing damage equal to {@damage 1d6} + your Strength modifier, while your tail deals bludgeoning damage equal to {@damage 1d8} + your Strength modifier."), [["Horns", "1d6", "str", undefined, undefined], ["Tail", "1d8", "str", undefined, undefined]]);
});

test("a text can call the weapon an attack", () => {
	const facts = (...texts) => read(texts.join(" ")).map(w => [w.name, w.die, w.type, w.unarmed, w.action]);
	const hit = "This attack deals {@damage 1d6} plus your Strength modifier piercing damage.";
	assert.deepEqual(facts("You gain a Bite attack.", hit), [["Bite", "1d6", "piercing", false, undefined]]);
	assert.deepEqual(facts("You gain a claw attack that deals {@damage 1d6} plus your Strength or Dexterity modifier Slashing Damage."), [["Claw", "1d6", "slashing", false, undefined]]);
	assert.deepEqual(facts("You can make a Bite attack.", hit, "It is not a weapon or an Unarmed Strike."), [["Bite", "1d6", "piercing", false, undefined]]);
	assert.deepEqual(facts("As a bonus action, you can make a bite attack.", hit), [["Bite", "1d6", "piercing", false, "bonus"]]);
	assert.deepEqual(facts("You gain a bonus on each attack.", hit), [], "no part of the body");
});

test("a weapon for a time in the forms of homebrew", () => {
	const facts = (...entries) => naturalWeapons([{name: "Wolf Form", entries}], 5).map(w => [w.name, w.die, w.action, Boolean(w.when)]);
	const change = "As a bonus action, you transform for 1 minute.";
	assert.deepEqual(facts(`${change} Your teeth are natural weapons, which you can use to make unarmed strikes.`, "Your bite deals {@damage 1d8} piercing damage."), [["Bite", "1d8", undefined, true]], "the weapon stands in the paragraph before");
	assert.deepEqual(facts(`${change} You look like a beast of your choice.Your unarmed strikes deal {@damage 1d6} slashing damage.`), [["Wolf Form", "1d6", undefined, true]]);
	assert.deepEqual(facts(change, "When you choose this path, you get claws while transformed:", {type: "list", items: ["Your unarmed strikes deal {@damage 1d6} slashing damage."]}), [["Wolf Form", "1d6", undefined, true]]);
	assert.deepEqual(facts("Your unarmed strikes while you are in your wolf form deal {@damage 1d6} slashing damage on hit."), [["Wolf Form", "1d6", undefined, true]]);
	assert.deepEqual(facts("For the next minute your unarmed strikes deal {@damage 1d6} slashing damage."), [["Wolf Form", "1d6", undefined, true]]);
	assert.deepEqual(facts("While raging, you gain a bite attack that deals {@damage 1d6} + your Strength modifier in piercing damage; you can use this bite attack as a bonus action."), [["Bite", "1d6", "bonus", true]]);
	assert.deepEqual(facts("While raging, you can use your teeth to make an unarmed strike. This unarmed strike deals {@damage 1d6} piercing damage plus your Strength modifier."), [["Teeth", "1d6", undefined, true]]);
});

test("the ability of a natural weapon can stand in the same sentence, in the next one, or before a list", () => {
	const abilities = (...entries) => read(...entries).map(w => [w.name, w.die, w.ability, w.orAbility]);
	const have = "Your fingers become talons.";
	assert.deepEqual(abilities(`${have} They are Natural Weapons with the Light property that deal {@damage 1d6} Slashing damage on hit and use your Dexterity for their attack and damage rolls.`), [["Barbs", "1d6", "dex", undefined]]);
	assert.deepEqual(abilities("Your hands become wicked natural weapons that deal {@damage 1d8} slashing damage on hit, and you can use your Charisma, in place of Strength, for their attack and damage rolls."), [["Barbs", "1d8", "str", "cha"]]);
	assert.deepEqual(abilities("You can use your claws to make unarmed strikes that deal {@damage 1d6} slashing damage. You may add your Charisma modifier instead of your Strength modifier to attack and damage rolls."), [["Barbs", "1d6", "str", "cha"]]);
	assert.deepEqual(abilities("You grow a natural weapon. You add your Wisdom modifier to the attack and damage rolls when you attack with it.", {type: "entries", name: "Talons", entries: ["Your talons deal {@damage 1d8} slashing damage on a hit."]}), [["Talons", "1d8", "wis", undefined]]);
});

test("two weapons in one sentence and in two paragraphs, and a later sentence about an attack", () => {
	const facts = (...entries) => read(...entries).map(w => [w.name, w.die, w.type]);
	const both = "Your teeth and claws are natural weapons you can use to make unarmed strikes. On a hit, your bite deals {@damage 1d6} piercing damage, and your claws deal {@damage 1d4} slashing damage. As a bonus action, you can make a claw attack.";
	assert.deepEqual(facts(both), [["Bite", "1d6", "piercing"], ["Claws", "1d4", "slashing"]]);
	assert.deepEqual(facts("You can use your claws to make unarmed strikes that deal {@damage 1d6} slashing damage.", "You can use your talons to make unarmed strikes that deal {@damage 1d8} piercing damage."), [["Claws", "1d6", "slashing"], ["Talons", "1d8", "piercing"]]);
});

test("a second damage counts, and one in unclear words gives no weapon", () => {
	const extra = text => read(`Your maw is a natural weapon. ${text}`).map(w => [w.die, w.extra]);
	assert.deepEqual(extra("When making a melee attack with your maw, you have a reach of 5 feet and deal {@damage 1d8} piercing damage plus {@damage 1d6} fire damage on a hit."), [["1d8", [{dice: "1d6", type: "fire"}]]]);
	assert.deepEqual(extra("If you hit with it, you deal piercing damage equal to {@damage 1d8} + your Strength modifier + {@damage 1d4} damage of its own kind."), []);
});

test("the reach, the action and the owner of a natural weapon", () => {
	assert.equal(read("You have a tongue that you can use to make unarmed strikes. It has the finesse and reach properties, and when you hit with it, the strike deals cold damage equal to {@damage 1d6} + your Strength or Dexterity modifier.")[0].reach, 10);
	assert.equal(read("You gain an additional reaction which you can use only to make a natural weapon attack with your tail. On a hit, your tail attack deals bludgeoning damage equal to {@damage 1d10} + your Strength modifier.")[0].action, "reaction");
	assert.equal(read("When you activate your Rage and as a Bonus Action while your Rage is active, you can use the teeth to make an Unarmed Strike. This Unarmed Strike deals {@damage 1d8} Piercing damage plus your Strength modifier.")[0].action, "bonus");
	assert.deepEqual(read("Your familiar grows. Its natural weapon deals {@damage 1d12} + your Intelligence modifier piercing damage."), []);
	const lasting = read("Your teeth transform into thick fangs. They are natural weapons that deal {@damage 1d6} piercing damage.");
	assert.equal(lasting[0].when, undefined, "it is always there");
	assert.ok(betterStrikes([{name: "Fists", entries: ["You gain these benefits for the duration:", "Your unarmed strikes deal {@damage 1d6} bludgeoning damage."]}], [], {}).length === 0);
});

test("a later feature of a class gives the same weapon a better die, and keeps its name and its ability", () => {
	const of = (name, ...entries) => ({name, classKey: "c", entries});
	const claws = of("Moss Claws", "Your claws are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal slashing damage equal to {@damage 1d4} + your Strength modifier.");
	const growth = of("Moss Growth", "The power of your natural weapons grows. Your claw attacks now deal magical slashing damage equal to {@damage 1d6} + your Strength modifier.");
	assert.deepEqual(naturalWeapons([claws, growth], 11).map(w => [w.name, w.die, w.feature]), [["Moss Claws", "1d6", "Moss Claws"]]);
	const form = of("Ash Form", "You transform for 1 minute. Your unarmed strikes deal {@damage 1d8} slashing damage on hit, and you can use Wisdom, in place of Strength or Dexterity, for their attack and damage rolls.");
	const better = of("Ash Step", "Moreover, your unarmed strikes while you are in your ash form deal {@damage 1d12} slashing damage on hit.");
	assert.deepEqual(naturalWeapons([form, better], 11).map(w => [w.name, w.die, w.orAbility]), [["Ash Form", "1d12", "wis"]]);
});

test("an ability that stands only at the damage does not count for the attack roll", () => {
	const [hurl] = read("You can use your barbs to make unarmed strikes. When you hit with them, the strike deals {@damage 1d6} + your Wisdom modifier cold damage.");
	assert.deepEqual([hurl.ability, hurl.isForDamage], ["wis", true]);
	const [fangs] = read("Your fangs are natural weapons, which you can use to make unarmed strikes. When you do, you can use Charisma instead of Strength for the attack. If you hit with your fangs, you deal piercing damage equal to {@damage 1d6} + your Charisma modifier.");
	assert.deepEqual([fangs.ability, fangs.isForDamage], ["cha", undefined]);
	assert.deepEqual(read("As a bonus action, for the next minute, you grow barbs. You are proficient with your unarmed strikes, which deal {@damage 1d6} plus your Wisdom modifier slashing damage on a hit, and you can use your Strength or Dexterity modifier for your attack and damage rolls with these barbs."), [], "the text contradicts itself");
	for (const ruleset of ["2014", "2024"]) {
		const COLD = "Your barbs are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal cold damage equal to {@damage 1d6} + your Constitution modifier.";
		const own = {...idx, races: new Map([["coldling|hb", {name: "Coldling", source: "HB", size: ["M"], speed: 30, entries: [{type: "entries", name: "Barbs", entries: [COLD]}]}]])};
		const row = evaluate(hero("coldling", {ruleset}), own).sheet.attacks.find(a => a.name === "Barbs");
		assert.deepEqual([row.toHit, row.damage, row.ability, row.damageAbility], [5, "1d6+2", "str", "con"], ruleset);
	}
});

test("a weapon under a condition of clothes, one without a die, and one that is a spell attack", () => {
	const facts = (...entries) => read(...entries).map(w => [w.name, w.die, w.type]);
	assert.deepEqual(facts("You can use your claws to make unarmed strikes that deal {@damage 1d6} slashing damage.", "As long as you aren't wearing boots you can use your talons to make unarmed strikes that deal {@damage 1d8} piercing damage."), [["Claws", "1d6", "slashing"], ["Talons", "1d8", "piercing"]]);
	const both = read("Your bite and tail are natural weapons, which you can use to make unarmed strikes. On a hit, your bite deals piercing damage equal to 1 + your Strength modifier plus an extra {@damage 1d4} poison damage, and your tail deals bludgeoning damage equal to {@damage 1d6} + your Strength modifier.");
	assert.deepEqual(both.map(w => [w.name, w.die, w.extra]), [["Bite", null, [{dice: "1d4", type: "poison"}]], ["Tail", "1d6", undefined]]);
	assert.deepEqual(facts("You gain a bite attack. As an action, make a melee spell attack against one adjacent target. On a hit, the target takes piercing damage equal to {@damage 1d8} + your Intelligence modifier."), []);
	const [form] = read("As a bonus action, you wrap yourself in moss for the duration.", "Your unarmed strikes deal {@damage 1d6} bludgeoning damage on hit, and you can use Constitution, in place of Strength for their attack and damage rolls. When you strike with two free hands, their d6 damage die becomes a d8.");
	assert.deepEqual([form.die, form.orAbility, Boolean(form.when)], ["1d6", "con", true]);
});

test("the reach of one of several weapons, and an ability in another point of the list", () => {
	const several = "These are natural weapons. Your claws deal {@damage 1d4} slashing damage. Your maw deals {@damage 1d8} piercing damage, and your tail deals {@damage 1d6} bludgeoning damage and has the reach property.";
	assert.deepEqual(read(several).map(w => [w.name, w.reach]), [["Claws", undefined], ["Maw", undefined], ["Tail", 10]]);
	const items = ["Your unarmed strikes deal {@damage 1d10} bludgeoning damage.", "You use your Constitution modifier, in place of Strength, for the attack and damage rolls of your unarmed strikes."];
	assert.deepEqual(read("You turn to stone, granting you the following benefits for 1 minute:", {type: "list", items}).map(w => [w.die, w.ability, w.isForDamage]), [["1d10", "con", undefined]], "for the attack roll too");
});

test("the reach can stand in the words for the target", () => {
	const [arm] = read("Your long arm is a natural weapon you can use to make unarmed strikes against targets up to 10 feet away from you. If you hit with it, you deal bludgeoning damage equal to {@damage 1d6} + your Strength modifier.");
	assert.equal(arm.reach, 10);
});

test("the reach of another paragraph, and a weapon that the text does not describe in full", () => {
	const part = (name, ...entries) => ({type: "entries", name, entries});
	const [bite] = read("While in your moss form, you gain these traits.", part("Moss Bite", "You can use an unarmed strike to bite a creature, dealing {@damage 1d8} piercing damage on a hit."), part("Moss Reach", "The range of your unarmed strikes increases by 5 feet."));
	assert.deepEqual([bite.die, bite.reach], ["1d8", 10]);
	assert.deepEqual(read("Your claws are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal slashing damage equal to {@damage 1d4} + your Strength modifier. At 5th level, the claws gain a +1 bonus to their attack and damage rolls."), []);
	const [thorn] = read("Your thorns are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal piercing damage equal to {@damage 1d6} + your Strength modifier.", "You use your Constitution modifier, in place of Strength, for the attack and damage rolls.");
	assert.equal(thorn.ability, "con");
	const [maw] = read("Your maw is a natural weapon. Choose whether the damage is piercing or slashing. It deals {@damage 1d6} + your Strength modifier damage.");
	assert.equal(maw?.type, "piercing");
});

test("a form gives claws for hands and a bite with a bonus action", () => {
	const list = {type: "list", items: [
		"Your hands transform into claws that deal {@damage 1d6} + Strength modifier points of slashing damage.",
		"As a bonus action, you can make a bite attack that deals {@damage 1d8} + Strength modifier points of piercing damage.",
		"Your hands transform into smoke.",
	]};
	const found = read("As an action, you can spend 1 point to take a beast shape for 1 minute and gain the following benefits:", list);
	assert.deepEqual(found.map(w => [w.name, w.die, w.type, w.ability, w.when, w.action]), [
		["Claws", "1d6", "slashing", "str", {feature: "Barbs"}, undefined],
		["Bite", "1d8", "piercing", "str", {feature: "Barbs"}, "bonus"],
	]);
});

test("a second damage of a type that the player chose elsewhere counts, and grows with the weapon", () => {
	const bite = "Your maw is a natural weapon, which you can use to make unarmed strikes. If you hit with it, you deal piercing damage equal to {@damage 1d8} + your Strength modifier + {@damage 1d4} elemental damage.";
	assert.deepEqual(read(bite)[0].extra, [{dice: "1d4", type: "elemental"}]);
	const later = "The power of your natural weapons increases. Your bite now deals piercing damage equal to {@damage 1d12} + your Strength modifier + {@damage 1d12} elemental damage.";
	const ofClass = (name, text) => ({name, classKey: "wyrm|hb", entries: [text]});
	const [grown, ...others] = naturalWeapons([ofClass("Wyrm Bite", bite), ofClass("Wyrm Growth", later)]);
	assert.deepEqual([grown.name, grown.die, grown.extra, others], ["Wyrm Bite", "1d12", [{dice: "1d12", type: "elemental"}], []]);
});

/** The better strike of a feature in the hands of a character: "die type abilities", or "none". */
const strikeOf = (entries, {level = 1, isArmored = false, hasEmptyHands = true} = {}) => {
	const [best] = betterStrikes([{name: "Fists", entries, level}], [], {isArmored, hasEmptyHands});
	return best ? [best.die, best.type || "-", best.abilities.join("/")].join(" ") : "none";
};

test("a better unarmed strike in more words of homebrew, with the die of each level", () => {
	const forms = [
		["Your unarmed strikes count as weapons with the light and finesse properties, and deal {@damage 1d6} cold damage.", "1d6 cold str/dex"],
		["Your unarmed strikes are finesse weapons and deal {@damage 1d6} cold damage on a hit.", "1d6 cold str/dex"],
		["Your unarmed strikes are treated as light weapons that deal cold damage equal to {@damage 1d6} plus your Strength modifier.", "1d6 cold str"],
		["Your unarmed strikes use cold nails to deal cold damage equal to {@damage 1d6} plus your Dexterity modifier.", "1d6 cold dex"],
		["The damage your unarmed strikes deal is now {@damage 1d6} + your Strength modifier.", "1d6 - str"],
		["Your unarmed strikes deal damage equal to {@damage 1d6} + Strength Modifier.", "1d6 - str"],
		["When you take this path at 3rd level, your unarmed strikes deal {@damage 1d6} cold damage.", "1d6 cold str"],
		["Your unarmed strikes inflict {@damage 1d6} cold damage while wearing this scarf.", "1d6 cold str"],
		["You can use your Charisma, in place of Strength, for your unarmed strike attack rolls. On hit, these unarmed strikes deal cold damage equal to {@damage 1d6} + your Charisma modifier.", "1d6 cold cha"],
	];
	for (const [text, expected] of forms) assert.equal(strikeOf([text]), expected, text);
	const grows = [
		["Your unarmed strikes deal {@damage 1d4} damage + Strength or Dexterity modifier, this damage increases to {@dice 1d6} at 6th level and {@dice 1d8} at 11th level."],
		["Your unarmed strikes count as weapons with the finesse property, and deal {@damage 1d4} cold damage.", "The damage your unarmed strikes do increases with your level, to {@dice 1d6} at 6th level, and {@dice 1d8} at 11th level."],
	];
	for (const entries of grows) assert.deepEqual([5, 6, 11].map(level => strikeOf(entries, {level}).split(" ")[0]), ["1d4", "1d6", "1d8"]);
	const greater = "Your unarmed strikes deal {@damage 1d8} damage + your Strength modifier on a hit, or a {@dice d10} if you aren't wielding any weapons or a shield.";
	assert.deepEqual([true, false].map(hasEmptyHands => strikeOf([greater], {hasEmptyHands})), ["1d10 - str", "1d8 - str"]);
});

test("a strike for a character without weapons and armor takes its die from the table below the text", () => {
	const table = {type: "table", colLabels: ["Moss Level", "Damage"], rows: [["2nd", "{@dice 1d4}"], ["5th", "{@dice 1d6}"], ["11th", "{@dice 1d8}"]]};
	const text = [
		"While you are unarmed and you aren't wearing armor or wielding a shield, you gain the following benefits:",
		{type: "list", items: ["You can roll a {@dice d4} in place of the normal damage of your unarmed strike. This die changes as you gain moss levels, as shown in the table below."]},
	];
	const dice = [2, 4, 5, 11].map(level => strikeOf([...text, table], {level}));
	assert.deepEqual(dice, ["1d4 - str", "1d4 - str", "1d6 - str", "1d8 - str"]);
	assert.equal(strikeOf([...text, table], {level: 5, isArmored: true}), "none");
	assert.equal(strikeOf([...text, table], {level: 5, hasEmptyHands: false}), "none", "a weapon in the hand");
	assert.equal(strikeOf(text, {level: 5}), "none", "nobody knows the die without the table");
	assert.equal(strikeOf([...text, table, table], {level: 5}), "none", "two tables are not clear");
	// A row that does not name its level or its die makes the table unclear.
	assert.equal(strikeOf([...text, {...table, rows: [["2nd", "{@dice 1d4}"], null]}], {level: 5}), "none");
});

test("the better strike of a feat counts on the sheet with both rules versions", () => {
	const feat = {name: "Moss Fists", source: "HB", category: "O", entries: ["Your unarmed strikes count as weapons with the light and finesse properties, and deal {@damage 1d6} cold damage."]};
	const feats = new Map(idx.feats).set("moss fists|hb", feat);
	for (const ruleset of ["2014", "2024"]) {
		const {attacks: rows} = evaluate(hero("newling", {ruleset, pools: {"extra:feats": ["moss fists|hb"]}}), {...idx, feats}).sheet;
		const strike = rows.find(a => a.name === "Unarmed Strike");
		assert.deepEqual([strike.damage, strike.damageType], ["1d6+3", "cold"], ruleset);
	}
});
