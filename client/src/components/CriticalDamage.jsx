// The damage of a critical hit: the buttons that come after an attack roll with a number that is high enough. The rule for
// the damage is the one of the party, or the one of the character without a party, see criticalDice in @shared/dice.js.
import {useState} from "react";
import {CRITICAL_RULES, criticalDice} from "@shared/dice.js";
import {useT} from "../i18n/index.js";
import {SourceName, TextWithNames} from "./sheet/SourceName.jsx";

const hasDice = expression => /d/.test(expression || "");
/** Without dice, only the rule that doubles everything changes a damage. */
const isChanged = (dice, rule) => Boolean(dice) && (hasDice(dice) || rule === "double");

/** The last attack roll of a table that was a critical hit: {of, roll, isSpell}, or null. `rolled(of, entry, from, isSpell)` takes each attack roll. */
export function useCritical () {
	const [critical, setCritical] = useState(null);
	const rolled = (of, entry, from = 20, isSpell = false) => {
		if (entry) setCritical(entry.result.natural >= from ? {of, roll: entry.id, isSpell} : null);
	};
	return {critical, rolled};
}

/** "Critical hit", with the name of the rule when it is not the one of the books. */
export const criticalName = (t, rule) => (CRITICAL_RULES.includes(rule) ? t(`sheet.critical.${rule}`) : t("sheet.critical"));

/**
 * One button for each damage of the hit: `rolls` are [{dice, more?, group?, name?}]. A button goes away after its roll, with the others
 * of its `group`, because they are the same damage with another grip. `onRoll(one)` rolls, and gives the entry or null.
 * The parent gives the id of the attack roll as the key, so that the next critical hit has all buttons again.
 */
export function CriticalDamage ({rolls, rule, onRoll, children = null}) {
	const t = useT();
	const [done, setDone] = useState([]);
	const groupOf = (one, i) => one.group ?? i;
	const left = rolls.map((one, i) => ({...one, group: groupOf(one, i)})).filter(({dice, group}) => isChanged(dice, rule) && !done.includes(group));
	if (!left.length) return null;
	const make = async one => {
		if (await onRoll(one)) setDone(list => [...list, one.group]);
	};
	return <span className="attack-critical" role="status">
		{left.map((one, i) => <button key={i} type="button" className="btn btn-xs btn-primary" onClick={() => make(one)}>
			{one.name ? `${one.name}: ` : ""}{criticalName(t, rule)}{" "}
			<b>{criticalDice(one.dice, {rule, more: one.more}).replace(")*2", ") × 2")}</b>
		</button>)}
		{children}
	</span>;
}

/** From which number an attack is a critical hit, and what gives it. */
export function CriticalFrom ({critical}) {
	if (!critical) return null;
	const list = critical.reasons.map(name => ({key: name, node: <SourceName name={name} />}));
	return <div className="small muted"><TextWithNames id="why.criticalFrom" params={{from: critical.from}} list={list} /></div>;
}

/** More damage of the last attack, such as Sneak Attack, when that attack was a critical hit with a weapon. */
export function CriticalOfHit ({attacks, dice, name}) {
	const {critical, rule, criticalRoll} = attacks;
	if (!critical || critical.isSpell) return null;
	return <CriticalDamage key={critical.roll} rolls={[{dice, name}]} rule={rule} onRoll={one => criticalRoll(one, name)} />;
}
