// The name of a party, the state of the connection and the facts about the party.
import {DEMO, STATIC} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";
import {isAway} from "../../lib/table.js";
import {TableBox} from "./TableBox.jsx";
import {variantNames} from "./Variants.jsx";

/** `connected` says whether the live events arrive. `table` is the table of the static edition, or null. */
export function PartyHead ({party, table, onTable, connected}) {
	const t = useT();
	const {id} = party;
	const isDm = party.role === "dm";
	let dot;
	if (isAway(table)) dot = [false, t(table.state === "connecting" ? "party.offline" : "table.dot.closed")];
	else dot = [connected, t(connected ? "party.live" : "party.offline")];
	let tableLine = null;
	if (DEMO) tableLine = <p className="small muted">{t("demo.table")}</p>;
	else if (STATIC) tableLine = <TableBox partyId={id} table={table} onTable={onTable} />;
	return <>
		<header className="party-head">
			<h2 className="party-head__name">{party.name}</h2>
			{/* The line of the table says the same to the DM. */}
			{table?.role === "dm" ? null : <span className={`small muted live-dot${dot[0] ? "" : " live-dot--off"}`}>{dot[1]}</span>}
		</header>
		{tableLine}
		<div className="small muted party-facts">
			<span>{isDm ? t("party.youAreDm") : t("party.dm", {name: party.dm})}</span>
			<span>{t("party.rules", {ruleset: party.ruleset})}</span>
			{party.variants ? <span data-testid="party-variants">{variantNames(t, party.variants).join(", ")}</span> : null}
			{isDm && STATIC && party.sourcePolicy.mode === "whitelist"
				? <span>{t("table.books", {n: party.sourcePolicy.list.length})} <a href={`#/party/${id}/settings`}>{t("table.booksChange")}</a></span>
				: null}
			{isDm && !STATIC ? <span>{t("party.inviteCode")}: <b className="invite-code" data-testid="invite-code">{party.inviteCode}</b></span> : null}
		</div>
	</>;
}
