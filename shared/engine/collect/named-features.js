// The features in the form that the tables of curated.js and the counters read: by name, origin and class. The features
// are what `FeatureList` has, `modes` is the ModePicks of the character, and `classes` its ClassProgress.
import {unarmoredMovement} from "../class-table.js";
import {FLAT_EFFECTS, matchesRule, matchesRuleOfOwner} from "../curated.js";
import {ownEntries} from "../named-options.js";
import {criticalRules} from "../text-criticals.js";
import {gearRules} from "../text-gear.js";
import {lc} from "../../util.js";

/** The other types of an origin, such as "subclass", count as the class. */
const OWN_ORIGINS = ["species", "background", "feat", "optionalfeature"];

/** The part of a feature for one option of a Mode. */
function optionPart (feature, block, cls, classKey) {
	const name = `${feature.name}: ${block.name}`;
	const {entries} = block;
	return {name, of: feature.name, part: block.name, origin: "class", cls, classKey, entries, feature: {...feature, name, entries}};
}

/**
 * All features that can have uses, as {name, origin, cls, classKey, entries, feature}. A nested feature that counts only in
 * a state is in the list, with its `state` in `feature`. One of several features that the player picks at the table is not,
 * and `featuresAtTable` gives them.
 */
export function namedFeatures (features, modes, classes) {
	const list = [];
	for (const feature of features.filter(f => f.state !== "choice")) {
		const type = feature.origin?.type;
		const origin = OWN_ORIGINS.includes(type) ? type : "class";
		const classKey = feature.classKey || feature.origin?.classKey || null;
		const cls = classKey ? classes.ruleName(classKey) : null;
		const picked = origin === "class" ? modes.pickedIn(feature, classKey) : null;
		const entries = picked ? picked.parts.common.entries : ownEntries(feature);
		list.push({name: feature.name, origin, cls, classKey, entries, feature});
		const option = picked?.parts.blocks.get(picked.mode.value);
		if (option) list.push(optionPart(feature, option, cls, classKey));
	}
	return list;
}

const REFERENCES = {__proto__: null, refSubclassFeature: "subclassFeature", refClassFeature: "classFeature"};
/** The names of the features to which entries refer, at any depth. */
function referredNames (node, depth = 0) {
	if (!node || typeof node !== "object" || depth > 8) return [];
	const own = node[REFERENCES[node.type]];
	return [...(typeof own === "string" ? [lc(own.split("|")[0])] : []), ...Object.values(node).flatMap(child => referredNames(child, depth + 1))];
}

/**
 * The features that count only while the player picks them at the table, or for a time, in the same form. `idle` are the parts of `idleParts`: a feature
 * of an armor model that is not in use does not count.
 */
export function featuresAtTable (features, classes, idle = []) {
	const unused = new Set(idle.flatMap(({entries}) => referredNames(entries)));
	return features.filter(({state, name}) => ["choice", "time"].includes(state) && !unused.has(lc(name))).map(feature => {
		const classKey = feature.classKey || feature.origin?.classKey || null;
		const {name, entries} = feature;
		return {name, origin: "class", cls: classKey ? classes.ruleName(classKey) : null, classKey, entries, feature};
	});
}

/** What the options of a Mode that are not in use have, in the same form. A rest gives their uses back too. */
export function idleParts (features, modes, classes) {
	const list = modes.idle.map(feature => {
		const {name, classKey, entries} = feature;
		return {name, origin: "class", cls: classes.ruleName(classKey), classKey, entries, feature};
	});
	for (const feature of features.filter(f => f.classKey && !f.state)) {
		const {mode, parts} = modes.of(feature, feature.classKey) || {};
		if (!mode) continue;
		for (const [value, block] of parts.blocks) {
			if (value !== mode.value) list.push(optionPart(feature, block, lc(mode.rule.cls), feature.classKey));
		}
	}
	return list;
}

/**
 * Whether a rule of FLAT_EFFECTS is for a named feature. The rule for a feat also counts for an option with its name, and
 * the one for a class also for another class that has the same feature.
 */
function isRuleFor (rule, named, ruleset) {
	if (matchesRuleOfOwner(rule, {...named, ruleset})) return true;
	return rule.origin === "feat" && named.origin === "optionalfeature" && matchesRule(rule, {...named, ruleset, origin: "feat"});
}

/** The effects of the named features as [{rule, named}]. Each rule counts once. */
function curatedEffects (named, ruleset) {
	const found = FLAT_EFFECTS.map(rule => ({rule, named: named.find(n => isRuleFor(rule, n, ruleset))}));
	return found.filter(effect => effect.named);
}

/** The fields of a rule that the table and the text of one feature give only once. */
const ONCE = ["speed", "initiative", "saveBonus", "ac"];
const givesHitPoints = rule => Boolean(rule.hpPerLevel || rule.hpPerClassLevel || rule.hpFlat);

/** Whether a feature gives a rule only in a state. The switch of the state gives it then. */
const isOnlyInState = (rule, {feature}, onlyInState) => (onlyInState.get(feature) || []).some(one => JSON.stringify(one) === JSON.stringify(rule));

/**
 * All effects on the numbers of the sheet: the ones of curated.js for the named features, and then the ones that stand
 * only in the text of a feature. `texts` are {name, rules, classKey?}. `onlyInState` comes from `addStates`.
 */
export function featureEffects (named, texts, {classes, ruleset, onlyInState}) {
	// Hit points in the text count before the ones of curated.js.
	const withHitPoints = new Set(texts.filter(({rules}) => rules.some(givesHitPoints)).map(({name}) => lc(name)));
	const curated = curatedEffects(named, ruleset).filter(({rule, named: {name}}) => !givesHitPoints(rule) || !withHitPoints.has(lc(name)));
	// What curated.js or the class table has already does not count again.
	const isInTable = ({name}, rule) => curated.some(e => lc(e.named.name) === lc(name) && ONCE.some(field => e.rule[field] && rule[field]));
	const isOfClassTable = ({name, classKey}) => Boolean(classKey) && /^unarmored movement/i.test(name)
		&& Boolean(unarmoredMovement(classes.entryOf(classKey), classes.levelOf(classKey)));
	const fromTexts = texts.filter(text => !isOfClassTable(text)).flatMap(({name, rules, classKey, isSpecies}) => {
		const origin = isSpecies ? "species" : "optionalfeature";
		const named = {name, origin: classKey ? "class" : origin, cls: null, classKey: classKey || null};
		return rules.filter(rule => !isInTable(named, rule)).map(rule => ({rule, named}));
	});
	const ofReaders = named.flatMap(one => {
		const rules = [...criticalRules(one.entries), ...gearRules(one.entries)];
		return rules.filter(rule => !isOnlyInState(rule, one, onlyInState)).map(rule => ({rule, named: one}));
	});
	return [...curated, ...ofReaders, ...fromTexts];
}
