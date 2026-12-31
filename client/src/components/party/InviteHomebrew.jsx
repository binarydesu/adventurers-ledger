// The homebrew of the DM that this browser does not have. The invite link names it, so one click loads all of it.
import {useState} from "react";
import {inviteBrews, loadInviteBrews} from "@backend";
import {IN_SITE} from "../../lib/edition.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {notFoundBrews} from "../../lib/table.js";
import {useHasSource} from "../sources/useHasSource.js";
import {Icon} from "../ui.jsx";

const NONE = new Set();

export function InviteHomebrew ({invite}) {
	const t = useT();
	const {idx} = useApp();
	const official = useHasSource(NONE);
	const [notFound, setNotFound] = useState(notFoundBrews.get);
	const [busy, setBusy] = useState(false);
	const {brews, repo} = inviteBrews(invite);
	const missing = brews.filter(b => !official(b) && !idx.sources.some(s => s.id.toLowerCase() === b.toLowerCase()));
	if (!missing.length) return null;
	// Without a repository, only the DM can give the files.
	const canLoad = IN_SITE || Boolean(repo);
	const wanted = missing.filter(b => canLoad && !notFound.includes(b));
	const load = async () => {
		setBusy(true);
		const failed = await loadInviteBrews(wanted, repo);
		notFoundBrews.set(failed);
		if (failed.length < wanted.length) window.location.reload(); // the rules data comes new, with these files
		else {
			setNotFound(failed);
			setBusy(false);
		}
	};
	return <div className="alert alert-warning" role="status" data-testid="invite-homebrew">
		{wanted.length ? <>
			<p>{t("invite.brews", {n: wanted.length, sources: wanted.join(", ")})}</p>
			<button type="button" className="btn btn-primary" disabled={busy} onClick={load}>
				<Icon name="download" size={16} /> {t(busy ? "invite.brewsLoading" : "invite.brewsLoad")}
			</button>
		</> : <>
			<p>{t(IN_SITE ? "invite.brewsMissingSite" : "invite.brewsMissing", {sources: missing.join(", ")})}</p>
			{canLoad ? <button type="button" className="btn btn-sm" onClick={() => {
				notFoundBrews.set([]);
				setNotFound([]);
			}}>{t("common.retry")}</button> : null}
		</>}
	</div>;
}
