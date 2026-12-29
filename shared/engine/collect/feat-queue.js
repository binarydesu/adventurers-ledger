// The feats that a character gets and that the engine still has to read. A Decision about a feat is in the queue too, also
// while it is open, so it keeps its place among the increases of the ability scores.
import {featCategoryName} from "../../prerequisite.js";
import {entKey, parseUid, progressionAt, slug} from "../../util.js";
import {featLevel, isEpicBoon} from "../prerequisites.js";

/** The most feats that one level table gives at once. The data check does not limit its numbers. */
const MAX_FEATS = 20;
/** The character level from which a class gives epic boons in the 2024 rules. */
const EPIC_BOON_LEVEL = 19;

export class FeatQueue {
	/** `classes` is the ClassProgress of the character. */
	constructor ({rules, decisions, classes}) {
		Object.assign(this, {rules, decisions, classes});
		this.waiting = [];
	}

	/** An entry: {key, originId, origin, level}. `key` is null for an open Decision, and `originId` is the id of the Decision. */
	add (entry) {
		this.waiting.push(entry);
	}

	next () {
		return this.waiting.shift() || null;
	}

	/** The feats that a Decision offers. `level` is the character level of the Decision, `keep` the stored Answer. */
	optionsFor (categories, level, keep = null) {
		const {idx, allowsSource, fits} = this.rules;
		const options = [];
		for (const feat of idx.feats.values()) {
			const key = entKey(feat.name, feat.source);
			if (feat._versionOf || (key !== keep && featLevel(feat) > level)) continue;
			if (categories && !categories.includes(feat.category)) continue;
			if (!allowsSource(feat.source) || !fits(feat, "feat")) continue;
			options.push({value: key, label: feat.name, source: feat.source, entity: {kind: "feat", key}});
		}
		return options.sort((a, b) => a.label.localeCompare(b.label));
	}

	/** Opens the Decision about a feat. Without `categories`, it offers every feat. */
	choose ({id, categories, origin, level}) {
		const names = [...new Set((categories || []).map(featCategoryName))].join(", ");
		// Species and backgrounds grant their feats at level 1. A class grants them at the level that reaches the feature.
		const options = this.optionsFor(categories, origin?.charLevel ?? 1, this.decisions.stored(id));
		const labelKey = categories ? "choice.featCategory" : "choice.feat";
		const key = this.decisions.choose({id, type: "entity", kind: "feat", labelKey, params: {categories: names}, origin, options, level});
		this.add({key, originId: id, origin, level});
	}

	/** Reads the field `feats` of species and backgrounds. Its first object names feats, or how many the player chooses. */
	addGranted (feats, idPrefix, origin, level) {
		if (!Array.isArray(feats) || !feats.length) return;
		let number = 0;
		const nextId = () => `${idPrefix}:feat:${number++}`;
		const chooseSome = (count, categories) => {
			for (let i = 0; i < count; ++i) this.choose({id: nextId(), categories, origin, level});
		};
		for (const [key, value] of Object.entries(feats[0])) {
			if (key === "anyFromCategory") chooseSome(value.count || 1, value.category);
			else if (key === "any") chooseSome(Number(value) || 1, null);
			else if (value === true) this.add({key: parseUid(key, "PHB").key, originId: nextId(), origin, level});
		}
	}

	/**
	 * Feats that an entry gives by level, such as the second Fighting Style of the Champion. `countAt` tells how many are due.
	 * `numbers` counts the ids of each name, for two calls with one `idPrefix`.
	 */
	chooseByLevel (ent, idPrefix, origin, level, countAt, numbers = new Map()) {
		for (const {name, category, progression} of ent.featProgression || []) {
			const idPart = slug(name);
			// In the 2024 rules, the "Epic Boon" feature of a class also lets the player take another feat.
			const isAny = this.rules.ruleset === "2024" && origin.type === "class" && isEpicBoon(name);
			for (let left = Math.min(countAt(progression), MAX_FEATS); left > 0; --left) {
				const number = numbers.get(idPart) || 0;
				numbers.set(idPart, number + 1);
				const own = Array.isArray(category) ? category : [];
				const categories = isAny ? [...new Set([...own, ...this.anyCategories(origin.charLevel)])] : category;
				this.choose({id: `${idPrefix}:fp:${idPart}:${number}`, categories, origin: {...origin, feature: name}, level});
			}
		}
	}

	/**
	 * The categories of "any feat for which you qualify" in the 2024 rules: epic boons from character level 19, and the
	 * fighting styles that a class of the character gives.
	 */
	anyCategories (charLevel) {
		const categories = [...(charLevel >= EPIC_BOON_LEVEL ? ["EB"] : []), "G", "O"];
		const {classes} = this;
		const progressions = classes.keys.flatMap(key => (classes.entryOf(key)?.featProgression || [])
			.filter(({category, progression}) => Array.isArray(category) && progressionAt(progression, classes.levelOf(key)) > 0));
		const styles = progressions.flatMap(({category}) => category).filter(category => /^FS/.test(category));
		return [...new Set([...categories, ...styles])];
	}
}
