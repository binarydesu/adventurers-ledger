// The last line of each page: the version, the list of changes, and the forms for a problem or an idea on GitHub. The
// hosted edition also has the legal notice and the privacy notice here, when its build has them (scripts/legal-page.mjs).
import {EDITION, TEST_PAGE} from "../lib/edition.js";
import {useT} from "../i18n/index.js";

const PROJECT = "https://github.com/binarydesu/adventurers-ledger";
const VERSION = import.meta.env.APP_VERSION;
const LEGAL = import.meta.env.LEGAL_PAGE;
/** The names are the ids of the fields in `.github/ISSUE_TEMPLATE`. The user sees them in the form before sending. */
const form = template => {
	const version = TEST_PAGE ? `${VERSION}, test page ${TEST_PAGE}` : VERSION;
	return `${PROJECT}/issues/new?${new URLSearchParams({template, version, edition: EDITION})}`;
};

export function AppFoot () {
	const t = useT();
	const link = (href, text) => <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
	return <div className="app-foot no-print" role="contentinfo">
		<span>{t("foot.version", {version: VERSION})}</span>
		{link(`${PROJECT}/releases`, t("foot.changes"))}
		{link(form("problem.yml"), t("foot.problem"))}
		{link(form("idea.yml"), t("foot.idea"))}
		{LEGAL ? <>{link(`${LEGAL}#impressum`, t("foot.legal"))}{link(`${LEGAL}#privacy`, t("foot.privacy"))}</> : null}
	</div>;
}
