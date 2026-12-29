// The increases of ability scores that species, backgrounds, feats and class levels give, in the order of the character.
import {ABILITIES} from "../../util.js";
import {abilitySpec, describeAbilityAlt, onlyAbilityValue} from "../ability-increases.js";
import {withFreeAbilities} from "../more-abilities.js";

export class Increases {
	constructor ({rules, decisions}) {
		this.rules = rules;
		this.decisions = decisions;
		this.all = []; // {ability, amount, origin, max?}
	}

	/** Adds increases such as {str: 2, con: 1}. `max` is the highest score that they can reach, when it is not 20. */
	addEach (amounts, origin, max) {
		for (const [ability, amount] of Object.entries(amounts || {})) this.all.push({ability, amount, origin, max});
	}

	/** Adds the field `ability` of an entry: a list of alternatives, of which the player takes one. */
	add (alternatives, idPrefix, origin) {
		if (!Array.isArray(alternatives) || !alternatives.length) return;
		const grant = this.#oneOf(alternatives, `${idPrefix}:ability:alt`, origin);
		if (!grant) return;
		const {choose, max} = grant;
		const named = ABILITIES.filter(ab => typeof grant[ab] === "number").map(ab => [ab, grant[ab]]);
		this.addEach(Object.fromEntries(named), origin, max);
		if (!choose) return;
		const spec = abilitySpec(choose);
		spec.from = withFreeAbilities(spec.from, this.rules.freeAbilities);
		const picked = this.decisions.choose({
			id: `${idPrefix}:ability`, type: "ability", labelKey: "choice.ability", origin, spec, fixed: onlyAbilityValue(spec),
			params: {summary: describeAbilityAlt({choose})},
		});
		this.addEach(picked, origin, max || choose.max);
	}

	#oneOf (alternatives, id, origin) {
		if (alternatives.length === 1) return alternatives[0];
		const options = alternatives.map((alternative, value) => ({value, label: describeAbilityAlt(alternative)}));
		const index = this.decisions.choose({id, type: "alt", labelKey: "choice.ability", origin, options});
		return index === null ? null : alternatives[index];
	}
}
