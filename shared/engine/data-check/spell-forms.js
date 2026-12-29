// The forms of the spells that an entry gives: `additionalSpells`.
import {parseUid, plainName} from "../../util.js";
import {ABILITY_BY_NAME} from "./abilities.js";
import {fields, isObj, list, plain} from "./forms.js";

const lc = s => String(s ?? "").toLowerCase();

/** One spell of a list: its name, or a choice such as {choose: "level=1|class=Wizard"}. */
function spellMember (sp, note, ctx) {
	if (typeof sp === "string") {
		const {name} = parseUid(sp);
		if (ctx && !ctx.spells.has(plainName(name))) note("ref", name);
		return sp;
	}
	if (isObj(sp)) {
		if (typeof sp.choose === "string" || typeof sp.all === "string") return sp;
		if (isObj(sp.choose) && Array.isArray(sp.choose.from)) return sp;
		if (isObj(sp.choose) && typeof sp.choose.fromFilter === "string") {
			return {...sp, count: sp.count ?? sp.choose.count, choose: sp.choose.fromFilter};
		}
	}
	note("shape");
	return undefined;
}

/** What the number of uses in the data is for. Its keys are numbers, the proficiency bonus or an ability. */
const USE_PERIODS = new Set(["daily", "rest", "resource"]);
const NUMBER_OF_USES = /^(\d+|pb|str|dex|con|int|wis|cha)e?$/i;

/** The lists below one level: [spells], or {"_": [spells], daily: {"1": [spells]}}. `depth` ends the walk. */
function spellLists (v, note, ctx, depth = 0, period = null) {
	if (Array.isArray(v) || typeof v === "string") return list(spellMember)(v, note, ctx);
	if (isObj(v) && depth < 3) {
		const out = [];
		if (USE_PERIODS.has(period)) for (const k of Object.keys(v)) if (!NUMBER_OF_USES.test(k)) note("value", k);
		for (const [k, x] of Object.entries(v)) {
			const lists = x == null ? undefined : spellLists(x, note, ctx, depth + 1, k);
			if (lists !== undefined) out.push([k, lists]);
		}
		return Object.fromEntries(out);
	}
	note("shape");
	return undefined;
}

const spellsByLevel = (v, note, ctx) => {
	// A list without levels counts from the start.
	const byLevel = Array.isArray(v) ? {_: v} : v;
	if (!isObj(byLevel)) {
		note("shape");
		return undefined;
	}
	const out = [];
	for (const [k, x] of Object.entries(byLevel)) {
		if (x == null) continue;
		if (k !== "_" && !/^s?\d{1,2}$/.test(k)) {
			note("value", k);
			continue;
		}
		const lists = spellLists(x, note, ctx);
		if (lists !== undefined) out.push([k, lists]);
	}
	return Object.fromEntries(out);
};

const spellAbility = (v, note) => {
	if (typeof v === "string") return ABILITY_BY_NAME.get(lc(v)) || lc(v);
	const choose = isObj(v) && Array.isArray(v.choose) ? v.choose : [];
	const from = choose.map(a => ABILITY_BY_NAME.get(lc(a))).filter(Boolean);
	if (from.length) return {choose: from};
	note("shape", "ability");
	return undefined;
};

/** One entry of `additionalSpells`. */
export const spellBlock = fields({
	known: spellsByLevel, prepared: spellsByLevel, expanded: spellsByLevel, innate: spellsByLevel, ability: spellAbility, name: plain,
});
