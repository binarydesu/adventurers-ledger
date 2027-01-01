// The Decisions of a character: each Choice and each Pool, with the Answers that count. The Answers come from a
// document, so each one is checked against the options.
import {capital} from "../../util.js";
import {validateAbilityValue, validateAsiValue} from "../ability-increases.js";

/** The types whose Answer is one of the options, or several of them. */
const FROM_OPTIONS = ["pick", "alt", "entity"];

const valuesOf = options => new Set((options || []).map(o => String(o.value)));

/** Stored values come from documents: only strings and numbers are valid option values. */
function textOf (value) {
	if (typeof value === "string") return value;
	return typeof value === "number" && Number.isFinite(value) ? String(value) : null;
}

/** An option with `was` also takes the Answers with its older names. */
function currentName (options) {
	const names = new Map((options || []).flatMap(o => (o.was || []).map(w => [String(w), String(o.value)])));
	return value => names.get(value) ?? value;
}

/** Several options: the first `count` that are valid. Every character has the `given` ones, so they are never an Answer. */
function readPick ({options, count = 1, given = []}, raw) {
	const allowed = valuesOf(options);
	const names = new Set((Array.isArray(raw) ? raw : []).map(textOf).map(currentName(options)));
	const value = [...names].filter(v => v != null && allowed.has(v) && !given.includes(v)).slice(0, count);
	return {value, complete: value.length >= Math.min(count, options.length - given.length)};
}

function readOne ({type, options}, raw) {
	const value = textOf(raw);
	if (value === null || !valuesOf(options).has(value)) return {value: null, complete: false};
	return {value: type === "alt" ? Number(value) : value, complete: true};
}

/** A short text that the player writes. It stays as stored, so the builder can show each key stroke. */
function readName ({maxLength}, raw) {
	const value = typeof raw === "string" && raw.trim() ? raw.slice(0, maxLength) : null;
	return {value, complete: value !== null};
}

export class DecisionList {
	/** @param {import("./rules.js").Rules} rules */
	constructor ({char, freeAbilities}, notes) {
		this.char = char;
		this.freeAbilities = freeAbilities;
		this.notes = notes;
		this.choices = [];
		this.pools = [];
	}

	/** The Answer of the document, as it is. */
	stored (id) {
		return this.char.choices?.[id];
	}

	/** The values of a Pool in the document, as texts. They do not have to be options. */
	storedPool (id) {
		const values = this.char.pools?.[id];
		return Array.isArray(values) ? values.map(String) : [];
	}

	/**
	 * Registers a Choice and returns the value that counts, or null when it is open or not valid.
	 * def: {id, type, labelKey, params?, origin, count?, options?, spec?, fallback?, fixed?, given?, optional?}. The
	 * `fallback` counts while nothing is stored. `fixed` is the only possible Answer: it counts in any case. `given` are
	 * options that every character has. `optional` is never open.
	 */
	choose (def) {
		const {fallback, ...shown} = def;
		const {value, complete} = this.#read(def, def.fixed ?? this.stored(def.id) ?? fallback);
		let missing = !complete && !def.optional;
		// A Decision without any valid option can never be completed: report it instead of keeping it open.
		if (def.options && !def.options.length && FROM_OPTIONS.includes(def.type) && !def.optional) {
			missing = false;
			this.notes.add("warn.noOptions", {id: def.id});
		}
		this.choices.push({...shown, value, missing});
		return value;
	}

	/**
	 * One of several alternatives of the data, or null when there is none yet. A single one needs no Choice.
	 * `def` as for `choose`. `describe(alternative)` gives the text of the label.
	 */
	chooseOneOf (alternatives, def, describe) {
		if (!Array.isArray(alternatives) || !alternatives.length) return null;
		if (alternatives.length === 1) return alternatives[0];
		const options = alternatives.map((alternative, value) => ({value, label: capital(describe(alternative))}));
		const index = this.choose({type: "alt", options, ...def});
		return index === null ? null : alternatives[index];
	}

	#read (def, raw) {
		switch (def.type) {
			case "pick": return readPick(def, raw);
			case "name": return readName(def, raw);
			case "alt":
			case "entity": return readOne(def, raw);
			case "ability": return validateAbilityValue(def.spec, raw);
			case "asi": return validateAsiValue(raw, valuesOf(def.options), this.freeAbilities);
			default: return {value: null, complete: false};
		}
	}

	/** An open step of the builder that is not answered in `choices`, such as the species. */
	addOpen (id, labelKey = `choice.${id}`) {
		this.choices.push({id, type: id, labelKey, origin: {type: id}, missing: true, value: null});
	}

	find (id) {
		return this.choices.find(c => c.id === id) || null;
	}

	/** A Choice that has its Answer already. null for an open one and for one that does not exist. */
	answered (id) {
		return this.choices.find(c => c.id === id && !c.missing) || null;
	}

	/** Registers a Pool and returns the values of the character that count. */
	addPool (def) {
		const value = this.poolValue(def.id, def.options, def.limit);
		this.pools.push({...def, value});
		return value;
	}

	/** The stored values of a Pool that are options of it. */
	poolValue (id, options, limit) {
		const allowed = valuesOf(options);
		const value = [...new Set(this.storedPool(id).map(currentName(options)))].filter(v => allowed.has(v));
		if (value.length > limit) this.notes.add("warn.poolOver", {pool: id, limit});
		return value;
	}

	/** Marks the open Pools and counts all open Decisions. A Pool is open when it has fewer values than its limit allows. */
	countOpen () {
		for (const p of this.pools) p.missing = !p.optional && p.value.length < Math.min(p.limit, p.options.length);
		const choices = this.choices.filter(c => c.missing).length;
		const pools = this.pools.filter(p => p.missing).length;
		return {pendingChoices: choices, pendingPools: pools, pending: choices + pools};
	}
}
