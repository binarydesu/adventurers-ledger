// The counters of the spell slots, of the pact slots and of the spell points. The Spells tab has them in boxes, and the
// box "Actions" has them in one line. All of them change the same play state.
import {useT} from "../../i18n/index.js";
import {Pips} from "../ui.jsx";
import {Counter} from "../Counter.jsx";
import {spellLevelLabel} from "../../lib/format.js";
import {setPoints, spentPoints} from "@shared/engine/spell-points.js";

const Left = ({used, max}) => <span className="small">{max - used} / {max}</span>;

/** The slots of one level. `setState` is null for a viewer who cannot change the play state. */
export function SlotCounter ({casting, level, state, setState}) {
	const t = useT();
	const max = casting.slots[level - 1];
	const used = Math.min(max, state.slotsUsed[level - 1] || 0);
	if (!setState) return <Left used={used} max={max} />;
	return <Pips variant="orb" max={max} used={used} label={t("slots.ofLevel", {level: spellLevelLabel(level)})} onSet={v => setState(s => {
		s.slotsUsed[level - 1] = v;
	})} />;
}

export function PactCounter ({casting, state, setState}) {
	const t = useT();
	const {count} = casting.pact;
	const used = Math.min(count, state.pactUsed || 0);
	if (!setState) return <Left used={used} max={count} />;
	return <Pips variant="orb" max={count} used={used} label={t("slots.pact")} onSet={v => setState(s => {
		s.pactUsed = v;
	})} />;
}

export function PointCounter ({casting, state, setState}) {
	const t = useT();
	const {slots, points} = casting;
	const {used} = spentPoints(state, slots);
	if (!setState) return <Left used={used} max={points.max} />;
	return <Counter max={points.max} used={used} meter label={t("points.title")} onSet={v => setState(s => setPoints(s, slots, v))} />;
}

/** The levels that have slots. With spell points there are none, because the points take their place. */
export const slotLevels = casting => (casting.points ? [] : casting.slots.map((n, i) => (n ? i + 1 : 0)).filter(Boolean));

/** All of them in one line. A character without spell slots has no line. */
export function SlotLine (props) {
	const t = useT();
	const {casting} = props;
	const levels = slotLevels(casting);
	if (!levels.length && !casting.points && !casting.pact) return null;
	const one = (key, label, counter) => <span key={key} className="slot-line__one"><span className="small muted">{label}</span> {counter}</span>;
	return <div className="slot-line" role="group" aria-label={t(casting.points ? "points.title" : "sheet.slots")} data-testid="slot-line">
		{casting.points ? one("points", `${t("points.title")}:`, <PointCounter {...props} />) : null}
		{levels.length ? <span className="small muted">{t("sheet.slots")}:</span> : null}
		{levels.map(level => one(level, spellLevelLabel(level), <SlotCounter {...props} level={level} />))}
		{casting.pact ? one("pact", `${t("sheet.pactSlots", {level: casting.pact.level})}:`, <PactCounter {...props} />) : null}
	</div>;
}
