// The old and the new values of an NPC side by side, before the DM takes them. `from` and `to` are finished texts. A row
// without `checked`, or a list without `onToggle`, has no check mark. `texts` are the free texts with numbers that stay.
import {useId} from "react";
import {useT} from "../i18n/index.js";

export function NpcChanges ({rows, onToggle, texts = []}) {
	const t = useT();
	const uid = useId();
	return <>
		{rows.length ? <table className="npc-changes">
			<thead><tr><th /><th>{t("npc.changes.value")}</th><th>{t("npc.changes.from")}</th><th>{t("npc.changes.to")}</th></tr></thead>
			<tbody>{rows.map(row => {
				const choice = onToggle && row.checked !== undefined;
				const id = `${uid}${row.id}`;
				return <tr key={row.id}>
					<td>{choice ? <input type="checkbox" id={id} checked={row.checked} onChange={() => onToggle(row.id)} /> : null}</td>
					<td>{choice ? <label htmlFor={id}>{row.label}</label> : row.label}{row.note ? <div className="small muted">{row.note}</div> : null}</td>
					<td>{row.from}</td>
					<td className={choice && !row.checked ? "npc-changes__off" : undefined}>{row.from === row.to || (choice && !row.checked) ? row.to : <b>{row.to}</b>}</td>
				</tr>;
			})}</tbody>
		</table> : null}
		{texts.length ? <>
			<p className="small">{t("npc.changes.texts")}</p>
			<ul className="list-plain small npc-changes__texts">{texts.map((x, i) => <li key={i}><b>{x.name}.</b> {x.text}</li>)}</ul>
		</> : null}
	</>;
}
