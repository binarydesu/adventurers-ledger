// Says which parts of a character are off because the party, or the own choice of the player, does not allow their books.
import {useMemo} from "react";
import {blockedParts} from "@shared/engine/blocked-parts.js";
import {useApp} from "../../lib/app.jsx";
import {effectivePolicy} from "../../lib/source-policy.js";
import {sourceText} from "../../lib/source-text.js";
import {useT} from "../../i18n/index.js";
import {NoticeLine} from "../NoticeLine.jsx";

const SHOWN = 8;

export function blockedText (t, parts, idx) {
	const names = parts.slice(0, SHOWN).map(p => `${p.name} (${sourceText(idx, p.source)})`).join(", ");
	return parts.length > SHOWN ? `${names} ${t("finding.more", {n: parts.length - SHOWN})}` : names;
}

/** What the calculation needs of a character. The play state and the notes change often, and they do not count here. */
const buildOf = char => JSON.stringify({...char, state: null, notes: null, updated: null});

export function BlockedParts ({id, char, party}) {
	const t = useT();
	const {idx} = useApp();
	const build = buildOf(char);
	// eslint-disable-next-line react-hooks/exhaustive-deps -- "build" stands for the character
	const parts = useMemo(() => (idx ? blockedParts(char, idx, effectivePolicy(char, party)) : []), [build, idx, party]);
	if (!parts.length) return null;
	const names = blockedText(t, parts, idx);
	return <NoticeLine id={`blocked.${id}`} mark={`${party?.id || ""} ${names}`} testId="blocked-parts"
		text={t(parts.length > 1 ? "blocked.count" : "blocked.countOne", {n: parts.length})}>
		<b>{party ? t("blocked.title", {party: party.name}) : t("blocked.ownTitle")}:</b>{" "}
		{names}. {t(party ? "blocked.hint" : "blocked.ownHint")}
	</NoticeLine>;
}
