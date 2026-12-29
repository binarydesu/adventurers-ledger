// The features of a character, in the order in which it gets them.
import {featureRef} from "../data-index.js";

const lc = s => String(s ?? "").toLowerCase();

export class FeatureList {
	constructor ({notes}) {
		this.notes = notes;
		this.all = [];
	}

	/** Adds an entry of the data and returns its feature: {name, source, origin, entries, ref?} and the fields of `extra`. */
	add (ent, origin, extra = {}) {
		if (!ent) return null;
		this.notes.addChecked(ent);
		const ref = ent.className && ent.level ? {ref: featureRef(ent)} : {};
		const feature = {name: ent.name, source: ent.source, origin, entries: ent.entries || [], ...ref, ...extra};
		this.all.push(feature);
		return feature;
	}

	remove (feature) {
		this.all = this.all.filter(f => f !== feature);
	}

	/** Whether the list has an entry of the data. A feature that only the text of another one names does not count. */
	has ({name, source}) {
		return this.all.some(f => !f.nested && lc(f.name) === lc(name) && lc(f.source) === lc(source));
	}
}
