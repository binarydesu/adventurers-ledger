// The character in short, beside the steps of the builder.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {equipmentMissing} from "@shared/engine/equipment.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {displayName, fmtMod} from "@shared/util.js";

export function Preview ({result, char}) {
	const t = useT();
	const {idx} = useApp();
	const s = result.sheet;
	const pending = result.pending + (equipmentMissing(char, idx) ? 1 : 0);
	const classes = s.classes.map(c => `${c.name} ${c.level}`).join(" / ");
	const skills = Object.entries(s.skills).filter(([, v]) => v.prof)
		.map(([k, v]) => `${t(`skill.${k}`, {fallback: displayName(k)})}${v.prof === 2 ? "*" : ""}`).join(", ");
	return <div className="preview">
		<div className="stats">
			<div className="stats__name"><span>{char.name || "—"}</span></div>
			<div className="stats__sub">{[s.species?.name, classes, s.background?.name].filter(Boolean).join(" · ")}</div>
			<dl className="stats__meta">
				<dt>{t("sheet.ac")}</dt><dd>{s.ac.value}</dd>
				<dt>{t("sheet.hp")}</dt><dd>{s.hp.max}</dd>
				<dt>{t("sheet.speed")}</dt><dd>{t("common.feet", {n: s.speed.walk})}</dd>
				<dt>{t("sheet.initiative")}</dt><dd>{fmtMod(s.initiativeDice ?? s.initiative)}</dd>
				<dt>{t("sheet.pb")}</dt><dd>{s.pbDie || fmtMod(s.pb)}</dd>
			</dl>
			<div className="ability-grid" style={{gridTemplateColumns: "repeat(3, 1fr)"}}>{abilitiesOf(s).map(ab => <div key={ab} className="ability-box">
				<div className="abbr">{t(`abilityShort.${ab}`)}</div>
				<div className="score" style={{fontSize: 17}}>{s.scores[ab]}</div>
				<div className="mod">{fmtMod(s.mod[ab])}</div>
			</div>)}</div>
			<p className="small mt">{t("sheet.skills")}: {skills || "—"}</p>
			{pending
				? <p className="small"><span className="pill pill--warn">{t("builder.open", {n: pending})}</span></p>
				: <p className="small"><span className="pill pill--ok">{t("roster.ready")}</span></p>}
		</div>
	</div>;
}
