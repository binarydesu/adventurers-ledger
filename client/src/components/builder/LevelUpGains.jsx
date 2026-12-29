// What the new level gives: the changed values, the new features and the choices to make.
import {useT} from "../../i18n/index.js";
import {Entries} from "../Entries.jsx";
import {changeText} from "./level-up.js";

export function LevelUpGains ({changes, gained, newChoices}) {
	const t = useT();
	return <div className="panel">
		<div className="panel__head"><h3 className="panel__title">{t("levelup.gains")}</h3></div>
		<div className="panel__body">
			{changes.length
				? <div className="mb" data-testid="level-changes">
					<b>{t("levelup.changes")}</b><ul className="level-changes">{changes.map((c, i) => <li key={i}>{changeText(t, c)}</li>)}</ul>
				</div>
				: null}
			{gained.length
				? gained.map((f, i) => <details key={i} className="feature" open={i < 2}>
					<summary><span className="name">{f.name}</span></summary><div className="body"><Entries entries={f.entries} ctx={{label: f.name}} /></div>
				</details>)
				: <p className="muted">{"—"}</p>}
			{newChoices.length
				? <p className="small mt">
					{newChoices.length} {t("builder.decisions").toLowerCase()}: {newChoices.map(c => t(c.labelKey, c.params)).join(", ")}
				</p>
				: null}
		</div>
	</div>;
}
