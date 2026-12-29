// The rolls of a party, the newest first.
import {useState} from "react";
import {useT} from "../../i18n/index.js";

const ROLLS_AT_FIRST = 10;

function RollRow ({entry: e, onShow}) {
	const t = useT();
	const mode = e.result.mode !== "normal" ? ` · ${e.result.mode}` : "";
	return <div className="roll-log__row">
		<b className="roll-log__total">{e.result.total}</b>
		<div className="roll-log__what">
			<div>
				<b>{e.characterName || e.username}</b> <span>{e.label || e.result.expression}</span>
				{e.text ? <div className="roll-log__text">{e.text}</div> : null}
				<div className="small muted">{e.result.expression}{mode}{e.secret ? ` · ${t("party.secretRoll")}` : ""}</div>
			</div>
			{e.secret
				? <button type="button" className="btn btn-xs" aria-label={t("dice.showOne", {name: e.label || e.result.expression})}
					onClick={() => onShow(e)}>{t("dice.show")}</button>
				: null}
		</div>
		<span className="small muted">{new Date(e.at).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"})}</span>
	</div>;
}

/** `onShow(roll)` shows a secret roll to the players. Only the DM has secret rolls in the log. */
export function RollLog ({log, onShow}) {
	const t = useT();
	const [all, setAll] = useState(false);
	return <section className="panel" aria-label={t("party.rolls")}>
		<div className="panel__head"><h3 className="panel__title">{t("party.rolls")}</h3></div>
		<div className="panel__body roll-log">
			{log.length
				? (all ? log : log.slice(0, ROLLS_AT_FIRST)).map(e => <RollRow key={e.id} entry={e} onShow={onShow} />)
				: <p className="muted">{t("dice.empty")}</p>}
			{!all && log.length > ROLLS_AT_FIRST
				? <button type="button" className="btn btn-sm mt" onClick={() => setAll(true)}>{t("party.rollsAll", {n: log.length})}</button>
				: null}
		</div>
	</section>;
}
