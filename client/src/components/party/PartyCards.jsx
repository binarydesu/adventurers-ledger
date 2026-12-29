// The list of the parties of this user.
import {useT} from "../../i18n/index.js";
import {CharPortrait} from "../portrait/CharPortrait.jsx";
import {DieIcon} from "../ui.jsx";

function PartyCard ({party: p}) {
	const t = useT();
	return <div className="card card--link">
		<div className="card__body">
			<div className="card__name"><a className="card__link" href={`#/party/${p.id}`}>{p.name}</a></div>
			<div className="card__sub">{p.role === "dm" ? t("party.youAreDm") : t("party.dm", {name: p.dm})} · {t("party.rules", {ruleset: p.ruleset})}</div>
			<div className="party-faces" role="img" aria-label={t("party.count", {n: p.members})}>
				{p.faces.map(f => <span key={f.characterId} title={f.name}><CharPortrait id={f.characterId} char={f} size={36} /></span>)}
				{p.members > p.faces.length ? <span className="muted">+{p.members - p.faces.length}</span> : null}
				{p.members ? null : <span className="small muted">{t("party.count", {n: 0})}</span>}
			</div>
			<div className="card__actions">
				<a className="btn btn-primary" href={`#/party/${p.id}/initiative`}><DieIcon /> {t("party.initiative")}</a>
				<a className="btn" href={`#/party/${p.id}/notes`}>{t("pnotes.title")}</a>
			</div>
		</div>
	</div>;
}

export function PartyCards ({parties}) {
	return <div className="cards party-cards mb">{parties.map(p => <PartyCard key={p.id} party={p} />)}</div>;
}
