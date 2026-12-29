// The Modes of a character: which of its features have one, and what the player has picked. modes.js reads the texts.
import {collectRefs, stateOf} from "../feature-refs.js";
import {modeId, modeOptions, modeParts, modeRule, pickedMode} from "../modes.js";

const lc = s => String(s ?? "").toLowerCase();

export class ModePicks {
	/** `classes` is the ClassProgress of the character. */
	constructor ({rules, classes}) {
		this.state = rules.char.state;
		this.classes = classes;
		this.byId = new Map(); // id -> {id, name, rule, classKey, options, value, feature}
		this.idle = []; // the features behind the options that are not in use
	}

	/**
	 * What a feature of a class has to do with a Mode: {mode, parts}, or null. `parts` splits its text into its options. The
	 * feature with the choice comes first and gives the options.
	 */
	of (feat, classKey) {
		const rule = feat && classKey ? modeRule(feat.name, this.classes.entryOf(classKey)?.name) : null;
		if (!rule) return null;
		const id = modeId(rule, classKey);
		if (!this.byId.has(id) && lc(feat.name) === lc(rule.feature)) this.#open(id, rule, feat, classKey);
		const mode = this.byId.get(id);
		return mode ? {mode, parts: modeParts(feat, mode.options)} : null;
	}

	#open (id, rule, feature, classKey) {
		const options = modeOptions(feature.entries);
		if (!options.length) return;
		this.byId.set(id, {id, name: feature.name, rule, classKey, options, value: pickedMode(this.state, id, options), feature});
	}

	/** The same as `of`, but only when the player has picked an option. */
	pickedIn (feat, classKey) {
		const found = this.of(feat, classKey);
		return found?.mode.value ? found : null;
	}

	/** Whether a class has a Mode with a picked option. Without a class: any class. */
	hasPick (classKey = null) {
		return [...this.byId.values()].some(m => m.value && (classKey === null || m.classKey === classKey));
	}

	/**
	 * What binds a feature that the text of another one names, see `stateOf`. `play` is "used" for the picked option of
	 * a Mode and "idle" for the others.
	 */
	boundIn (feat, ref, classKey) {
		const {mode, parts} = this.of(feat, classKey) || {};
		if (!mode) return {state: stateOf(feat, ref), play: null};
		const own = String(ref);
		const isInside = block => collectRefs(block.entries).some(r => String(r.ref) === own);
		// The options that name the feature: as the option itself, or in the text of the option.
		const values = [...parts.blocks].filter(([, block]) => isInside(block)).map(([value]) => value);
		if (parts.refs.has(own)) values.push(parts.refs.get(own));

		if (!values.length) return {state: stateOf(mode.value ? parts.common : feat, ref), play: null};
		if (!mode.value) return {state: stateOf(feat, ref), play: "idle"};
		if (!values.includes(mode.value)) return {state: "choice", play: "idle"};
		return {state: parts.refs.has(own) ? null : stateOf(parts.blocks.get(mode.value), ref), play: "used"};
	}
}
