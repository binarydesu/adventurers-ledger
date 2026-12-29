// After "Level up": the decisions of the new level, and those that were open before.
import {useT} from "../../i18n/index.js";
import {displayName} from "@shared/util.js";
import {ChoiceList} from "./Choices.jsx";
import {isShown} from "./level-up.js";

/** The names of planned entries that the character could not take. */
function lostText (t, result, {id, value}) {
	const d = [...result.choices, ...result.pools].find(x => x.id === id);
	const names = (Array.isArray(value) ? value : [value]).filter(v => typeof v === "string").map(v => {
		const parts = v.split("|");
		return displayName(id.startsWith("subclass:") ? parts[2] || parts[0] : parts[0]);
	});
	return `${d ? t(d.labelKey, d.params) : ""}${names.length ? `: ${names.join(", ")}` : ""}`;
}

export function LevelUpDone ({char, result, shown, lost, update, policy, onDone}) {
	const t = useT();
	const fresh = shown?.fresh || new Set();
	const older = shown?.older || new Set();
	// A decision that follows from another one stands where that one stands.
	const isFresh = decision => fresh.has(decision) || (!older.has(decision) && isShown(fresh, decision));
	const isOlder = decision => !isFresh(decision) && isShown(older, decision);
	const list = belongs => <ChoiceList result={result} char={char} onChange={update} filter={c => belongs(c.id)} poolFilter={p => belongs(p.id)}
		sourcePolicy={policy} />;
	return <div>
		<h2 className="section-title">{t("levelup.title", {n: (char.levels || []).length})}</h2>
		<div data-testid="levelup-new">
			{lost.length
				? <div className="alert alert-warning" role="status" data-testid="plan-lost">
					<b>{t("plan.lost")}</b><ul>{lost.map(l => <li key={l.id}>{lostText(t, result, l)}</li>)}</ul>
				</div>
				: null}
			<p className="small muted">{fresh.size ? t("levelup.choicesHint") : t("levelup.noChoices")}</p>
			{fresh.size ? list(isFresh) : null}
		</div>
		{older.size ? <details className="levelup-older mt" data-testid="levelup-older">
			<summary>{t("levelup.older", {n: older.size})}</summary>
			<p className="small muted">{t("levelup.olderHint")}</p>
			{list(isOlder)}
		</details> : null}
		<div className="row mt"><button className="btn btn-primary" onClick={onDone}>{t("common.done")}</button></div>
	</div>;
}
