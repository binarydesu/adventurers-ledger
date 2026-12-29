// The homebrew in use, without a Ledger server. A page of a 5etools site takes it, and the blocklist, from that site.
// In the hosted edition, the user adds the files on the page "Game data".
import {siteContentInfo} from "@backend";
import {HOSTED} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";

/** The line with the number of the homebrew files. */
export function SiteContent () {
	const t = useT();
	const info = siteContentInfo();
	if (!info || !(info.files || info.blocked || info.problems.length || info.other?.length)) return null;
	return <div className="site-content" data-testid="site-content">
		{HOSTED ? <>
			{t("source.brewInUse", {files: info.files})}{" "}
			<a href="#/data">{t("table.booksChange")}</a>
		</> : t("site.content", {files: info.files, blocked: info.blocked})}
		{info.other?.length ? <details data-testid="site-other">
			<summary>{t("site.other", {n: info.other.length})}</summary>
			<p>{t("site.otherHint")}</p>
			<ul>{info.other.map((name, i) => <li key={i}>{name}</li>)}</ul>
		</details> : null}
	</div>;
}

/** The files that the app cannot use. This is a message, so it is above the content of the page. */
export function SiteProblems () {
	const t = useT();
	const problems = siteContentInfo()?.problems;
	if (!problems?.length) return null;
	return <details className="alert alert-warning small" data-testid="site-problems">
		<summary>{t("site.problems", {n: problems.length})}</summary>
		<ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
	</details>;
}
