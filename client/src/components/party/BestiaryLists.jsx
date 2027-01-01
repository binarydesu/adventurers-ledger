// The monster lists of the Bestiary of the 5etools site. The DM makes an encounter from one of them.
import {useEffect, useState} from "react";
import {siteEncounters} from "@backend";
import {useT} from "../../i18n/index.js";
import {planFrom} from "../../lib/bestiary-list.js";
import {Modal, NoList, Spinner} from "../ui.jsx";
import {ENCOUNTER_LIMITS} from "@shared/encounter-plan.js";

/** What the encounter will not have, as texts. */
function notesOf ({missing, changed, tooMany}, t) {
	return [
		missing.length ? t("enc.bestiary.missing", {names: missing.join(", ")}) : null,
		changed.length ? t("enc.bestiary.changed", {names: changed.join(", ")}) : null,
		tooMany ? t("enc.bestiary.tooMany", {rows: ENCOUNTER_LIMITS.monsters, count: ENCOUNTER_LIMITS.count}) : null,
	].filter(Boolean);
}

function ListRow ({list, byKey, busy, onTake}) {
	const t = useT();
	const name = (list.name || t("enc.bestiary.open")).slice(0, 80);
	const plan = planFrom(list.monsters, byKey);
	return <li className="bestiary-list">
		<div className="grow">
			<b>{name}</b>
			<div className="small">{plan.monsters.map(m => `${m.count}× ${m.name}`).join(", ")}</div>
			{notesOf(plan, t).map(note => <div key={note} className="small muted">{note}</div>)}
		</div>
		<button type="button" className="btn btn-sm btn-primary" disabled={busy || !plan.monsters.length} aria-label={t("enc.bestiary.takeList", {name})}
			onClick={() => onTake(name, plan.monsters)}>{t("enc.bestiary.take")}</button>
	</li>;
}

/** `byKey` has the monsters of the rules data. `onTake(name, monsters)` makes the encounter. */
export function BestiaryLists ({byKey, onTake, onClose}) {
	const t = useT();
	const [{lists, failed}, setFound] = useState({});
	const [busy, setBusy] = useState(false);
	const load = () => {
		setFound({});
		siteEncounters().then(found => setFound({lists: found}), () => setFound({failed: true}));
	};
	useEffect(load, []);
	const take = async (name, monsters) => {
		setBusy(true);
		try {
			await onTake(name, monsters);
		} finally {
			setBusy(false);
		}
	};
	const content = () => {
		if (failed) return <NoList retry={load} />;
		if (!lists) return <p><Spinner label={t("common.loading")} /></p>;
		if (!lists.length) return <p>{t("enc.bestiary.none")}</p>;
		return <>
			<p className="small muted">{t("enc.bestiary.intro")}</p>
			<ul className="bestiary-lists">{lists.map((list, i) => <ListRow key={i} list={list} byKey={byKey} busy={busy} onTake={take} />)}</ul>
		</>;
	};
	return <Modal title={t("enc.bestiary.title")} onClose={onClose} footer={<>
		<a className="btn" href="bestiary.html">{t("enc.bestiary.link")}</a>
		<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>
	</>}>{content()}</Modal>;
}
