// The changes of an effect or of a state in words, for the sheet and its dialogs.
import {DEFENSE_KINDS} from "@shared/engine/own-defenses.js";
import {COVER} from "@shared/engine/sheet/cover.js";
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
		const {targets = []} = byAmount.get(key) || {};
		byAmount.set(key, {targets: [...targets, c.target], note: c.note});
	}
	return [...byAmount.entries()].map(([key, {targets, note}]) => {
		const list = targetList(t, targets);
		const what = note ? `${list} (${t(`why.note.${note}`)})` : list;
		return MODES.includes(key) ? t(`effects.short.${key}`, {what}) : `${key} ${what}`;
	}).join(" · ");
}

const LISTS = [...DEFENSE_KINDS, "skills", "expertise"];
const SPEEDS = ["climb", "swim", "fly", "burrow"];

/** What some attacks get: "+2 to the attack roll, +1d6 fire damage (melee weapons)" or "Charisma for the attack and damage rolls". */
function boostText (t, {attack, damage, dice, type, of, words, ability}) {
	const more = [
		ability ? t("states.attackAbility", {ability: t(`ability.${ability}`)}) : null,
		attack ? t("states.attackRoll", {value: fmtMod(attack)}) : null,
		damage ? t("states.damage", {value: fmtMod(damage)}) : null,
		dice ? t("states.damage", {value: [`+${dice}`, type].filter(Boolean).join(" ")}) : null,
	].filter(Boolean).join(", ");
	const where = words || (of ? t(`states.weapons.${of}`) : null);
	return more && where ? `${more} (${where})` : more;
}

/** One row of the values of a state in words. */
function rowText (t, row) {
	const {kind, names, value, feet, times, of} = row;
	if (kind === "note") return rollNoteText(t, {...row, kind: row.roll});
	if (kind === "saves") return t("states.saves", {names: names.map(name => t(`ability.${name}`)).join(", ")});
	if (kind === "criticalFrom") return t("states.criticalFrom", {value});
	if (kind === "criticalLess") return t("states.criticalLess", {value});
	if (times) return `${t(`states.${kind}`)} ${t("states.timesWalk", {times})}`;
	if (kind === "attackBoost") return boostText(t, row);
	if (LISTS.includes(kind)) return t(`states.${kind}`, {names: names.map(displayName).join(", ")});
	if (kind === "sense") return `${displayName(names[0])} ${t("states.feet", {feet})}`;
	if (SPEEDS.includes(kind)) return `${t(`states.${kind}`)} ${feet === null ? t("states.asWalk") : t("states.feet", {feet})}`;
	if (kind === "acAtLeast" || kind === "armorClass" || kind === "speedTimes" || kind === "speedAtMost") return t(`states.${kind}`, {value});
	if (kind === "cover") return `${t(`cover.${value}`)} +${COVER.get(value)}`;
	if (["jumpTimes", "jump", "fall", "carry", "onlySpeed"].includes(kind)) return t(`states.${kind}`, {value});
	if (kind === "reach" || kind === "strengthDamage") return t(`states.${kind}`, {value: fmtMod(value)});
	return effectText(t, (of || [null]).map(one => ({target: one ? `${kind}.${one}` : kind, value})));
}

/** What a state or the effect of a spell changes, in a few words. `gives` is from @shared/engine/state-values.js. */
export const stateText = (t, {gives, changes}) => [
	...gives.map(row => rowText(t, row)).filter(Boolean), ...(changes.length ? [effectText(t, changes)] : []),
].join(" · ");

/** A note about rolls in words: "advantage on saves against being charmed". The condition comes from the text of the feature. */
export function rollNoteText (t, {targets, kind, condition, value, isOpen}) {
	const what = targets.includes("proficient") ? t("rollNotes.proficient") : targetList(t, targets);
	const when = isOpen ? t("rollNotes.seeText") : condition;
	// "advantage on attacks, only the next attack roll", "advantage on saves against poison"
	return [t(`rollNotes.${kind}`, {what, value}), when].filter(Boolean).join(/^only\b/.test(when || "") ? ", " : " ");
}
