// Why a roll has advantage or disadvantage, as a line that is always there: "▼ Disadvantage: Plate Armor (no training)".
import {useT} from "../../i18n/index.js";
import {addedDice, rollReasons} from "@shared/engine/roll-mods.js";
import {reasonName} from "./reason-text.js";
import {SourceName, TextWithNames} from "./SourceName.jsx";

/** A reason with its name as a link. In a row that is a button itself, the name stays text (`plain`). */
function ReasonName ({one, plain}) {
	const t = useT();
	if (plain) return reasonName(t, one);
	const note = reasonName(t, one).slice(one.name.length);
	return <><SourceName name={one.name} />{note}</>;
}
const namesOf = (list, plain) => list.map(one => ({key: `${one.name} ${one.note || ""}`, node: <ReasonName one={one} plain={plain} />}));

/** One direction with its sign. The sign stands beside the word, so the color is not the only sign. */
function Reason ({mode, reasons, plain}) {
	const t = useT();
	if (!reasons.length) return null;
	return <span className="roll-reason">
		<span className={`roll-mark roll-mark--${mode}`} aria-hidden="true">{t(`why.mark.${mode}`)}</span>{" "}
			<TextWithNames id={`why.${mode}`} list={namesOf(reasons, plain)} />
		
	</span>;
}

/** The dice that effects add to a roll: "+1d6 damage: Hex (only against the marked target)". Nothing without such dice. */
export function DiceReasons ({mods, tags, plain = false}) {
	const dice = addedDice(mods, tags);
	return dice.length ? <span className="roll-reasons small muted">
		{dice.map((one, i) => <span key={i} className="roll-reason">
			<TextWithNames id="why.moreDamage" params={{dice: one.dice}} list={namesOf([one], plain)} />
		</span>)}
	</span> : null;
}

/** `true` if RollReasons has something to show. */
export function hasReasons (mods, tags) {
	const {advantage, disadvantage, fails} = rollReasons(mods, tags);
	return [advantage, disadvantage, fails].some(reasons => reasons.length > 0);
}

/** `mods` and `tags` are the ones of adjustRoll. Nothing without a reason. */
export function RollReasons ({mods, tags, plain = false}) {
	const t = useT();
	const {mode, advantage, disadvantage, fails} = rollReasons(mods, tags);
	if (!hasReasons(mods, tags)) return null;
	return <span className="roll-reasons small muted">
		<Reason mode="fails" reasons={fails} plain={plain} />
		<Reason mode="advantage" reasons={advantage} plain={plain} />
		<Reason mode="disadvantage" reasons={disadvantage} plain={plain} />
		{mode === "normal" && advantage.length ? <span className="roll-reason">{t("why.cancelled")}</span> : null}
	</span>;
}
