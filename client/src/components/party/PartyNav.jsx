// The pages of a party. Each one has an address, so "Back" and a link work. A phone shows all of them without scrolling.
import {useT} from "../../i18n/index.js";

export function PartyNav ({id, view, isDm, fight, loot}) {
	const t = useT();
	const dmPages = isDm ? [["prepare", "/prepare"], ["settings", "/settings"]] : [];
	const pages = [["group", ""], ["initiative", "/initiative"], ["treasury", "/treasury"], ["notes", "/notes"], ...dmPages];
	return <nav className="sheet-tabs party-nav no-print" aria-label={t("party.pages")}><div className="tabs">
		{pages.map(([key, path]) => <a key={key} href={`#/party/${id}${path}`} aria-current={view === key ? "page" : undefined}>
			{t(`party.page.${key}`)}
			{key === "initiative" && fight ? <span className="party-nav__fight" role="img" aria-label={t("party.fight")} title={t("party.fight")} /> : null}
			{key === "treasury" && loot ? <span className="tab-count" aria-hidden="true">{loot}</span> : null}
		</a>)}
	</div></nav>;
}
