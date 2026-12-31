// Why a roll has advantage or disadvantage, as a line that is always there: "▼ Disadvantage: Plate Armor (no training)".
import {useT} from "../../i18n/index.js";
import {addedDice, rollReasons} from "@shared/engine/roll-mods.js";
import {reasonName} from "./reason-text.js";

/** One direction with its sign. The sign stands beside the word, so the color is not the only sign. */
function Reason ({mode, reasons}) {
	const t = useT();
	if (!reasons.length) return null;
	const names = reasons.map(reason => reasonName(t, reason)).join(", ");
	return <span className="roll-reason">
		<span className={`roll-mark roll-mark--${mode}`} aria-hidden="true">{t(`why.mark.${mode}`)}</span> {t(`why.${mode}`, {names})}
	</span>;
}

/** The dice that effects add to a roll: "+1d6 damage: Hex (only against the marked target)". Nothing without such dice. */
export function DiceReasons ({mods, tags}) {
	const t = useT();
	const dice = addedDice(mods, tags);
	return dice.length ? <span className="roll-reasons small muted">
		{dice.map((one, i) => <span key={i} className="roll-reason">{t("why.moreDamage", {dice: one.dice, name: reasonName(t, one)})}</span>)}
	</span> : null;
}

/** `true` if RollReasons has something to show. */
export function hasReasons (mods, tags) {
	const {advantage, disadvantage, fails} = rollReasons(mods, tags);
	return [advantage, disadvantage, fails].some(reasons => reasons.length > 0);
}

/** `mods` and `tags` are the ones of adjustRoll. Nothing without a reason. */
export function RollReasons ({mods, tags}) {
	const t = useT();
	const {mode, advantage, disadvantage, fails} = rollReasons(mods, tags);
	if (!hasReasons(mods, tags)) return null;
	return <span className="roll-reasons small muted">
		<Reason mode="fails" reasons={fails} />
		<Reason mode="advantage" reasons={advantage} />
		<Reason mode="disadvantage" reasons={disadvantage} />
		{mode === "normal" && advantage.length ? <span className="roll-reason">{t("why.cancelled")}</span> : null}
	</span>;
}
