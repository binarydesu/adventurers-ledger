// Says which parts of a character are off because the party, or the own choice of the player, does not allow their books.
import {useMemo} from "react";
import {blockedParts} from "@shared/engine/blocked-parts.js";
import {useApp} from "../../lib/app.jsx";
import {effectivePolicy} from "../../lib/character.js";
import {sourceText} from "../../lib/source-text.js";
import {useT} from "../../i18n/index.js";

const SHOWN = 8;

export function blockedText (t, parts, idx) {
	const names = parts.slice(0, SHOWN).map(p => `${p.name} (${sourceText(idx, p.source)})`).join(", ");
	return parts.length > SHOWN ? `${names} ${t("finding.more", {n: parts.length - SHOWN})}` : names;
}

export function BlockedParts ({char, party}) {
	const t = useT();
	const {idx} = useApp();
	const parts = useMemo(() => (idx ? blockedParts(char, idx, effectivePolicy(char, party)) : []), [char, idx, party]);
	if (!parts.length) return null;
	return <div className="alert alert-warning no-print" role="status" data-testid="blocked-parts">
		<b>{party ? t("blocked.title", {party: party.name}) : t("blocked.ownTitle")}:</b>{" "}
		{blockedText(t, parts, idx)}
		. {t(party ? "blocked.hint" : "blocked.ownHint")}
	</div>;
}
