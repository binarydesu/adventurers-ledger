// The monsters that arrive in a later round of a fight.
import {useT} from "../../i18n/index.js";
import {patchWaiting, removeWaiting, waves} from "@shared/initiative.js";
import {SavedNumber} from "../ui.jsx";
import {hasStat, waveName} from "./init-helpers.js";

/** Monsters of one kind that arrive together. */
function WaveRow ({wave: w, change, onJoin, onRead}) {
	const t = useT();
	const name = waveName(w);
	const setArrives = n => change(now => patchWaiting(now, w.ids, {arrives: n, told: false}), t("init.step.arrives", {name, n}));
	return <li className="init-later__row">
		<b className="init-later__who">
			{hasStat(w) ? <button type="button" className="rd__ref" onClick={() => onRead(w)}>{name}</button> : name}
			{w.playersName ? <span className="small muted init-row__names">{t("init.playersSee", {name: w.playersName})}</span> : null}
		</b>
		<label className="row small">
			{t("init.arrives")} <SavedNumber min={1} max={999} value={w.arrives} aria-label={t("init.arrivesOf", {name})} onSave={setArrives} />
		</label>
		<button type="button" className="btn btn-sm" aria-label={t("init.addNowOf", {name})} onClick={() => onJoin(w.ids, name)}>{t("init.addNow")}</button>
		<button type="button" className="btn btn-sm" aria-label={t("init.removeOne", {name})} title={t("init.removeOne", {name})}
			onClick={() => change(now => removeWaiting(now, w.ids), t("init.step.remove", {name}))}>{"✕"}</button>
	</li>;
}

/** The monsters that arrive in a later round. Only the DM sees them. `onJoin(ids, step)` adds them to the fight. */
export function Later ({init, change, onJoin, onRead}) {
	const t = useT();
	const list = waves(init);
	if (!list.length) return null;
	return <section className="panel init-later" aria-label={t("init.later")}>
		<div className="panel__head">
			<h3 className="panel__title">{t("init.later")}</h3><span className="grow" /><span className="pill">{t("loot.private")}</span>
		</div>
		<ul className="list-plain">
			{list.map(w => <WaveRow key={w.ids[0]} wave={w} change={change} onJoin={onJoin} onRead={onRead} />)}
		</ul>
	</section>;
}
