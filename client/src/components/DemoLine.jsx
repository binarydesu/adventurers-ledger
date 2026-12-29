// The line at the top of each page of the demo.
import {useState} from "react";
import {endDemo} from "../lib/demo.js";
import {useT} from "../i18n/index.js";

export function DemoLine () {
	const t = useT();
	const [ending, setEnding] = useState(false);
	return <div className="demo-line no-print" role="region" aria-label={t("demo.name")}>
		<span className="demo-line__text">{t("demo.line")}</span>
		<button type="button" className="btn btn-sm" disabled={ending} onClick={() => {
			setEnding(true);
			endDemo();
		}}>{t("demo.end")}</button>
	</div>;
}
