// Who of the group takes part in a fight of the planner.
import {useState} from "react";
import {ENCOUNTER_LIMITS, fighters} from "@shared/encounter-plan.js";

/** Who of the group takes part, also the sidekicks, and characters that are not in the app. */
export function Group ({encounter, party, sidekicks, save, t}) {
	const [level, setLevel] = useState("");
	const {levels} = fighters(encounter, party.members, sidekicks);
	const next = level || String(levels[0] || 1);
	const everybody = [
		...party.members.map(m => ({id: m.characterId, name: m.name, level: m.summary?.level || 1})),
		...sidekicks.map(x => ({id: x.id, name: x.name, level: x.sidekick.level, helper: true})),
	];
	const toggle = (id, on) => save(e => ({absent: on ? [...e.absent, id] : e.absent.filter(x => x !== id)}));
	const addGuest = e => {
		e.preventDefault();
		save(x => ({guests: [...x.guests, Number(next)]}));
	};
	return <div className="enc-group">
		<div className="chips" role="group" aria-label={t("enc.group")}>
			{everybody.map(({id, name, level: n, helper}) => {
				const on = !encounter.absent.includes(id);
				return <button key={id} type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(id, on)}>
					{name} · {t(helper ? "enc.sidekick" : "enc.level", {n})}
				</button>;
			})}
			{encounter.guests.map((n, i) => <button key={`guest${i}`} type="button" className="chip on" aria-label={t("enc.removeGuest", {n})}
				title={t("enc.removeGuest", {n})} onClick={() => save(e => ({guests: e.guests.filter((_, j) => j !== i)}))}>{t("enc.guest", {n})} ✕</button>)}
		</div>
		{sidekicks.length ? <p className="small muted">{t("enc.sidekickHint")}</p> : null}
		{encounter.guests.length < ENCOUNTER_LIMITS.guests ? <form className="row small enc-group__add" onSubmit={addGuest}>
			<label className="row">{t("enc.addGuest")} <select value={next} onChange={e => setLevel(e.target.value)}>
				{Array.from({length: 20}, (_, i) => <option key={i} value={i + 1}>{t("enc.level", {n: i + 1})}</option>)}
			</select></label>
			<button className="btn btn-xs">{t("common.add")}</button>
		</form> : null}
	</div>;
}
