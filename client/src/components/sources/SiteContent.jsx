// The homebrew in use, without a Ledger server. A page of a 5etools site takes it, and the blocklist, from that site.
// In the hosted edition, the user adds the files on the page "Game data".
import {contentManager, siteContentInfo} from "@backend";
import {HOSTED} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";

/** The pages of the site for its content. Two of them open as a window of the site over this page. */
function ManageContent () {
	const t = useT();
	const open = async (e, kind) => {
		if (e.ctrlKey || e.metaKey || e.shiftKey) return; // the user wants the page in a new tab
		e.preventDefault();
		if (!await contentManager.open(kind)) location.assign(contentManager.pages[kind]);
	};
	return <div className="row site-manage">
		<span>{t("site.manage")}</span>
		{["homebrew", "prerelease"].map(kind => <a key={kind} className="btn btn-sm" href={contentManager.pages[kind]} onClick={e => open(e, kind)}>
			{t(`site.manage.${kind}`)}</a>)}
		<a className="btn btn-sm" href={contentManager.pages.blocklist}>{t("site.manage.blocklist")}</a>
	</div>;
}

/** The line with the number of the homebrew files. */
export function SiteContent () {
	const t = useT();
	const info = siteContentInfo();
	const some = info && (info.files || info.blocked || info.problems.length || info.other?.length);
	if (!some) return contentManager ? <div className="site-content"><ManageContent /></div> : null;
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
		{contentManager ? <ManageContent /> : null}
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
