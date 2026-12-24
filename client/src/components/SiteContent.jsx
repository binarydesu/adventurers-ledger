// The static edition uses the homebrew and the blocklist of the 5etools site. This line says what it found there. In the
// hosted edition, the page "Backup & data" has the homebrew, so the line only says when something is wrong.
import {siteContentInfo} from "@backend";
import {HOSTED} from "../lib/edition.js";
import {useT} from "../i18n/index.js";

export function SiteContent () {
	const t = useT();
	const info = siteContentInfo();
	if (!info || !(info.files || info.blocked || info.problems.length)) return null;
	if (HOSTED) return info.problems.length ? <div className="alert alert-warning small" data-testid="site-content">{t("site.problems", {n: info.problems.length})}. <a href="#/data">{t("ownBrew.look")}</a></div> : null;
	return <div className={`alert ${info.problems.length ? "alert-warning" : "alert-info"} small`} data-testid="site-content">
		{t("site.content", {files: info.files, blocked: info.blocked})}
		{info.problems.length ? <details><summary>{t("site.problems", {n: info.problems.length})}</summary><ul>{info.problems.map((p, i) => <li key={i}>{p}</li>)}</ul></details> : null}
	</div>;
}
