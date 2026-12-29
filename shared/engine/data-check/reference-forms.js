// The forms of the names of other entries: feats, features and items. Without `ctx`, no name is checked.
import {parseUid} from "../../util.js";
import {count, isObj, list, text} from "./forms.js";

/** One entry of `feats`: {"alert|xphb": true, any: 1, anyFromCategory: {category: ["O"]}}. */
export const featGrant = (v, note, ctx) => {
	const obj = typeof v === "string" ? Object.fromEntries([[v, true]]) : v;
	if (!isObj(obj)) {
		note("shape");
		return undefined;
	}
	const out = [];
	for (const [k, x] of Object.entries(obj)) {
		if (x == null || x === false) continue;
		if (k === "any") out.push([k, count(x)]);
		else if (k === "anyFromCategory") {
			const category = list(text)(isObj(x) ? x.category : x, () => {}) || [];
			if (category.length) out.push([k, {category, count: count(x.count)}]);
			else note("shape", k);
		} else if (/^any[A-Z]/.test(k)) note("value", k);
		else if (x !== true) note("shape", k);
		else {
			const key = ctx ? ctx.find("feat", k) : k;
			if (key) out.push([key, true]);
			else note("ref", parseUid(k).name);
		}
	}
	return Object.fromEntries(out);
};

/** The reference to a feature: a text, or an object with the text in the field of the kind. */
const refOf = (v, kind) => (isObj(v) ? v[kind] : v);

export const classFeatureRef = (v, note, ctx) => {
	const uid = refOf(v, "classFeature");
	if (!uid || typeof uid !== "string") {
		note("shape");
		return undefined;
	}
	const found = ctx ? ctx.findFeature("classFeature", uid) : uid;
	if (!found) {
		note("ref", uid.split("|")[0]);
		return undefined;
	}
	return typeof v === "string" ? found : {...v, classFeature: found};
};

export const subclassFeatureRef = (v, note, ctx) => {
	const uid = refOf(v, "subclassFeature");
	if (!uid || typeof uid !== "string") {
		note("shape");
		return undefined;
	}
	const found = ctx ? ctx.findFeature("subclassFeature", uid) : uid;
	if (!found) note("ref", uid.split("|")[0]);
	return found || undefined;
};

const EQUIPMENT_KEYS = ["equipmentType", "equipmentTypes", "value", "special"];
/** One thing of the starting equipment: an item name, {item, quantity}, or an object with one of EQUIPMENT_KEYS. */
const equipmentGrant = (v, note, ctx) => {
	const ref = typeof v === "string" || isObj(v) ? refOf(v, "item") : null;
	if (ref == null) {
		// A form that the app does not know would vanish without a word, so it is a finding.
		if (isObj(v) && !EQUIPMENT_KEYS.some(k => v[k] != null)) note("shape");
		return isObj(v) ? v : undefined;
	}
	if (typeof ref !== "string") {
		note("shape");
		return undefined;
	}
	const key = ctx ? ctx.find("item", ref) : ref;
	if (!key) {
		note("ref", parseUid(ref).name);
		return v;
	}
	return typeof v === "string" ? key : {...v, item: key};
};

/** One line of the starting equipment: {_: [things], a: [things], b: [things]}. */
export const equipmentLine = (v, note, ctx) => {
	if (!isObj(v)) {
		note("shape");
		return undefined;
	}
	const checked = Object.entries(v).map(([k, x]) => [k, list(equipmentGrant)(x, note, ctx)]);
	return Object.fromEntries(checked.filter(([, x]) => x !== undefined));
};
