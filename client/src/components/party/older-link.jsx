// What the page "Parties" finds out about an invite of the static edition, before the player joins.
import {useEffect, useState} from "react";
import {post} from "../../lib/api.js";
import {STATIC} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";

/**
 * Ask about the invite in `code`, from a link or pasted into the form. A link (`fromLink`) to a party of this player
 * opens it. Gives {id, name} of a party that this player knows from an older link only, else null.
 */
export function useOlderLink (code, fromLink) {
	const [answer, setAnswer] = useState(null);
	useEffect(() => {
		if (!STATIC || !code) return undefined;
		let current = true;
		post("/api/local/invite", {code}).then(({partyId, olderLink}) => {
			if (!current) return;
			if (partyId && code === fromLink) navigate(`/party/${partyId}`);
			else setAnswer({code, party: olderLink || null});
		}, () => {});
		return () => {
			current = false;
		};
	}, [code, fromLink]);
	return answer?.code === code ? answer.party : null;
}

export function OlderLinkNotice ({party}) {
	const t = useT();
	return <div className="alert alert-warning" role="alert" data-testid="older-link">
		<p>{t("table.olderLink", {party: party.name})}</p>
		<a className="btn btn-sm" href={`#/party/${party.id}`}>{t("table.olderLink.open", {party: party.name})}</a>
	</div>;
}
