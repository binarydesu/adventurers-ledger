// What the page "Parties" finds out about an invite of the static edition, before the player joins.
import {useEffect, useState} from "react";
import {post} from "../../lib/api.js";
import {STATIC} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";

/** The table can be closed, or a connection can fail. Then the page asks again after these times. */
const AGAIN_MS = [3000, 10_000, 30_000];

/**
 * Ask about the invite in `code`, from a link or pasted into the form. A link (`fromLink`) to a party of this player
 * opens it. Gives {id, name} of a party that this player knows from an older link only, else null.
 */
export function useOlderLink (code, fromLink) {
	const [answer, setAnswer] = useState(null);
	useEffect(() => {
		if (!STATIC || !code) return undefined;
		let current = true;
		let timer = null;
		const ask = (times = 0) => post("/api/local/invite", {code}).then(({partyId, olderLink, askAgain}) => {
			if (!current) return;
			if (partyId && code === fromLink) navigate(`/party/${partyId}`);
			else if (askAgain && times < AGAIN_MS.length) timer = setTimeout(ask, AGAIN_MS[times], times + 1);
			else setAnswer({code, party: olderLink || null});
		}, () => {});
		ask();
		return () => {
			current = false;
			clearTimeout(timer);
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
