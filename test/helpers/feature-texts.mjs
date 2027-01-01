// Every text of the data that can give a character something: features, traits, feats, options and items. Each one has the
// form of `namedFeatures`, so the readers of texts can take it.
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, getAnyItem} from "../../shared/engine/data-index.js";
import {entKey, lc} from "../../shared/util.js";

/** The kinds without a class, with the origin that the engine gives them. */
const KINDS = [["feats", "feat"], ["optionalfeatures", "optionalfeature"], ["items", "item"], ["itemMasteries", "mastery"]];
const OWNERS = [["races", "species"], ["subraces", "species"], ["backgrounds", "background"]];

/** One text in the form that the readers of text-readers.mjs take. */
export function textOf (id, ent, origin, cls = null) {
	const {name, source, entries, level} = ent;
	const classKey = cls && entKey(cls.name, cls.source);
	const feature = {name, source, entries, level, classKey, origin: {type: origin}, state: null};
	return {id, name, origin, classKey, entries, feature, classes: at => (cls ? [{key: classKey, cls, level: at}] : [])};
}

/** The features that one character can have: all of a class, of a class with a subclass, and of a species. */
function groupsOf (features, traits) {
	const groups = new Map();
	const add = (id, one) => groups.set(id, [...(groups.get(id) || []), one]);
	for (const one of traits) add(one.id.slice(0, one.id.lastIndexOf(`: ${one.name}`)), one);
	const ofClass = features.filter(({ent}) => !ent.subclassShortName);
	for (const {one} of ofClass) add(`class ${one.classKey}`, one);
	for (const {one, ent} of features.filter(({ent: {subclassShortName}}) => subclassShortName)) {
		add(`class ${one.classKey}, ${lc(`${ent.subclassShortName}|${ent.subclassSource}`)}`, one);
	}
	return [...groups].map(([id, own]) => {
		const {classKey} = own[0];
		return {id, named: id.includes(", ") && classKey ? [...(groups.get(`class ${classKey}`) || []), ...own] : own};
	});
}

/** {texts, groups, spells, findItem} for the data of a folder and for homebrew in the form of `buildCompendium`. */
export async function featureTexts (dir, homebrew = []) {
	const {json} = await buildCompendium(new DataLoader({dir}), homebrew);
	const idx = createIndex(JSON.parse(json));
	const isText = ({name, entries}) => typeof name === "string" && Array.isArray(entries);
	const features = [...idx.classFeatures, ...idx.subclassFeatures].filter(([, ent]) => isText(ent)).map(([key, ent]) => (
		{ent, one: textOf(`feature ${key}`, ent, "class", idx.classes.get(lc(`${ent.className}|${ent.classSource || "PHB"}`)))}
	));
	const alone = KINDS.flatMap(([kind, origin]) => [...idx[kind]].map(([key, ent]) => textOf(`${origin} ${key}`, ent, origin)));
	const traits = OWNERS.flatMap(([kind, origin]) => [...idx[kind]].flatMap(([key, ent]) => (
		(ent.entries || []).filter(entry => entry?.name).map(trait => textOf(`${origin} ${key}: ${trait.name}`, trait, origin))
	)));
	const readable = traits.filter(isText);
	const texts = [...features.map(({one}) => one), ...alone.filter(isText), ...readable];
	return {texts, groups: groupsOf(features, readable), spells: [...idx.spells].map(([key, given]) => ({id: `spell ${key}`, given})), findItem: (name, source) => getAnyItem(idx, entKey(name, source))};
}
