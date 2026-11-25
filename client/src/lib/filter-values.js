// Filter values for spells and feats, read from 5etools entries. Plain functions without React code.
// The data is untrusted, so every field is checked and the results are always strings or lists of strings.

const ABILITY_NAMES = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};

const cap = text => (text ? text[0].toUpperCase() + text.slice(1) : "");
const words = list => (Array.isArray(list) ? list : []).filter(x => typeof x === "string" && x).map(x => cap(x.toLowerCase().slice(0, 40)));

/** Casting time group: Action, Bonus action, Reaction, Minute or longer, Other. */
function timeGroup (sp) {
	const unit = Array.isArray(sp?.time) ? sp.time[0]?.unit : null;
	if (unit === "action") return "Action";
	if (unit === "bonus") return "Bonus action";
	if (unit === "reaction") return "Reaction";
	if (unit === "minute" || unit === "hour" || unit === "day") return "Minute or longer";
	return "Other";
}

/** Duration group: Instantaneous, Concentration, Timed, Permanent, Special. */
function durationGroup (sp) {
	const d = Array.isArray(sp?.duration) ? sp.duration[0] : null;
	if (!d || typeof d !== "object") return "Special";
	if (d.type === "instant") return "Instantaneous";
	if (d.type === "timed") return d.concentration ? "Concentration" : "Timed";
	if (d.type === "permanent") return "Permanent";
	return "Special";
}

/** Values of a spell for the filter groups that the list offers besides level, school and source. */
export function spellFilterValues (sp) {
	const c = sp?.components && typeof sp.components === "object" ? sp.components : {};
	return {
		time: timeGroup(sp),
		duration: durationGroup(sp),
		components: ["v", "s", "m"].filter(k => c[k]).map(k => k.toUpperCase()),
		damage: words(sp?.damageInflict),
		save: words(sp?.savingThrow),
		condition: words(sp?.conditionInflict),
	};
}

/** Values of a feat: the abilities it can raise and the level prerequisites. */
export function featFilterValues (ft) {
	const abilityBonus = [];
	for (const a of Array.isArray(ft?.ability) ? ft.ability : []) {
		if (!a || typeof a !== "object") continue;
		const keys = a.choose && typeof a.choose === "object" ? (Array.isArray(a.choose.from) ? a.choose.from : []) : Object.keys(a);
		for (const k of keys) if (typeof k === "string" && Object.hasOwn(ABILITY_NAMES, k) && !abilityBonus.includes(ABILITY_NAMES[k])) abilityBonus.push(ABILITY_NAMES[k]);
	}
	const prereqLevel = [];
	for (const p of Array.isArray(ft?.prerequisite) ? ft.prerequisite : []) {
		const raw = p && typeof p === "object" ? p.level : null;
		const n = Number(raw && typeof raw === "object" ? raw.level : raw);
		const label = Number.isInteger(n) && n >= 1 && n <= 30 ? `Level ${n}` : null;
		if (label && !prereqLevel.includes(label)) prereqLevel.push(label);
	}
	return {abilityBonus, prereqLevel};
}
