// The rolls for the extra damage of a weapon, in the box "Actions".
import {useT} from "../../i18n/index.js";

/** The extra damage of an own item or a spell, such as 1d6 fire. Each kind has its own roll, because it has its own type. */
export function ExtraDamage ({a, damage}) {
	const t = useT();
	const title = x => [t("sheet.extraDamage"), x.from].filter(Boolean).join(": ");
	return (a.extra || []).map((x, i) => <span key={i}> + <button type="button" className="rollable" title={title(x)}
		aria-label={`${a.name}: ${x.dice} ${x.type}`} onClick={() => damage(a, x.dice, ` (${x.type})`)}>{x.dice}</button>{" "}
		<span className="small muted">{x.type}</span>
	</span>);
}
