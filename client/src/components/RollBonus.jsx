// A bonus that rolls, with what effects, conditions and gear do to it: "+5+1d4" with Bless, or "+5" and a mark for advantage.
import {useT} from "../i18n/index.js";
import {Bonus} from "./ui.jsx";
import {fmtMod} from "@shared/util.js";
import {shownEffects} from "@shared/engine/roll-mods.js";

/** The bonus as a text, for a label. */
export function rollBonusText (value, mods, tags) {
	const {dice} = shownEffects(mods, tags);
	return `${fmtMod(value)}${fmtMod(dice)}`;
}

/** `mods` are the rollMods of the sheet, and `tags` says what the roll is, as in adjustRoll. */
export function RollBonus ({value, mods, tags}) {
	const t = useT();
	const {dice, mode: rollMode, fails, names} = shownEffects(mods, tags);
	const mode = fails ? "fails" : rollMode;
	if (!names.length) return <Bonus value={value} />;
	const title = mode ? `${t(`why.${mode}`, {names: names.join(", ")})}` : names.join(", ");
	return <span title={title}>
		<Bonus value={dice ? `${fmtMod(value)}${dice}` : value} />
		{mode ? <span className={`roll-mark roll-mark--${mode}`} role="img" aria-label={title}>{t(`why.mark.${mode}`)}</span> : null}
	</span>;
}
