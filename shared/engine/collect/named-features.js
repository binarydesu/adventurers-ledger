// The features in the form that the tables of curated.js and the counters read: by name, origin and class. The features
// are what `FeatureList` has, `modes` is the ModePicks of the character, and `classes` its ClassProgress.
import {unarmoredMovement} from "../class-table.js";
import {FLAT_EFFECTS, matchesRule} from "../curated.js";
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
		const {entries} = picked ? picked.parts.common : feature;
		list.push({name: feature.name, origin, cls, classKey, entries, feature});
		const option = picked?.parts.blocks.get(picked.mode.value);
		if (option) list.push(optionPart(feature, option, cls, classKey));
	}
	return list;
}

/** The features that count only while the player picks them at the table, or for a time, in the same form. */
export function featuresAtTable (features, classes) {
	return features.filter(({state}) => ["choice", "time"].includes(state)).map(feature => {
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

/** Whether a rule of FLAT_EFFECTS is for a named feature. The rule for a feat also counts for an option with its name. */
function isRuleFor (rule, named, ruleset) {
	if (matchesRule(rule, {...named, ruleset})) return true;
	return rule.origin === "feat" && named.origin === "optionalfeature" && matchesRule(rule, {...named, ruleset, origin: "feat"});
}

/** The effects of the named features as [{rule, named}]. Each rule counts once. */
function curatedEffects (named, ruleset) {
	const found = FLAT_EFFECTS.map(rule => ({rule, named: named.find(n => isRuleFor(rule, n, ruleset))}));
	return found.filter(effect => effect.named);
}

const givesHitPoints = rule => Boolean(rule.hpPerLevel || rule.hpPerClassLevel || rule.hpFlat);

/**
 * All effects on the numbers of the sheet: the ones of curated.js for the named features, and then the ones that stand
 * only in the text of a feature. `texts` are {name, rules, classKey?}.
 */
export function featureEffects (named, texts, classes, ruleset) {
	// Hit points in the text count before the ones of curated.js.
	const withHitPoints = new Set(texts.filter(({rules}) => rules.some(givesHitPoints)).map(({name}) => lc(name)));
	const curated = curatedEffects(named, ruleset).filter(({rule, named: {name}}) => !givesHitPoints(rule) || !withHitPoints.has(lc(name)));
	const withSpeed = new Set(curated.filter(e => e.rule.speed && e.named.origin === "class").map(e => lc(e.named.name)));
	// A speed that curated.js or the class table has already does not count again.
	const isKnown = ({name, classKey}) => {
		if (!classKey) return false;
		if (withSpeed.has(lc(name))) return true;
		return /^unarmored movement/i.test(name) && Boolean(unarmoredMovement(classes.entryOf(classKey), classes.levelOf(classKey)));
	};
	const fromTexts = texts.filter(text => !isKnown(text)).flatMap(({name, rules, classKey, isSpecies}) => {
		const origin = isSpecies ? "species" : "optionalfeature";
		const named = {name, origin: classKey ? "class" : origin, cls: null, classKey: classKey || null};
		return rules.map(rule => ({rule, named}));
	});
	return [...curated, ...fromTexts];
}
