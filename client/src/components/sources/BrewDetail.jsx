// The details of one file of a homebrew repository, beside the list.
import {useT} from "../../i18n/index.js";
import {day} from "./brew-index.js";

export function BrewDetail ({brew}) {
	const t = useT();
	const names = brew.names.map((n, i) => `${n}${brew.abbrs[i] ? ` (${brew.abbrs[i]})` : ""}`).join(", ");
	const hint = () => {
		if (brew.status === "deprecated") return <p className="text-warning">{t("brew.deprecatedHint")}</p>;
		return brew.status === "wip" ? <p className="muted">{t("brew.wipHint")}</p> : null;
	};
	return <div className="small">
		<h3 className="rd__h rd__h--0" style={{marginTop: 0}}>{brew.title}</h3>
		<dl className="brew-meta">
			{brew.author ? <><dt>{t("brew.col.author")}</dt><dd>{brew.author}</dd></> : null}
			<dt>{t("brew.col.category")}</dt><dd>{brew.folder}</dd>
			<dt>{t("brew.edition")}</dt><dd>{brew.edition}</dd>
			<dt>{t("brew.sources")}</dt><dd>{names || "—"}</dd>
			<dt>{t("brew.contains")}</dt><dd>{brew.contains.map(p => t(`brew.prop.${p}`, {fallback: p})).join(", ")}</dd>
			{brew.added ? <><dt>{t("brew.added")}</dt><dd>{day(brew.added)}</dd></> : null}
			{brew.modified ? <><dt>{t("brew.col.modified")}</dt><dd>{day(brew.modified)}</dd></> : null}
			{brew.partnered ? <><dt>{t("brew.partnered")}</dt><dd>{t("common.yes")}</dd></> : null}
		</dl>
		{hint()}
		<p className="muted">{t("brew.onlyUsed")}</p>
	</div>;
}
