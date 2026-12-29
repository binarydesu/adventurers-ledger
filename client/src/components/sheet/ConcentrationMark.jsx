import {useT} from "../../i18n/index.js";

/** The mark of a spell that needs concentration. */
export function ConcentrationMark () {
	const t = useT();
	return <span className="conc-mark" role="img" aria-label={t("sheet.chip.concentration")} title={t("sheet.chip.concentration")}>C</span>;
}
