// The spells of a character as items of an export.

import {entity, slug} from "./item-documents.js";
import {spellPicture} from "./pictures.js";

const lc = s => String(s ?? "").toLowerCase();

// The keys of these tables come from the data. `__proto__: null` keeps "constructor" and the like out.
const SCHOOLS = Object.freeze({__proto__: null, A: "abj", C: "con", D: "div", E: "enc", V: "evo", I: "ill", N: "nec", T: "trs"});
const ACTIVATIONS = new Set(["action", "bonus", "reaction", "minute", "hour"]);
const DURATIONS = new Set(["round", "minute", "hour", "day", "turn"]);
const DISTANCES = new Map([["feet", "ft"], ["miles", "mi"], ["touch", "touch"], ["self", "self"]]);
const MEASURED = new Set(["feet", "miles"]);

function spellActivation (sp) {
	const time = Array.isArray(sp.time) ? sp.time[0] : null;
	const unit = lc(time?.unit);
	return {
		type: ACTIVATIONS.has(unit) ? unit : "special",
		value: Number(time?.number) || 1,
		condition: typeof time?.condition === "string" ? time.condition.slice(0, 200) : "",
	};
}

function spellRange ({range}) {
	const distance = range?.type === "point" ? range.distance : null;
	const units = DISTANCES.get(distance?.type);
	if (!units) return {value: "", units: "spec", special: ""};
	return {value: MEASURED.has(distance.type) ? String(Number(distance.amount) || 0) : "", units, special: ""};
}

function spellDuration (sp) {
	const d = Array.isArray(sp.duration) ? sp.duration[0] : null;
	if (d?.type === "instant") return {value: "", units: "inst"};
	if (d?.type === "permanent") return {value: "", units: "perm"};
	const units = lc(d?.duration?.type);
	if (d?.type === "timed" && DURATIONS.has(units)) return {value: String(Number(d.duration.amount) || 1), units};
	return {value: "", units: "spec"};
}

function spellProperties (sp) {
	const out = [];
	if (sp.components?.v) out.push("vocal");
	if (sp.components?.s) out.push("somatic");
	if (sp.components?.m) out.push("material");
	if (sp.meta?.ritual) out.push("ritual");
	if (Array.isArray(sp.duration) && sp.duration.some(d => d?.concentration)) out.push("concentration");
	return out;
}

function materialsText (material) {
	return (typeof material === "string" ? material : String(material?.text ?? "")).slice(0, 500);
}

const [NOT_PREPARED, PREPARED, ALWAYS_PREPARED] = [0, 1, 2];

/** The spells of a character: key -> {method, prepared, classKey}. */
function collectSpells ({sheet, pools}) {
	const spells = new Map();
	const {classes, other} = sheet.spellcasting;
	const set = (key, info) => {
		const prev = spells.get(key);
		spells.set(key, {classKey: null, ...prev, ...info, prepared: Math.max(prev?.prepared ?? NOT_PREPARED, info.prepared)});
	};
	for (const block of classes) {
		const ofClass = {method: block.progression === "pact" ? "pact" : "spell", classKey: block.classKey};
		for (const id of block.pools) {
			const kind = id.split(":").pop();
			const prepared = kind === "cantrips" || kind === "book" ? NOT_PREPARED : PREPARED;
			for (const key of pools.find(p => p.id === id)?.value || []) set(key, {...ofClass, prepared});
		}
		// The spellbook also has the spells that were copied into it.
		for (const key of block.spellbook || []) set(key, {...ofClass, prepared: NOT_PREPARED});
		for (const key of block.alwaysPrepared) set(key, {...ofClass, prepared: ALWAYS_PREPARED});
		for (const key of block.bonusKnown) set(key, {...ofClass, prepared: PREPARED});
	}
	for (const {key, kind} of other) {
		if (spells.has(key)) continue;
		set(key, kind === "innate" ? {method: "innate", prepared: NOT_PREPARED} : {method: "spell", prepared: PREPARED});
	}
	return spells;
}

/** `result` is the one of `evaluate`. */
export function addSpells (documents, result, idx) {
	for (const [key, {method, prepared, classKey}] of collectSpells(result)) {
		const sp = idx.spells.get(key);
		if (!sp) continue;
		const cls = classKey ? idx.classes.get(classKey) : null;
		documents.add({
			type: "spell",
			name: sp.name,
			img: spellPicture(sp),
			system: {
				identifier: slug(sp.name),
				description: documents.description([...(sp.entries || []), ...(sp.entriesHigherLevel || [])], "spell", sp),
				source: documents.sourceOf(sp),
				level: Number(sp.level) || 0,
				school: SCHOOLS[sp.school] || "evo",
				method, prepared,
				properties: spellProperties(sp),
				activation: spellActivation(sp),
				range: spellRange(sp),
				duration: spellDuration(sp),
				materials: {value: materialsText(sp.components?.m), consumed: false, cost: 0, supply: 0},
				sourceItem: cls ? `class:${slug(cls.name)}` : "",
			},
			flags: {key, ...entity("spell", sp)},
		});
	}
}
