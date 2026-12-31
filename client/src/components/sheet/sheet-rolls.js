// The rolls of the sheet. Effects and conditions change the rolls that name what they are.
import {criticalDice, d20Expr} from "@shared/dice.js";
import {adjustRoll, d20Tags} from "@shared/engine/roll-mods.js";
import {shoot} from "@shared/engine/consumables.js";
import {allTexts} from "@shared/engine/feature-text.js";
import {displayName} from "@shared/util.js";

/** The reasons for the label of a roll. When advantage and disadvantage cancel each other, each one has its sign. */
function reasonsText (t, reasons) {
	const isCancelled = ["advantage", "disadvantage"].every(mode => reasons.some(r => r.mode === mode));
	const sign = ({mode}) => (isCancelled && mode ? `${t(`why.mark.${mode}`)} ` : "");
	const texts = reasons.map(r => (r.fails ? t("sheet.rollFails", {name: r.name}) : `${sign(r)}${r.name}`));
	return [...new Set(texts)].join(", ");
}

/**
 * `rollMode` is the chosen advantage or disadvantage. `rollDice` rolls and logs. After a roll with `tags`,
 * `onRolled` is called, because "ignore conditions" counts for one roll only.
 */
export function sheetRolls ({sheet, t, rollDice, rollMode, ignoreConditions, onRolled}) {
	// The label says what counted. `mods` changes only this roll, in the form of the rollMods of the sheet.
	// The dice in `more` are only for a critical hit.
	const roll = async ({tags, critical, more, mods = [], ...opts}) => {
		const {criticalRule} = sheet;
		if (!tags) return rollDice(critical ? {...opts, expression: criticalDice(opts.expression, {rule: criticalRule, more})} : opts);
		const next = adjustRoll({...opts, tags, critical, criticalRule, more}, [...sheet.rollMods, ...mods], {ignoreConditions});
		const why = reasonsText(t, next.reasons);
		const label = why ? `${opts.label.slice(0, Math.max(20, 77 - why.length))} (${why})`.slice(0, 80) : opts.label;
		onRolled();
		return rollDice({...opts, expression: next.expression, mode: next.mode, label});
	};
	const modeOf = e => {
		if (e?.shiftKey) return "advantage";
		if (e?.ctrlKey) return "disadvantage";
		return rollMode;
	};
	const rollSkill = (e, sk) => {
		const expression = d20Expr(sheet.skills[sk].dice ?? sheet.skills[sk].total);
		const label = t(`skill.${sk}`, {fallback: displayName(sk)});
		return roll({expression, label, kind: "check", tags: d20Tags.skill(sk, sheet.skills[sk].ability), mode: modeOf(e)});
	};
	return {roll, modeOf, rollSkill};
}

/** Whether a text speaks of a hit. Its damage then belongs to an attack, and a critical hit counts for it. */
export const isOfHit = entries => allTexts(entries || []).some(text => /\bhits?\b/i.test(text));

/**
 * The rolls of the attacks, for the box "Actions". `change` is null in a read-only view. `critical` and `rolled` come from
 * useCritical. They are for all attacks of the page, so that Sneak Attack knows of the critical hit of a weapon.
 */
export function attackRolls ({roll, modeOf, change, critical, rolled, t, rule}) {
	/** The damage of a critical hit. `name` is what deals it. Gives the entry of the log, or null. */
	const criticalRoll = ({dice, more, tags}, name) => roll({
		expression: dice, label: t("sheet.criticalOf", {name}).slice(0, 80), kind: "damage", critical: true, more, ...(tags ? {tags} : {}),
	});
	return {
		critical,
		rolled,
		rule,
		criticalRoll,
		attack: async (e, a) => {
			const expression = d20Expr(a.toHitDice ?? a.toHit);
			const entry = await roll({expression, label: `${a.name} attack`, kind: "attack", tags: d20Tags.attack(a.ability), mods: a.mods, mode: modeOf(e)});
			if (!entry) return;
			rolled(a.id, entry, a.critical?.from);
			if (change && a.ammo?.id && a.ammo.qty > 0) change(c => shoot(c, a.ammo.id));
		},
		damage: (a, expression, note = "") => roll({expression, label: `${a.name} damage${note}`, kind: "damage", tags: ["damage"]}),
	};
}
