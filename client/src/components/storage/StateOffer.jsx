// After "Load State from File" of the 5etools site: the file had characters, parties, NPCs or roll tables that are not here.
// The user decides about them.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {showTime} from "../../lib/show-time.js";
import {dropCopy, takeCopy, useStateCopy} from "../../lib/state-copy.js";
import {Banner} from "../ui.jsx";
import {tellRestored} from "./LocalBackup.jsx";

const LISTS = ["characters", "parties", "npcs", "rollTables"];

export function StateOffer ({onTaken}) {
	const t = useT();
	const {toast, reloadSettings} = useApp();
	const {offer} = useStateCopy();
	const [busy, setBusy] = useState(false);
	const [rejoin, setRejoin] = useState(false); // the file added a party
	const note = rejoin ? <Banner onClose={() => setRejoin(false)}>{t("local.rejoin")}</Banner> : null;
	if (!offer) return note;
	const run = async job => {
		setBusy(true);
		try {
			await job();
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const take = async () => {
		const result = await takeCopy();
		tellRestored(result, t, toast);
		setRejoin(result.parties?.added > 0);
		await reloadSettings();
		await onTaken();
	};
	const lists = LISTS.filter(key => offer[key].length);
	const some = lists.length > 0;
	return <>{note}<div className="alert alert-info state-offer" role="region" aria-label={t("state.title")} data-testid="state-offer">
		<b>{t("state.title")}</b>
		{some ? <>
			<p>{t("state.text")}</p>
			<div className="state-offer__lists">{lists.map(key => <div key={key}>
				<b>{t(`state.list.${key}`)}</b>
				<ul>{offer[key].map(x => <li key={x.id}>
					{t(x.here ? "state.newer" : "state.new", {
						name: x.name || t("common.unnamed"), time: showTime(x.updatedAt), here: x.here && showTime(x.here)
					})}
				</li>)}</ul>
			</div>)}</div>
			{offer.pictures || !offer.characters.length ? null : <p>{t("state.noPictures")}</p>}
		</> : null}
		{offer.noRoom ? <p>{t("state.noRoom", {n: offer.noRoom})}</p> : null}
		{offer.damaged ? <p>{t("state.damaged", {n: offer.damaged})}</p> : null}
		<p>{t("state.waits")}</p>
		<div className="row">
			{some ? <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(take)}>{t("state.take")}</button> : null}
			<button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(dropCopy)}>{t(some ? "state.drop" : "common.dismiss")}</button>
		</div>
	</div></>;
}
