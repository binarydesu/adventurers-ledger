// What changes a roll besides the numbers of the sheet: effects that are on, such as "+1d4 on saves", and conditions,
// such as disadvantage on attacks. `rollMods` lists them for a character, and `adjustRoll` applies them to one roll.
import {CRITICAL_ROOM, DICE_LIMITS, criticalDice, parseDice} from "../dice.js";
import {named} from "./parts.js";
import {ruleFor} from "./rule-differences.js";

/**
 * The targets of an effect that can take a die: rolls. All targets of the effects that a player makes are in MOD_TARGETS_RE of
 * shared/character.js. A state and a spell also have "check.str" for the checks with one ability, and "deathSave".
 */
export const isRollTarget = target => /^(attack|spellAttack|damage|check|save|initiative|deathSave|(?:save|check|attack)\.\w+|skill\.[a-z ]+)$/.test(target);
/** A single die or more of one kind, with a sign: "1d4", "+1d4" or "-1d6". */
export const EFFECT_DICE_RE = /^[+-]?\d{0,2}d(4|6|8|10|12|20)$/;

const ATTACKS = ["attack", "spellAttack"];

/** The effects of a character that are on. The switches are play state. */
export function activeEffects (char) {
	const on = new Set(Array.isArray(char?.state?.activeEffects) ? char.state.activeEffects : []);
	return (Array.isArray(char?.effects) ? char.effects : []).filter(e => e && on.has(e.id));
}

/** Whether an effect is "good" or "bad" for the character, or "neutral" when it is both. */
export function effectTone (changes) {
	const isBad = ({mode, dice, value}) => {
		if (mode) return mode === "disadvantage";
		return dice ? dice.startsWith("-") : value < 0;
	};
	const bad = changes.filter(isBad).length;
	if (!bad) return "good";
	return bad === changes.length ? "bad" : "neutral";
}

/** What the active effects add to a target, as parts of the value: [{name, value}]. */
export function effectParts (effects, target) {
	const changes = effects.flatMap(({name, changes: list}) => (Array.isArray(list) ? list.map(change => ({name, change})) : []));
	return changes.filter(({change}) => change?.target === target && Number.isInteger(change.value))
		.map(({name, change}) => named(name, Math.max(-99, Math.min(99, change.value))));
}

/** The numbers that the active effects add to a target. */
export const effectValues = (effects, target) => effectParts(effects, target).map(({value}) => value);

/** The name of an exhaustion level in the rolls. The line "On you" finds the texts of the level by it. */
export const exhaustionName = level => `Exhaustion ${level}`;

/** The rules of the conditions that are on, each with its name: [{name, rule}]. A condition without a row is left out. */
export function conditionRules (state, ruleset, nameOf = key => key) {
	const table = ruleFor(ruleset, "conditions");
	const out = [];
	for (const key of Array.isArray(state?.conditions) ? state.conditions : []) {
		const id = String(key).split("|")[0].toLowerCase();
		if (Object.hasOwn(table, id)) out.push({name: nameOf(key), rule: table[id]});
	}
	const tired = state?.exhaustion >= 1 ? ruleFor(ruleset, "exhaustion").modes(state.exhaustion) : null;
	if (tired) out.push({name: exhaustionName(state.exhaustion), rule: tired});
	return out;
}

/**
 * What changes the rolls: {name, source, targets, dice?, value?, mode?, fails?, note?}. `source` is "effect",
 * "condition" or "gear". `note` says why the gear changes the roll, see gear-rules.js, or that dice are only for the "marked"
 * target of a spell such as Hex, or for one that is "near".
 * `value` is only for a plain ability check, because the sheet shows the ability modifier there.
 */
export function rollMods (effects, conditions) {
	const out = [];
	for (const e of effects) {
		for (const c of Array.isArray(e.changes) ? e.changes : []) {
			if (c.dice) out.push({name: e.name, source: "effect", targets: [c.target], dice: c.dice, ...(c.note ? {note: c.note} : {})});
			else if (c.mode) out.push({name: e.name, source: "effect", targets: [c.target], mode: c.mode});
			else if (c.target === "check" && c.value) out.push({name: e.name, source: "effect", targets: ["ability"], value: c.value});
		}
	}
	for (const {name, rule} of conditions) {
		const add = (targets, change) => out.push({name, source: "condition", targets, ...change});
		if (rule.attack) add(ATTACKS, {mode: rule.attack});
		if (rule.check) add(["check"], {mode: rule.check});
		if (rule.initiative) add(["initiative"], {mode: rule.initiative});
		if (rule.save) add(["save"], {mode: rule.save});
		if (rule.saveOf) add(rule.saveOf.map(ab => `save.${ab}`), {mode: "disadvantage"});
		if (rule.fails) add(rule.fails.map(ab => `save.${ab}`), {fails: true});
	}
	return out;
}

const signed = text => (/^[+-]/.test(text) ? text : `+${text}`);

/** The tags of the rolls of the sheet: what each roll is, for the targets of `rollMods`. */
export const d20Tags = {
	initiative: ["initiative", "check", "check.dex"], // a Dexterity check
	spellAttack: ["spellAttack"],
	deathSave: ["save", "deathSave"],
	attack: ability => ["attack", `attack.${ability}`],
	damage: ["damage"],
	save: ability => ["save", `save.${ability}`],
	check: ability => ["check", "ability", `check.${ability}`],
	tool: ability => ["check", `check.${ability}`, "tool"],
	skill: (skill, ability) => ["check", `check.${ability}`, `skill.${skill}`],
};

/**
 * What stands beside a value that rolls: {dice, mode, fails, names}. `dice` is "+1d4" or "". `mode` is "advantage" or
 * "disadvantage", or null when nothing gives one or both cancel each other. The numbers of an effect are in the value already.
 */
export function shownEffects (mods, tags) {
	const fit = mods.filter(m => (m.dice || m.mode || m.fails) && m.targets.some(t => tags.includes(t)));
	if (!fit.length) return {dice: "", mode: null, fails: false, names: []};
	const {mode} = adjustRoll({expression: "1d20", tags}, mods);
	return {
		dice: fit.filter(m => m.dice).map(m => signed(m.dice)).join(""),
		mode: mode === "normal" ? null : mode,
		fails: fit.some(m => m.fails),
		names: [...new Set(fit.map(m => m.name))],
	};
}

/** The dice that effects add to a roll, each with what gives it: [{name, dice, note?}]. */
export const addedDice = (mods, tags) => mods.filter(m => m.dice && m.targets.some(target => tags.includes(target)))
	.map(({name, dice, note}) => ({name, dice: signed(dice), ...(note ? {note} : {})}));

/** Why a roll has its mode: {mode, advantage, disadvantage, fails}. The lists have the reasons of `adjustRoll`. */
export function rollReasons (mods, tags) {
	const {mode, reasons} = adjustRoll({expression: "1d20", tags}, mods);
	return {
		mode,
		advantage: reasons.filter(r => r.mode === "advantage"),
		disadvantage: reasons.filter(r => r.mode === "disadvantage"),
		fails: reasons.filter(r => r.fails),
	};
}

/**
 * One roll with everything that changes it. `tags` says what the roll is, for example ["save", "save.con"]. `mode` is
 * the choice of the player. Advantage and disadvantage together give a normal roll, however many there are. A
 * `critical` roll follows `criticalRule` (criticalDice), also with the dice of an effect, and the dice in `more` roll once.
 * `reasons` names what counts: [{name, mode?, fails?, note?}].
 */
export function adjustRoll ({expression, mode = "normal", tags = [], critical = false, criticalRule = null, more = ""}, mods = [], options = {}) {
	const {ignoreConditions = false} = options;
	const reasons = [];
	const addReason = ({name, note, mode: change, fails}) => {
		if (reasons.some(r => r.name === name && r.note === note && r.mode === change && Boolean(r.fails) === Boolean(fails))) return;
		reasons.push({name, ...(note ? {note} : {}), ...(change ? {mode: change} : {}), ...(fails ? {fails: true} : {})});
	};
	const fit = mods.filter(m => m.targets.some(t => tags.includes(t)) && !(ignoreConditions && m.source === "condition"));
	const modes = new Set([mode]);
	let text = expression;
	for (const m of fit) {
		const more = m.dice || (m.value ? String(m.value) : "");
		if (more) {
			const next = `${text}${signed(more)}`;
			// A roll that gets too long for the roller stays without the rest.
			const [room, terms] = critical ? [CRITICAL_ROOM, 2] : [0, 0];
			if (next.length > DICE_LIMITS.maxLength - room || parseDice(text).length >= DICE_LIMITS.maxTerms - terms) continue;
			text = next;
		}
		if (m.mode) modes.add(m.mode);
		addReason(m);
	}
	const [up, down] = [modes.has("advantage"), modes.has("disadvantage")];
	const single = up ? "advantage" : "disadvantage";
	return {expression: critical ? criticalDice(text, {rule: criticalRule, more}) : text, mode: up === down ? "normal" : single, reasons};
}
