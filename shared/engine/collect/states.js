// The states of a character, such as a rage or a transformation (GLOSSARY.md): what the player can switch on, and what the
// states that are on give. The switch is play state and stands with the Modes: `state.modes` has "on" or the picked
// option. text-states.js reads the texts.
import {tableValues} from "../class-dice.js";
import {pickedMode} from "../modes.js";
import {readStates} from "../text-states.js";
import {lc, slug} from "../../util.js";

const ON = "on";
const FIELDS = {senses: [], speeds: [], rules: [], armorClass: null};
const DEFENSES = ["resist", "immune", "conditionImmune"];

/** "Shifting (Swiftstride)" is the state "Shifting". */
const plainName = name => String(name).replace(/ \([^)]*\)$/, "").trim();

/** The features whose text the character has for itself, and the ones that only the text of another one names. */
function splitFeatures ({features, modes}) {
	const inOther = features.all.filter(feature => feature.state);
	const own = features.all.filter(feature => !feature.state && !modes.of(feature, feature.classKey));
	return {inOther, own};
}

/** The entries of a feature that the text of another one names, when it has no place of its own. */
function innerText (inOther, ref) {
	const [name] = String(ref).split("|");
	return inOther.find(feature => lc(feature.name) === lc(name))?.entries || null;
}

/** Each state with all that the features say about it: name -> [{feature, state}]. */
function collectStates (collectors) {
	const {classes} = collectors;
	const {inOther, own} = splitFeatures(collectors);
	const classNames = classes.keys.map(key => classes.of(key)).flatMap(({cls, subclass}) => [cls?.name, subclass?.name, subclass?.shortName]);
	const names = [...new Set(own.map(feature => feature.name))].filter(name => name && !classNames.includes(name));
	const byName = new Map();
	for (const feature of own) {
		const isClass = Boolean(feature.classKey);
		for (const state of readStates(feature, {names, isClass, inner: ref => innerText(inOther, ref)})) {
			const name = plainName(state.name);
			byName.set(name, [...(byName.get(name) || []), {feature, state}]);
		}
	}
	return byName;
}

/** The feature that a click on the name opens: the one of the state, or the first that says something about it. */
const mainFeature = (collectors, name, parts) => collectors.features.all.find(feature => plainName(feature.name) === name) || parts[0].feature;

const longest = parts => (parts.some(({state}) => state.ends === "long") ? "long" : parts.map(({state}) => state.ends).find(Boolean) || null);

/** One switch of the sheet. `of` is the id of the state in which a pick counts. */
function makeSwitch ({name, feature, options, value, ends = null, rests = null, of = null, values}) {
	return {
		id: `${of ? "pick" : "state"}-${slug(name)}`.slice(0, 100),
		name, options, value, of, ends,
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
		return [add(first.state.options, {name, feature, ends: first.state.ends, rests: first.state.rests, values: shared})];
	}
	const main = add([], {name, feature, ends: longest(parts), values: shared});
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
		for (const kind of DEFENSES) for (const value of more[kind] || []) lasting.addDefense(kind, value);
		lasting.addFromItem(name, {...FIELDS, ...more});
	}
}

/**
 * Reads the states and gives the values of the ones that are on to the collectors: {switches, effects, skills}. `effects`
 * have the changed rolls in the form of the effects of the character. `skills` are proficiencies for a time.
 */
export function addStates (collectors) {
	const {values: lasting} = collectors;
	const switches = [...collectStates(collectors)].flatMap(([name, parts]) => switchesOf(name, parts, collectors))
		.map(one => ({...one, values: [...(one.of ? [] : [{rules: tableRules(one.name, collectors)}]), ...one.values]}))
		.map((one, _, all) => ({...one, isOn: isOn(one, all), values: givenBy(one)}));
	const effects = [];
	const skills = [];
	for (const {name, values} of switches.filter(one => one.isOn)) {
		giveValues(lasting, name, values);
		for (const more of values) {
			skills.push(...(more.skills || []));
			if (more.changes?.length) effects.push({name, changes: more.changes});
		}
	}
	return {switches, effects, skills};
}
