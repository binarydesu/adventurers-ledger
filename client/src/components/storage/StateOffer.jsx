// After "Load State from File" of the 5etools site: the file had characters that are not here. The user decides about them.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {showTime} from "../../lib/show-time.js";
import {dropCopy, takeCopy, useStateCopy} from "../../lib/state-copy.js";

export function StateOffer ({onTaken}) {
	const t = useT();
	const {toast} = useApp();
	const {offer} = useStateCopy();
	const [busy, setBusy] = useState(false);
	if (!offer) return null;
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
		toast(t("local.restored", await takeCopy()), "success");
		await onTaken();
	};
	const some = offer.characters.length > 0;
	return <div className="alert alert-info state-offer" role="region" aria-label={t("state.title")} data-testid="state-offer">
		<b>{t("state.title")}</b>
		{some ? <>
			<p>{t("state.text")}</p>
			<ul>{offer.characters.map(c => <li key={c.id}>{t(c.here ? "state.newer" : "state.new", {name: c.name || t("common.unnamed"), time: showTime(c.updatedAt), here: c.here && showTime(c.here)})}</li>)}</ul>
			{offer.pictures ? null : <p>{t("state.noPictures")}</p>}
		</> : null}
		{offer.noRoom ? <p>{t("state.noRoom", {n: offer.noRoom})}</p> : null}
		{offer.damaged ? <p>{t("state.damaged", {n: offer.damaged})}</p> : null}
		<p>{t("state.waits")}</p>
		<div className="row">
			{some ? <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(take)}>{t("state.take")}</button> : null}
			<button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(dropCopy)}>{t(some ? "state.drop" : "common.dismiss")}</button>
		</div>
	</div>;
}
