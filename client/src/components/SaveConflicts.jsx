// Tells the player which value got lost when two writers changed the same field.
import {useEffect} from "react";
import {post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {STATIC} from "../lib/edition.js";
import {useT} from "../i18n/index.js";
import {parseField} from "@shared/character-fields.js";
import {displayName} from "@shared/util.js";

const nameOfKey = key => displayName(String(key).split("|")[0]);

/** What the field is called on the sheet. */
function fieldLabel (t, {field, lost, value}, {idx, result}) {
	const {group, key} = parseField(field) || {group: "", key: null};
	const label = t(`conflict.field.${group}`);
	if (key === null || group === "choices" || group === "pools") return label;
	const entry = value || lost;
	const resource = group === "state.resourcesUsed" ? result?.sheet.resources.find(r => r.id === key) : null;
	const mode = group === "state.modes" ? [...(result?.sheet.modes || []), ...(result?.sheet.states || [])].find(m => m.id === key) : null;
	const name = group === "details" ? t(`details.${key}`)
		: group === "state.scoreChange" ? t(`ability.${key}`)
		: group === "currency" ? key.toUpperCase()
			: group === "state.slotsUsed" ? t("conflict.slotLevel", {n: Number(key) + 1})
				: group === "state.conditions" ? idx?.conditions?.get?.(key)?.name || nameOfKey(key)
					: group === "state.masteryMarks" ? nameOfKey(entry?.mastery)
					: resource?.name || mode?.name || entry?.custom?.name || entry?.name || entry?.title || (entry?.ref || entry?.variant
						? nameOfKey(entry.ref || entry.variant)
						: null);
	return name ? `${label}: ${name}` : label;
}

/** A value in a few words, or null when it is too long to show. */
function valueText (t, v) {
	if (v === null) return t("conflict.nothing");
	if (typeof v === "boolean") return t(v ? "common.yes" : "common.no");
	if (typeof v === "number") return String(v);
	if (typeof v === "string") return v.length <= 60 ? `"${v}"` : null;
	return Number.isInteger(v?.qty) ? `\u00d7 ${v.qty}` : null;
}

export function SaveConflicts ({C}) {
	const t = useT();
	const {idx} = useApp();
	const {addConflicts, doc} = C;
	const id = STATIC && doc?.access === "owner" && doc.partyId ? doc.id : null;
	useEffect(() => {
		if (id) post(`/api/local/notices/${id}`).then(r => r.notices.length && addConflicts(r.notices), () => {});
	}, [id, doc?.version, addConflicts]);
	if (!C.conflicts.length) return null;
	return <div className="alert alert-warning save-conflicts no-print" role="alert" data-testid="save-conflicts">
		<div className="grow">
			{C.conflicts.every(c => c.rule) ? null : <b>{t("conflict.title")}</b>}
			<ul>{C.conflicts.map((c, i) => {
				// The rule of the party refused the change. The reason says more than the two values.
				if (c.rule) return <li key={i}>{t(`conflict.rule.${c.rule}`)}</li>;
				const [lost, value] = [valueText(t, c.lost), valueText(t, c.value)];
				const plain = lost === null || value === null || lost === value;
				return <li key={i}>{t(`conflict.${c.kept ? "kept" : "replaced"}${plain ? ".plain" : ""}`, {
					field: fieldLabel(t, c, {idx, result: C.result}), lost, value
				})}</li>;
			})}</ul>
		</div>
		<button type="button" className="btn btn-sm" onClick={C.clearConflicts}>{t("common.dismiss")}</button>
	</div>;
}
