// The features that the action list reads, and how it finds a feature that only the text of another one names.
import {getClassFeature, getSubclassFeature} from "../data-index.js";
import {ownEntries} from "../named-options.js";
import {traitOptions} from "../species.js";
import {lc} from "../../util.js";

/** The level in a reference, "name|class|source|level" or "name|class|source|subclass|source|level". */
const levelIn = (uid, bySubclass) => Number(uid.split("|")[bySubclass ? 5 : 3]);

/**
 * The feature behind a reference inside the text of another feature, where nothing else lists it. Optional class
 * features only count when the player chose them, and a later level only when the class has it.
 */
function referencedFeature ({rules, features, classes}, ref, parent) {
	const bySubclass = ref.type === "refSubclassFeature";
	const uid = String((bySubclass ? ref.subclassFeature : ref.classFeature) || "");
	const found = bySubclass ? getSubclassFeature(rules.idx, uid) : getClassFeature(rules.idx, uid);
	if (!found || found.isClassFeatureVariant) return null;
	if (parent.classKey && levelIn(uid, bySubclass) > classes.levelOf(parent.classKey)) return null;
	if (lc(found.source) !== lc(parent.source) && !rules.allowsSource(found.source)) return null;
	return features.has(found) ? null : found;
}

/** A trait without the lists of options from which the player picks for good. A picked option is a feature of its own. */
function withoutTraitOptions (feature) {
	if (feature.withoutOptions) return {...feature, entries: ownEntries(feature)};
	const lists = traitOptions(feature);
	if (!lists.length) return feature;
	return {...feature, entries: feature.entries.filter(entry => entry?.type !== "list")};
}

/**
 * {features, expand(ref, parent)} for the action list. With a pick, the other options of a Mode are not in it.
 * It gets the collectors `rules`, `features`, `classes` and `modes`.
 */
export function actionSources ({rules, features, classes, modes}) {
	const all = features.all.map(withoutTraitOptions);
	const expand = (ref, parent) => referencedFeature({rules, features, classes}, ref, parent);
	if (!modes.hasPick()) return {features: all, expand};
	const shown = (feature, classKey) => {
		const picked = modes.pickedIn(feature, classKey);
		return picked ? {...feature, entries: picked.parts.shown(picked.mode.value)} : feature;
	};
	// The features of a class without a pick keep their rows.
	const hidden = new Set(modes.idle.filter(f => modes.hasPick(f.classKey)));
	return {
		features: all.filter((f, i) => !hidden.has(features.all[i])).map(f => shown(f, f.classKey)),
		expand: (ref, parent) => shown(expand(ref, parent), parent.classKey),
	};
}
