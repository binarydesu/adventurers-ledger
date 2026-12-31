// The party of a new character. It sets the rules version and the allowed sources.
import {useEffect, useState} from "react";
import {get, post} from "../../lib/api.js";
import {effectivePolicy} from "../../lib/source-policy.js";
import {waitingInvite} from "../../lib/table.js";

/** Stands for the party of a waiting invite in the list of parties. */
export const INVITE = "invite";

/** No fixed class, species and background. */
export const NOTHING = {cls: "", species: "", bg: ""};

/**
 * The party choice of the page, with what hangs on it: the rules version and `lock`, the fixed class, species and
 * background. `toast` shows a party that did not load.
 */
export function useNewParty (toast) {
	const [parties, setParties] = useState([]);
	const [partyId, setPartyId] = useState("");
	const [ruleset, setRuleset] = useState("2024");
	const [lock, setLock] = useState(NOTHING);

	useEffect(() => {
		get("/api/parties").then(r => setParties(r.parties)).catch(() => {});
	}, []);
	// The user opened an invite and had no character for it. The new one joins this party.
	const [invite] = useState(waitingInvite.get);
	const [invited, setInvited] = useState(null); // {name, ruleset, sourcePolicy, variants} or {error}
	useEffect(() => {
		let live = true;
		if (invite) post("/api/parties/look", {code: invite}).then(r => {
			if (!live) return;
			setInvited(r.party);
			setPartyId(INVITE);
		}, e => live && setInvited({error: e.message}));
		return () => {
			live = false;
		};
	}, [invite]);
	const joinsInvite = partyId === INVITE;

	const party = joinsInvite ? invited : parties.find(p => p.id === partyId) || null;
	const [partyPolicy, setPartyPolicy] = useState(null);
	const [partyKnown, setPartyKnown] = useState(true); // false until the rules of the party are here
	useEffect(() => {
		const take = found => {
			setPartyPolicy(effectivePolicy(null, found));
			setRuleset(found.ruleset);
			setLock(NOTHING); // the party can have other options
			setPartyKnown(true);
		};
		setPartyPolicy(null);
		setPartyKnown(!partyId);
		if (!partyId) return undefined;
		if (partyId === INVITE) return void take(invited);
		let live = true;
		get(`/api/parties/${partyId}`).then(r => live && take(r.party), e => {
			if (!live) return;
			toast(e.message, "error");
			setPartyId("");
		});
		return () => {
			live = false;
		};
	}, [partyId, invited, toast]);
	return {
		parties, partyId, setPartyId, party, partyPolicy, partyKnown,
		invite, invited, asking: Boolean(invite) && !invited, joinsInvite,
		ruleset, setRuleset, lock, setLock,
	};
}
