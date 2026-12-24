// Says which parts of a character are off because the party does not allow their books.
import {useMemo} from "react";
import {blockedParts} from "@shared/engine/blocked-parts.js";
import {useApp} from "../lib/app.jsx";
import {sourceText} from "../lib/source-text.js";
import {useT} from "../i18n/index.js";

const SHOWN = 8;

export function blockedText (t, parts, idx) {
	const names = parts.slice(0, SHOWN).map(p => `${p.name} (${sourceText(idx, p.source)})`).join(", ");
	return parts.length > SHOWN ? `${names} ${t("finding.more", {n: parts.length - SHOWN})}` : names;
}

export function BlockedParts ({char, party}) {
	const t = useT();
	const {idx} = useApp();
	const parts = useMemo(() => (party && idx ? blockedParts(char, idx, party.sourcePolicy) : []), [char, idx, party]);
	if (!parts.length) return null;
	return <div className="alert alert-warning no-print" role="status" data-testid="blocked-parts"><b>{t("blocked.title", {party: party.name})}:</b> {blockedText(t, parts, idx)}. {t("blocked.hint")}</div>;
}
