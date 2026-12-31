// An invented class with an invented subclass, for tests of what the text of a feature gives. The rest of the data are the
// fixtures.
import {fixtureIndex} from "./helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

const bundle = (await fixtureIndex()).res.json;
/** The fixtures as new data that a test can change. */
export const fixtureData = () => JSON.parse(bundle);

const SUB = {className: "Keeper", classSource: "HB", subclassShortName: "Oak", subclassSource: "HB"};
/** A feature of the class: its text, or an object with more fields. */
const feature = (f, i) => ({name: `Feature ${i}`, source: "HB", className: "Keeper", classSource: "HB", level: 1, ...(Array.isArray(f) ? {entries: f} : typeof f === "object" ? f : {entries: [f]})});

/**
 * A character of an invented class and its data: {char, idx}. `features` are the features of the class, `sub` those of its
 * subclass, `parts` the features that only another feature names. A feature is a text, entries or an entry. `change` gets
 * the data at the end.
 */
export function keeperCase ({features = [], sub = [], parts = [], level = 6, species = {}, cls = {}, items = [], char = {}, ruleset = "2024", change = () => {}}) {
	const data = fixtureData();
	const own = features.map(feature);
	const subs = sub.map((f, i) => ({...feature(f, i), name: f.name || `Sub ${i}`, ...SUB}));
	data.race.push({name: "Folk", source: "HB", size: ["M"], speed: 30, entries: [], ...species});
	data.class.push({name: "Keeper", source: "HB", hd: {number: 1, faces: 8}, proficiency: ["str"], startingProficiencies: {}, ...cls,
		classFeatures: [...own.map(f => `${f.name}|Keeper|HB|${f.level}`), ...[1, 3].map(n => ({classFeature: `Path|Keeper|HB|${n}`, gainSubclassFeature: true}))]});
	data.classFeature.push(...own, ...[1, 3].map(level => feature({name: "Path", entries: [], level})));
	data.item.push(...items.map((item, i) => ({name: `Item ${i}`, source: "HB", rarity: "rare", entries: ["Test."], ...item})));
	data.subclass.push({name: "Oak", shortName: "Oak", source: "HB", className: "Keeper", classSource: "HB", subclassFeatures: subs.map(f => `${f.name}|Keeper|HB|Oak|HB|${f.level}`)});
	data.subclassFeature.push(...subs, ...parts.map((f, i) => ({...feature(f, i), ...SUB})));
	change(data);
	const keeper = {
		...newCharacter({ruleset, name: "Values"}), species: {key: "folk|hb"}, levels: Array.from({length: level}, () => ({class: "keeper|hb", hp: null})),
		inventory: items.map((item, i) => ({id: `i${i}`, ref: `${(item.name || `Item ${i}`).toLowerCase()}|hb`, qty: 1, equipped: true, attuned: true})),
		subclasses: {"keeper|hb": "keeper|hb|oak|hb"}, ...char,
	};
	return {char: keeper, idx: createIndex(data)};
}

/** The result for the character of `keeperCase`. `opts` are the ones of `evaluate`, such as the variants of a party. */
export function runKeeper ({opts, ...about}) {
	const {char, idx} = keeperCase(about);
	return evaluate(char, idx, opts);
}
