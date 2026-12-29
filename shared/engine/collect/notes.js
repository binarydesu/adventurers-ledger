// The notes for the player: what the engine could not apply, and which rule a character does not meet.

const FIELDS = ["name", "code", "field", "value"];

export class Notes {
	constructor () {
		this.list = []; // {key, params}, as the result of `evaluate` has them
	}

	add (key, params) {
		this.list.push({key, params});
	}

	/** What the app could not read or apply in an entry of the data. The same note comes once. */
	addData (name, code, field, value = "") {
		const note = {name, code, field, value};
		const isKnown = this.list.some(({key, params}) => key === "warn.data" && FIELDS.every(f => params[f] === note[f]));
		if (!isKnown) this.add("warn.data", note);
	}

	/** What the data check found in an entry that the character has. */
	addChecked (ent) {
		for (const {code, field, value} of ent?._check || []) {
			// A spell without an entry has its own note, with the feature that gives it.
			if (code !== "ref" || field !== "additionalSpells") this.addData(ent.name, code, field, value);
		}
	}
}
