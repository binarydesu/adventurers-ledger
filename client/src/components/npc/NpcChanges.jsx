// The old and the new values of an NPC side by side, before the DM takes them. `from` and `to` are finished texts. A row
// without `checked`, or a list without `onToggle`, has no check mark. `texts` are the free texts with numbers that stay.
import {useId} from "react";
import {useT} from "../../i18n/index.js";

export function NpcChanges ({rows, onToggle, texts = []}) {
	const t = useT();
	const uid = useId();
	const checks = Boolean(onToggle) && rows.some(row => row.checked !== undefined);
	return <>
		{rows.length ? <table className="npc-changes">
			<thead>
				<tr>
					{checks ? <th className="npc-changes__check" /> : null}
					<th>{t("npc.changes.value")}</th>
					<th>{t("npc.changes.from")}</th>
					<th>{t("npc.changes.to")}</th>
				</tr>
			</thead>
			<tbody>{rows.map(row => {
				const choice = checks && row.checked !== undefined;
				const id = `${uid}${row.id}`;
				const off = choice && !row.checked;
				return <tr key={row.id}>
					{checks ? <td className="npc-changes__check">{choice ? <input type="checkbox" id={id} checked={row.checked}
						onChange={() => onToggle(row.id)} /> : null}</td> : null}
					<td>{choice ? <label htmlFor={id}>{row.label}</label> : row.label}{row.note ? <div className="small muted">{row.note}</div> : null}</td>
					<td>{row.from}</td>
					<td className={off ? "npc-changes__off" : undefined}>{row.from === row.to || off ? row.to : <b>{row.to}</b>}</td>
				</tr>;
			})}</tbody>
		</table> : <p className="small muted">{t("npc.changes.none")}</p>}
		{texts.length ? <>
			<p className="small">{t("npc.changes.texts")}</p>
			<ul className="list-plain small npc-changes__texts">{texts.map((x, i) => <li key={i}><b>{x.name}.</b> {x.text}</li>)}</ul>
		</> : null}
	</>;
}
