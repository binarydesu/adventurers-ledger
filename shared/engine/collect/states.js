// The states of a character, such as a rage or a transformation (GLOSSARY.md): what the player can switch on, and what the
// states that are on give. The switch is play state and stands with the Modes: `state.modes` has "on" or the picked
// option. text-states.js reads the texts.
import {attackTrade, imbuedWeapon} from "../attack-boosts.js";
import {tableValues} from "../class-dice.js";
import {canGoOn, featureDuration} from "../durations.js";
import {infusedEntries} from "../infused-items.js";
import {itemValues} from "../item-values.js";
import {isMagicWeapon, isWeapon, itemBonus, itemLabel, itemTypeCode, propertyCodes} from "../items.js";
import {ownEntries} from "../named-options.js";
import {pickedMode} from "../modes.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
import {merge} from "../state-sentence.js";
import {readLasting} from "../text-states.js";
import {isLostInForm} from "./rules.js";
import {classKeyOf} from "../feature-weapons.js";
import {pickedWeaponAbility} from "../weapon-ability.js";
import {pickedWeaponBonus} from "../weapon-bonus.js";
import {lc, slug} from "../../util.js";

const ON = "on";
const FIELDS = {senses: [], speeds: [], rules: [], armorClass: null};

/** "Shifting (Swiftstride)" is the state "Shifting". */
const plainName = name => String(name).replace(/ \([^)]*\)$/, "").trim();

/** The features whose text the character has for itself, and the ones that only the text of another one names. */
function splitFeatures ({features, modes, rules}) {
	const inOther = features.all.filter(feature => feature.state);
	const own = features.all.filter(feature => !feature.state && !isLostInForm(rules, feature) && !modes.of(feature, feature.classKey))
		.map(feature => (feature.withoutOptions ? {...feature, entries: ownEntries(feature)} : feature));
	return {inOther, own};
}

/** The state of an infusion while the infused item is on the character, with its texts in the words of a state. */
function infusedState (feature, {classes}) {
	if (!feature.isInfusion) return [];
	const classKey = classKeyOf({classKey: feature.classKey, feature});
	const entries = infusedEntries(feature.entries, classKey ? classes.levelOf(classKey) : 1);
	return readLasting({name: feature.name, entries}, {isActive: true}).states.map(state => ({...state, ends: null, rests: null, lasts: null}));
}

/** The entries of a feature that the text of another one names, when it has no place of its own. */
function innerText (inOther, ref) {
	const [name] = String(ref).split("|");
	return inOther.find(feature => lc(feature.name) === lc(name))?.entries || null;
}

/** The weapons in the hand, or all of them when none is, as in the rows of the attacks. */
function weaponsOf ({rows}) {
	const weapons = rows.filter(({item}) => isWeapon(item));
	const inHand = weapons.filter(({entry}) => entry.equipped);
	return inHand.length ? inHand : weapons;
}

/** One option of a switch for each weapon. `boost` is what the weapon gets, in the form of attack-boosts.js. */
const weaponOptions = (weapons, boost) => weapons.map(({entry: {id}, item}) => (
	{value: slug(id), label: itemLabel(item), values: {rules: [{attackBoost: {on: {id}, ...boost}}]}}
));

/** What the choice of a weapon can depend on. */
const kindOfWeapon = item => ({
	isMelee: itemTypeCode(item) === "M", isMagic: isMagicWeapon(item), isTwoHanded: propertyCodes(item).includes("2H"),
});

/** The boosts of a feature for one weapon: {boosts, fits, label}, or null. Without a number to pick, there is one boost. */
function bonusOfWeapon (feature, {classes, rules}) {
	const {bonuses, attack, damage, isRanged, onlyWithout} = pickedWeaponBonus(feature) || {};
	if (!bonuses) return null;
	const classKey = classKeyOf({classKey: feature.classKey, feature});
	const boosts = bonuses(classKey ? classes.levelOf(classKey) : rules.totalLevel).map(bonus => (
		{isEnhancement: true, bonus, ...(attack ? {attack: () => bonus} : {}), ...(damage ? {damage: () => bonus} : {})}
	));
	const hasRange = item => itemTypeCode(item) === "R" || propertyCodes(item).includes("T");
	return {boosts, fits: item => (!isRanged || hasRange(item)) && (!onlyWithout || !itemBonus(item, "bonusWeapon"))};
}

/** The options of a switch for a bonus: each weapon, and each number when the player pays for it. */
function bonusOptions (inventory, {boosts, fits}) {
	const weapons = weaponsOf(inventory).filter(({item}) => fits(item));
	return boosts.flatMap(({bonus, ...boost}) => weaponOptions(weapons, boost).map(option => (
		boosts.length > 1 ? {...option, value: `${option.value}-${bonus}`, label: `${option.label}, +${bonus}`} : option
	)));
}

/**
 * The states of a feature that change some attacks only: a lower attack roll for more damage, and one better weapon.
 * `names` are the ones of all features.
 */
function attackStates (feature, inventory, names, collectors) {
	const state = {name: feature.name, values: {}, options: [], ends: null, rests: null, lasts: null};
	const states = [];
	const trade = attackTrade(feature);
	if (trade) states.push({...state, values: {rules: [{attackBoost: trade}]}});
	const {isMelee, attack} = imbuedWeapon(feature) || {};
	if (attack) {
		const options = weaponOptions(weaponsOf(inventory).filter(({item}) => !isMelee || itemTypeCode(item) === "M"), {attack});
		if (options.length) states.push({...state, options, ends: "short"});
	}
	const {ability, canUse, fits} = pickedWeaponAbility(feature) || {};
	if (ability) {
		// The player renews such a bond at each rest, or it lasts until there is another one. So no rest ends the switch.
		const options = weaponOptions(weaponsOf(inventory).filter(({item}) => fits(kindOfWeapon(item), names.map(lc))), {ability, canUse});
		if (options.length) states.push({...state, options});
	}
	// A bond with a weapon can give the ability and a bonus. Then one pick would have to do both, so the bond comes first.
	const bonus = states.some(({options}) => options.length) ? null : bonusOfWeapon(feature, collectors);
	const options = bonus ? bonusOptions(inventory, bonus) : [];
	if (options.length) states.push({...state, options});
	return states;
}

/** "Immune to the damage type of your ancestry": with one of these types from the species, there is nothing to pick. */
function withTypeOfSpecies (state, {values: lasting}) {
	const isOfSpecies = ({values: {immune}}) => immune?.length === 1 && lasting.speciesDefenses.has(`resist:${immune[0]}`);
	const own = state.options.filter(isOfSpecies);
	return own.length === 1 ? {...state, values: merge({...state.values}, own[0].values), options: []} : state;
}

/**
 * Each state with all that the features say about it: name -> [{feature, state}]. `always` gets what counts without a state,
 * as {name, changes, notes}.
 */
function collectStates (collectors, inventory, always) {
	const {classes} = collectors;
	const {inOther, own} = splitFeatures(collectors);
	const classNames = classes.keys.map(key => classes.of(key)).flatMap(({cls, subclass}) => [cls?.name, subclass?.name, subclass?.shortName]);
	const names = [...new Set(own.map(feature => feature.name))].filter(name => name && !classNames.includes(name));
	const byName = new Map();
	for (const feature of own) {
		const isClass = Boolean(feature.classKey);
		const found = readLasting(feature, {names, isClass, isActive: Boolean(feature.isForATime), inner: ref => innerText(inOther, ref)});
		always.push({name: feature.name, ...found.always});
		const states = found.states.map(state => withTypeOfSpecies(state, collectors));
		for (const state of [...states, ...infusedState(feature, collectors), ...attackStates(feature, inventory, names, collectors)]) {
			const name = plainName(state.name);
			byName.set(name, [...(byName.get(name) || []), {feature, state}]);
		}
	}
	return byName;
}

/** The feature that a click on the name opens: the one of the state, or the first that says something about it. */
const mainFeature = (collectors, name, parts) => collectors.features.all.find(feature => plainName(feature.name) === name) || parts[0].feature;

const longest = parts => (parts.some(({state}) => state.ends === "long") ? "long" : parts.map(({state}) => state.ends).find(Boolean) || null);

/** How long a state lasts: what its sentences say, or the text of its feature when only other features give values for it. */
function lastsOf (name, parts, feature) {
	const own = parts.map(({state}) => state.lasts).find(Boolean);
	if (own || longest(parts) !== "short" || plainName(feature.name) !== name || canGoOn(feature.entries)) return own || null;
	return featureDuration(feature.entries);
}

/** One switch of the sheet. `of` is the id of the state in which a pick counts. */
function makeSwitch ({name, feature, options, value, ends = null, rests = null, lasts = null, of = null, values}) {
	return {
		id: `${of ? "pick" : "state"}-${slug(name)}`.slice(0, 100),
		name, options, value, of, ends, lasts,
		rests: rests || [],
		values,
		origin: feature.origin,
		feature: {name: feature.name, source: feature.source, entries: feature.entries},
	};
}

/** The switches of one state: the state itself, and one for each feature that lets the player pick something in it. */
function switchesOf (name, parts, collectors) {
	const {char} = collectors.rules;
	const feature = mainFeature(collectors, name, parts);
	const [first] = parts;
	const shared = parts.map(({state}) => state.values);
	const picks = parts.filter(({state}) => state.options.length);
	const add = (options, more) => {
		const made = makeSwitch({options, value: null, ...more});
		return {...made, value: pickedMode(char.state, made.id, options.length ? options : [{value: ON}])};
	};
	if (parts.length === 1 && picks.length) {
		return [add(first.state.options, {name, feature, ends: first.state.ends, rests: first.state.rests, lasts: first.state.lasts, values: shared})];
	}
	const main = add([], {name, feature, ends: longest(parts), lasts: lastsOf(name, parts, feature), values: shared});
	return [main, ...picks.map(({feature: from, state}) => add(state.options, {name: from.name, feature: from, of: main.id, values: []}))];
}

/** Whether a switch counts now. A pick counts only in its state. */
const isOn = (one, switches) => Boolean(one.value) && (!one.of || switches.some(({id, value}) => id === one.of && value));

/** What a switch gives with its picked option. */
function givenBy ({values, options, value}) {
	const picked = options.find(option => option.value === value);
	return [...values, ...(picked ? [picked.values] : [])];
}

/** A bonus that the table of the class has and the text of the state only names. */
function tableRules (name, {classes}) {
	if (lc(name) !== "rage") return [];
	const damage = tableValues(classes.keys.map(key => classes.of(key))).find(value => value.name === "rage damage");
	return Number(damage?.value) ? [{strengthDamage: Number(damage.value)}] : [];
}

/** Gives the values of a state or of a spell to the collector LastingValues. `values` is a list from text-states.js. */
export function giveValues (lasting, name, values) {
	for (const more of values) {
		for (const kind of DEFENSE_KINDS) for (const value of more[kind] || []) lasting.addDefense(kind, value, name);
		lasting.addFromItem(name, {...FIELDS, ...more});
	}
}

/** The feature and the one that it names can both have a sentence. The last one, with the narrower name, counts. */
function withoutTwins (notes) {
	const textOf = ({name, ...note}) => JSON.stringify(note);
	return notes.filter((note, i) => !notes.some((other, n) => n > i && textOf(other) === textOf(note)));
}

/** "Your reach increases by 10 feet" of a later feature stands for the 5 feet of the one before it in the same state. */
function withWidestReach (values) {
	const widest = Math.max(0, ...values.flatMap(({rules = []}) => rules.map(({reach}) => reach || 0)));
	const isLess = rule => rule.reach && rule.reach < widest;
	return widest ? values.map(more => (more.rules ? {...more, rules: more.rules.filter(rule => !isLess(rule))} : more)) : values;
}

/** A change whose number comes from the character, such as the proficiency bonus. */
const withNumber = ({by, ...change}, rules) => (by ? {...change, value: rules[by]} : change);
const withNumbers = (values, rules) => values.map(more => (more.changes ? {...more, changes: more.changes.map(change => withNumber(change, rules))} : more));

/** The rules that a feature gives only in a state, also in one that is off: Map of the feature to its rules. */
function rulesInStates (byName) {
	const found = new Map();
	for (const {feature, state} of [...byName.values()].flat()) {
		const rules = [state.values, ...state.options.map(({values}) => values)].flatMap(({rules: own = []}) => own);
		found.set(feature, [...(found.get(feature) || []), ...rules]);
	}
	return found;
}

/**
 * Reads the states and gives the values of the ones that are on to the collectors: {switches, effects, skills, saves, notes, onlyInState}.
 * `onlyInState` is the result of `rulesInStates`. `effects`
 * have the changed rolls in the form of the effects of the character, also the ones that count without a state. `skills`
 * and `saves` are proficiencies for a time. `notes` are what the player has to know at a roll: {name, targets, kind, condition, value?}.
 */
export function addStates (collectors, inventory) {
	const {values: lasting} = collectors;
	const always = inventory.active.map(item => ({name: item.name, ...itemValues(item).rolls}));
	const byName = collectStates(collectors, inventory, always);
	const switches = [...byName].flatMap(([name, parts]) => switchesOf(name, parts, collectors))
		.map(one => ({...one, values: [...(one.of ? [] : [{rules: tableRules(one.name, collectors)}]), ...one.values]}))
		.map((one, _, all) => ({...one, isOn: isOn(one, all), values: withNumbers(withWidestReach(givenBy(one)), collectors.rules)}));
	const effects = always.filter(({changes}) => changes.length).map(({name, changes}) => ({name, changes}));
	const skills = [];
	const saves = [];
	const notes = always.flatMap(one => one.notes.map(note => ({name: one.name, ...note})));
	for (const {name, values} of switches.filter(one => one.isOn)) {
		giveValues(lasting, name, values);
		for (const more of values) {
			skills.push(...(more.skills || []));
			saves.push(...(more.saves || []));
			notes.push(...(more.notes || []).map(note => ({name, ...note})));
			if (more.changes?.length) effects.push({name, changes: more.changes});
		}
	}
	return {switches, effects, skills, saves, notes: withoutTwins(notes), onlyInState: rulesInStates(byName)};
}
