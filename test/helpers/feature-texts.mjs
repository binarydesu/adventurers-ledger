// Every text of the data that can give a character something: features, traits, feats, options and items. Each one has the
// form of `namedFeatures`, so the readers of texts can take it.
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, getAnyItem} from "../../shared/engine/data-index.js";
import {entKey, lc} from "../../shared/util.js";

/** The kinds without a class, with the origin that the engine gives them. */
const KINDS = [["feats", "feat"], ["optionalfeatures", "optionalfeature"], ["items", "item"], ["itemMasteries", "mastery"]];
const OWNERS = [["races", "species"], ["subraces", "species"], ["backgrounds", "background"]];

function textOf (id, ent, origin, cls = null) {
	const {name, source, entries, level} = ent;
	const classKey = cls && entKey(cls.name, cls.source);
	const feature = {name, source, entries, level, classKey, origin: {type: origin}, state: null};
	return {id, name, origin, classKey, entries, feature, classes: at => (cls ? [{key: classKey, cls, level: at}] : [])};
}

/** {texts, findItem} for the data of a folder and for homebrew in the form of `buildCompendium`. */
export async function featureTexts (dir, homebrew = []) {
	const {json} = await buildCompendium(new DataLoader({dir}), homebrew);
	const idx = createIndex(JSON.parse(json));
	const ofClasses = [...idx.classFeatures, ...idx.subclassFeatures].map(([key, ent]) => (
		textOf(`feature ${key}`, ent, "class", idx.classes.get(lc(`${ent.className}|${ent.classSource || "PHB"}`)))
	));
	const alone = KINDS.flatMap(([kind, origin]) => [...idx[kind]].map(([key, ent]) => textOf(`${origin} ${key}`, ent, origin)));
	const traits = OWNERS.flatMap(([kind, origin]) => [...idx[kind]].flatMap(([key, ent]) => (
		(ent.entries || []).filter(entry => entry?.name).map(trait => textOf(`${origin} ${key}: ${trait.name}`, trait, origin))
	)));
	const texts = [...ofClasses, ...alone, ...traits].filter(({name, entries}) => typeof name === "string" && Array.isArray(entries));
	return {texts, findItem: (name, source) => getAnyItem(idx, entKey(name, source))};
}
