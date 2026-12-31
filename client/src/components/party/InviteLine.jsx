// Who invites the player, and to what: the first line of an invite.
import {useEffect, useState} from "react";
import {inviteParty} from "@backend";
import {post} from "../../lib/api.js";
import {STATIC} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";

/** The length of an invite code of the server. */
const CODE_LENGTH = 8;

/**
 * The party behind an invite, or null: {name, dm, ruleset, sourcePolicy}. An invite link names it. The server knows it
 * from the code.
 */
export function useInviteParty (code) {
	const [found, setFound] = useState(null); // {code, party} of the server
	useEffect(() => {
		if (STATIC || code.length !== CODE_LENGTH) return undefined;
		let current = true;
		// A wrong code gets its error when the player joins.
		post("/api/parties/look", {code}).then(({party}) => current && setFound({code, party}), () => {});
		return () => {
			current = false;
		};
	}, [code]);
	return inviteParty(code) || (found?.code === code ? found.party : null);
}

/** Such as "3 books" or "all sources". */
function booksText (t, {mode, list}) {
	if (mode === "whitelist" && list.length === 1) return t("invite.books.one");
	return t(`invite.books.${mode}`, {n: list.length});
}

export function InviteLine ({party}) {
	const t = useT();
	const {name, dm, ruleset, sourcePolicy} = party;
	return <p className="alert alert-info" role="status" data-testid="invite-line">
		<b>{dm ? t("invite.from", {dm, party: name}) : t("invite.fromNobody", {party: name})}</b>{" "}
		{t("invite.rules", {ruleset, books: booksText(t, sourcePolicy)})}
	</p>;
}
