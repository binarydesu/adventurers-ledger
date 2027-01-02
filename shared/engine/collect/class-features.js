// The features of classes and subclasses: what one of them gives, and the Decisions in its text.
import {slug, stripTags, summarizeEntries} from "../../util.js";
import {getClassFeature, getSubclassFeature} from "../data-index.js";
import {collectOptionBlocks} from "../feature-refs.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
import {chosenIncrease, scoreIncreases} from "../score-texts.js";
import {chooseNamedOptions} from "./trait-choices.js";

const FOR_A_TIME = /\b(while|until|as a reaction|bonus action|for (the next )?(\d+|one|a) (minute|hour|round|turn)s?)\b/i;

/** Whether a sentence in the text gives a resistance or an immunity without an end. */
function hasLastingDefense ({entries}) {
	const sentences = stripTags(JSON.stringify(entries || [])).split(/(?<=[.!])\s|","|"\]/);
	return sentences.some(s => /\b(resist|immun|vulnerab)/i.test(s) && /\byou\b/i.test(s) && !FOR_A_TIME.test(s));
}

export class ClassFeatures {
	/** The collectors that it fills, see collectors.js. */
	constructor ({rules, notes, decisions, features, increases, grants, favored, values}) {
		Object.assign(this, {rules, notes, decisions, features, increases, grants, favored, values});
	}

	/**
	 * Adds a feature. The books give most of its effects as text (see curated.js), but homebrew often has them as fields,
	 * like a feat. `isBound`: another feature gives it only for a time or by a choice, so the values in its text do not count.
	 */
	add (ent, origin, extra, idPrefix, isBound = false) {
		if (!ent) return null;
		const feature = this.features.add(ent, origin, extra);
		const id = `${idPrefix}:gain:${slug(ent.name)}`;
		this.increases.add(ent.ability, id, origin);
		this.grants.add(this.#withLastingDefenses(ent), id, origin);
		if (!isBound) {
			this.increases.add(chosenIncrease(ent), id, origin);
			for (const {amounts, max} of scoreIncreases(ent)) this.increases.addEach(amounts, origin, max);
			this.values.addFromText(ent, extra.classKey);
			this.grants.addResistanceFromText(ent, id, origin);
			this.grants.addFromText(ent, id, origin, this.rules.idx.classes.get(extra.classKey));
			this.favored.add(feature, id, origin);
			chooseNamedOptions(ent, feature, {idPrefix: id, classKey: extra.classKey, flags: {classKey: extra.classKey}}, this);
		}
		return feature;
	}

	/** A resistance that a feature gives only for a time is not on the sheet all the time. The notes name it. */
	#withLastingDefenses (ent) {
		const given = DEFENSE_KINDS.filter(kind => ent[kind]?.length);
		if (!given.length || hasLastingDefense(ent)) return ent;
		for (const kind of given) this.notes.addData(ent.name, "time", kind);
		return {...ent, ...Object.fromEntries(DEFENSE_KINDS.map(kind => [kind, null]))};
	}

	/**
	 * "Choose one of these features" blocks (5etools `options` entries with feature references,
	 * e.g. 2024 Divine Order, Totem Spirit, Hunter's Prey) become Decisions. Option lists of optional
	 * features (maneuvers, invocations) are in their Pools instead. `onPicked` gets the reference of each picked feature. A
	 * picked feature can open Decisions of its own, and they come before the ones of the next block.
	 */
	chooseOptions (feat, idPrefix, origin, onPicked) {
		collectOptionBlocks(feat.entries).forEach((block, i) => {
			const options = block.entries.map(entry => this.#optionOf(entry)).filter(Boolean);
			const count = Math.min(block.count, options.length);
			const picked = this.decisions.choose({
				id: `${idPrefix}:${slug(feat.name)}${i ? `:${i}` : ""}`,
				type: "pick",
				count,
				params: {count, name: feat.name},
				labelKey: "choice.featureOption",
				origin: {...origin, feature: feat.name},
				options,
				help: {name: feat.name, text: summarizeEntries(feat.entries, 220)},
			});
			for (const ref of picked) onPicked(ref);
		});
	}

	#optionOf ({type, classFeature, subclassFeature}) {
		const {idx, allowsSource} = this.rules;
		const ref = classFeature || subclassFeature;
		const ent = type === "refClassFeature" ? getClassFeature(idx, ref) : getSubclassFeature(idx, ref);
		if (!ent || !allowsSource(ent.source)) return null;
		return {value: String(ref), label: ent.name, source: ent.source, summary: summarizeEntries(ent.entries, 200)};
	}
}
