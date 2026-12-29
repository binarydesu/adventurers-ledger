// What an own item does by the rules, as short texts: "+1 to attack and damage", "+1d6 fire damage".
import {BONUS_FIELDS} from "@shared/engine/item-rules.js";
import {displayName} from "@shared/util.js";

const signed = n => (n < 0 ? `−${-n}` : `+${n}`);

export function itemRulesText (rules, t) {
	if (!rules) return [];
	const out = [];
	for (const field of BONUS_FIELDS) if (rules[field]) out.push(t(`itemRule.${field}`, {bonus: signed(rules[field])}));
	for (const x of rules.extra || []) out.push(t("itemRule.extra", {dice: x.dice, type: x.type}));
	for (const [ab, x] of Object.entries(rules.abilities || {})) {
		const ability = t(`ability.${ab}`);
		out.push(x.set ? t("itemRule.abilitySet", {ability, score: x.set}) : t("itemRule.abilityAdd", {ability, bonus: signed(x.add)}));
	}
	if (rules.resist) out.push(t("itemRule.resist", {types: rules.resist.map(displayName).join(", ")}));
	if (rules.charges) {
		const back = rules.recharge ? t(`itemRule.recharge.${rules.recharge}`) + (rules.regain ? ` (${rules.regain})` : "") : null;
		out.push(t("itemRule.charges", {n: rules.charges}) + (back ? `, ${back}` : ""));
	}
	return out;
}
