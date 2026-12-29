// The 5etools data has another format than this version of the app knows. Without this notice, a sheet would only be
// empty or wrong in some places.
import {useEffect, useState} from "react";
import {onNewData} from "@backend";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Banner} from "./ui.jsx";

const SHORT = 4;

export function DataFormatNotice () {
	const t = useT();
	const {idx} = useApp();
	const [closed, setClosed] = useState(false); // until the next start of the app
	const missing = idx?.bundle.meta?.missing || [];
	if (!missing.length || closed) return null;
	const names = missing.map(({
		what, rules
	}) => (rules.length === 1 ? t("data.missing.rules", {name: t(`data.missing.${what}`), year: rules[0]}) : t(`data.missing.${what}`)));
	return <Banner kind="warning" testId="data-format" onClose={() => setClosed(true)}><div className="banner__text">
		<b>{t("data.format.title")}</b>{" "}
		{t(names.length > SHORT ? "data.format.more" : "data.format.missing", {names: names.slice(0, SHORT).join(", "), n: names.length - SHORT})}
		<details>
			<summary>{t("data.format.what")}</summary>
			<p>{t("data.format.help")}</p>
			{names.length > SHORT ? <p>{t("data.format.missing", {names: names.join(", ")})}</p> : null}
		</details>
	</div></Banner>;
}

/** The hosted edition starts with the stored rules data. This says that the source has newer data, which this page does not use yet. */
export function NewDataNotice () {
	const t = useT();
	const [found, setFound] = useState(false);
	useEffect(() => onNewData(() => setFound(true)), []);
	if (!found) return null;
	return <Banner testId="new-data" onClose={() => setFound(false)}>
		<span className="banner__text">{t("source.newData")}</span>{" "}
		<button type="button" className="btn btn-sm btn-primary" onClick={() => window.location.reload()}>{t("source.newDataLoad")}</button>
	</Banner>;
}
