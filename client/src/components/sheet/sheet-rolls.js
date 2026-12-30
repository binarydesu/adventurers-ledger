// The rolls of the sheet. Effects and conditions change the rolls that name what they are.
import {d20Expr} from "@shared/dice.js";
import {adjustRoll, d20Tags} from "@shared/engine/roll-mods.js";
import {shoot} from "@shared/engine/consumables.js";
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
	const roll = async ({tags, critical, more, mods = [], ...opts}) => {
		if (!tags) return rollDice(opts);
		const next = adjustRoll({...opts, tags, critical, more}, [...sheet.rollMods, ...mods], {ignoreConditions});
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

/** The rolls of the attacks, for the box "Actions". `change` is null in a read-only view. */
export function attackRolls ({sheet, roll, modeOf, change, critical, setCritical, t}) {
	return {
		critical,
		attack: async (e, a) => {
			const expression = d20Expr(a.toHitDice ?? a.toHit);
			const entry = await roll({expression, label: `${a.name} attack`, kind: "attack", tags: d20Tags.attack(a.ability), mods: a.mods, mode: modeOf(e)});
			if (!entry) return;
			setCritical(entry.result.natural >= sheet.criticalFrom ? a.id : null);
			if (change && a.ammo?.id && a.ammo.qty > 0) change(c => shoot(c, a.ammo.id));
		},
		damage: (a, expression, note = "") => roll({expression, label: `${a.name} damage${note}`, kind: "damage", tags: ["damage"]}),
		criticalDamage: async (a, expression, more) => {
			const label = t("sheet.criticalOf", {name: a.name});
			if (await roll({expression, label, kind: "damage", tags: ["damage"], critical: true, more})) setCritical(null);
		},
	};
}
