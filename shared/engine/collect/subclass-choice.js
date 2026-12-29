// The Decision for the subclass of a class.
import {classKey, subclassKey} from "../data-index.js";

const lc = s => String(s ?? "").toLowerCase();

/** The keys of the classes whose subclasses a class can take. A reskinned class also takes the ones of its base class. */
function parentKeys (cls) {
	const keys = (cls.includeSubclassesFrom || []).map(ref => String(ref).split("|")).filter(([name]) => name)
		.map(([name, source]) => `${lc(name)}|${lc(source || "PHB")}`);
	return [...new Set([classKey(cls), ...keys])];
}

const optionOf = subclass => {
	const key = subclassKey(subclass);
	return {value: key, label: subclass.name, source: subclass.source, entity: {kind: "subclass", key}};
};

/** The subclasses that a class can take. `stored` is the key of the Answer. */
function subclassOptions ({idx, ruleset, allowsSource}, cls, stored) {
	const parents = parentKeys(cls);
	const editionOf = subclass => idx.sourceById.get(lc(subclass.source))?.edition;
	const isOfYear = subclass => (editionOf(subclass) === "2024") === (ruleset === "2024");
	// The same subclass can exist in a 2014 and a 2024 book: offer the version of the ruleset.
	const byName = new Map();
	for (const subclass of parents.flatMap(key => idx.subclassesByClass.get(key) || [])) {
		if (!allowsSource(subclass.source)) continue;
		const name = lc(subclass.name);
		const other = byName.get(name);
		if (!other || (isOfYear(subclass) && editionOf(subclass) !== editionOf(other))) byName.set(name, subclass);
	}
	const options = [...byName.values()].map(optionOf).sort((a, b) => a.label.localeCompare(b.label));

	// A stored subclass stays valid even if it was hidden above as a duplicate: it takes the place of its twin.
	const hidden = options.some(o => o.value === stored) ? null : idx.subclasses.get(stored);
	const parent = hidden && `${lc(hidden.className)}|${lc(hidden.classSource || "PHB")}`;
	if (!hidden || !parents.includes(parent) || !allowsSource(hidden.source)) return options;
	const twin = options.findIndex(o => lc(o.label) === lc(hidden.name));
	options[twin < 0 ? options.length : twin] = optionOf(hidden);
	return options;
}

/**
 * Opens the Decision and returns the entry of the picked subclass, or null. `level` is the character level. The Answer is
 * in the field `subclasses` of the document.
 */
export function chooseSubclass (cls, level, origin, {rules, decisions}) {
	const key = classKey(cls);
	const stored = rules.char.subclasses?.[key];
	const options = subclassOptions(rules, cls, stored);
	const isValid = options.some(o => o.value === stored);
	decisions.choices.push({
		id: `subclass:${key}`,
		type: "entity",
		kind: "subclass",
		labelKey: "choice.subclass",
		params: {cls: cls.name, title: cls.subclassTitle || "Subclass"},
		origin,
		options,
		value: isValid ? stored : null,
		missing: !isValid,
		level,
		storage: "subclasses",
	});
	return isValid ? rules.idx.subclasses.get(stored) : null;
}
