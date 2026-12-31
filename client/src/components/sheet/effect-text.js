// The changes of an effect or of a state in words, for the sheet and its dialogs.
import {DEFENSE_KINDS} from "@shared/engine/own-defenses.js";
import {displayName, fmtMod} from "@shared/util.js";

/** The name of such a value for the player. */
export function targetLabel (t, target) {
	const [kind, of] = target.split(".");
	if (kind === "save" && of) return t("effects.target.saveOf", {ability: t(`ability.${of}`)});
	if (kind === "ability") return t("effects.target.score", {ability: t(`ability.${of}`)});
	if (kind === "skill") return t(`skill.${of}`, {fallback: displayName(of)});
	return t(`effects.target.${kind}`);
}

/** The size of one change: "+2", "+1d4" or "Advantage". */
export const amount = (t, c) => (c.mode ? t(`sheet.rollMode.${c.mode}`) : c.dice ? fmtMod(/^[+-]/.test(c.dice) ? c.dice : `+${c.dice}`) : fmtMod(c.value));

const MODES = ["advantage", "disadvantage"];

/** "attacks, Wisdom saves" */
function targetList (t, targets) {
	const attacks = targets.includes("attack") && targets.includes("spellAttack");
	return [...(attacks ? [t("effects.short.attacks")] : []), ...targets.filter(x => !(attacks && /^(attack|spellAttack)$/.test(x))).map(x => {
		const [kind, of] = x.split(".");
		if (kind === "skill" && of) return targetLabel(t, x);
		if (of && kind !== "passive") return t(`effects.short.${kind}Of`, {ability: t(`abilityShort.${of}`)});
		return t(`effects.short.${kind}`);
	})].join(", ");
}

/** The changes of an effect in a few words: "+1d4 attacks, saves". */
export function effectText (t, changes) {
	const byAmount = new Map();
	for (const c of changes) {
		const key = c.mode || (c.dice ? amount(t, c) : fmtMod(c.value));
		byAmount.set(key, [...(byAmount.get(key) || []), c.target]);
	}
	return [...byAmount.entries()].map(([key, targets]) => {
		const what = targetList(t, targets);
		return MODES.includes(key) ? t(`effects.short.${key}`, {what}) : `${key} ${what}`;
	}).join(" · ");
}

const LISTS = [...DEFENSE_KINDS, "skills"];
const SPEEDS = ["climb", "swim", "fly", "burrow"];

/** One row of the values of a state in words. */
function rowText (t, {kind, names, value, feet, times, of, attack, damage, words, ability}) {
	if (kind === "saves") return t("states.saves", {names: names.map(name => t(`ability.${name}`)).join(", ")});
	if (kind === "criticalFrom") return t("states.criticalFrom", {value});
	if (times) return `${t(`states.${kind}`)} ${t("states.timesWalk", {times})}`;
	if (kind === "attackBoost") {
		if (ability) return [t("states.attackAbility", {ability: t(`ability.${ability}`)}), ...(words ? [`(${words})`] : [])].join(" ");
		const more = [t("states.attackRoll", {value: fmtMod(attack)}), ...(damage ? [t("states.damage", {value: fmtMod(damage)})] : [])].join(", ");
		return words ? `${more} (${words})` : more;
	}
	if (LISTS.includes(kind)) return t(`states.${kind}`, {names: names.map(displayName).join(", ")});
	if (kind === "sense") return `${displayName(names[0])} ${t("states.feet", {feet})}`;
	if (SPEEDS.includes(kind)) return `${t(`states.${kind}`)} ${feet === null ? t("states.asWalk") : t("states.feet", {feet})}`;
	if (kind === "acAtLeast" || kind === "armorClass" || kind === "speedTimes") return t(`states.${kind}`, {value});
	if (kind === "reach" || kind === "strengthDamage") return t(`states.${kind}`, {value: fmtMod(value)});
	return effectText(t, (of || [null]).map(one => ({target: one ? `${kind}.${one}` : kind, value})));
}

/** What a state or the effect of a spell changes, in a few words. `gives` is from @shared/engine/state-values.js. */
export const stateText = (t, {gives, changes}) => [
	...gives.map(row => rowText(t, row)), ...(changes.length ? [effectText(t, changes)] : []),
].join(" · ");

/** A note about rolls in words: "advantage on saves against being charmed". The condition comes from the text of the feature. */
export function rollNoteText (t, {targets, kind, condition, value}) {
	const what = targets.includes("proficient") ? t("rollNotes.proficient") : targetList(t, targets);
	return [t(`rollNotes.${kind}`, {what, value}), condition].filter(Boolean).join(" ");
}
