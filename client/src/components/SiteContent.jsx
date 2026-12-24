// The homebrew in use, without a Ledger server. A page of a 5etools site takes it, and the blocklist, from that site.
// In the hosted edition, the user adds the files on the page "Game data".
import {siteContentInfo} from "@backend";
import {HOSTED} from "../lib/edition.js";
import {useT} from "../i18n/index.js";

export function SiteContent () {
	const t = useT();
	const info = siteContentInfo();
	if (!info || !(info.files || info.blocked || info.problems.length)) return null;
	return <div className={`alert ${info.problems.length ? "alert-warning" : "alert-info"} small`} data-testid="site-content">
		{HOSTED ? <>{t("source.brewInUse", {files: info.files})} <a href="#/data">{t("table.booksChange")}</a></> : t("site.content", {files: info.files, blocked: info.blocked})}
		{info.problems.length ? <details><summary>{t("site.problems", {n: info.problems.length})}</summary><ul>{info.problems.map((p, i) => <li key={i}>{p}</li>)}</ul></details> : null}
	</div>;
}
