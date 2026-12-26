// Old and new values of an NPC side by side, before the DM takes them.
import {useT} from "../i18n/index.js";

/**
 * `rows` are [{id, label, from, to, checked, note}] with finished texts. A row has a check mark when `checked` is not
 * undefined and there is an `onToggle(id)`. `texts` are the free texts with numbers that stay as they are: [{name, text}].
 */
export function NpcChanges ({rows, onToggle, texts = []}) {
	const t = useT();
	const checks = Boolean(onToggle) && rows.some(r => r.checked !== undefined);
	return <div className="npc-changes">
		{rows.length ? <table className="table">
			<thead><tr>{checks ? <th className="npc-changes__check" aria-label={t("npc.changes.take")} /> : null}<th>{t("npc.changes.value")}</th><th>{t("npc.changes.old")}</th><th>{t("npc.changes.new")}</th></tr></thead>
			<tbody>{rows.map(r => <tr key={r.id}>
				{checks ? <td className="npc-changes__check">{r.checked === undefined ? null : <input type="checkbox" checked={r.checked} aria-label={r.label} onChange={() => onToggle(r.id)} />}</td> : null}
				<td>{r.label}{r.note ? <span className="small muted npc-changes__note">{r.note}</span> : null}</td><td>{r.from}</td><td>{r.from === r.to ? r.to : <b>{r.to}</b>}</td>
			</tr>)}</tbody>
		</table> : <p className="small muted">{t("npc.changes.none")}</p>}
		{texts.length ? <>
			<h4 className="npc-changes__title">{t("npc.changes.texts")}</h4>
			<p className="small muted">{t("npc.changes.textsHint")}</p>
			<ul className="list-plain npc-changes__texts">{texts.map((x, i) => <li key={i}><p className="small"><b>{x.name}.</b> {x.text}</p></li>)}</ul>
		</> : null}
	</div>;
}
