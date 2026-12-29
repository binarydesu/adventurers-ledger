// The part of a builder step where the player picks one entry from a list.
import {useEffect, useState} from "react";
import {useT} from "../../i18n/index.js";
import {SourceBadge} from "../ui.jsx";

/**
 * After a pick, a step shows the chosen entry in one line, with its decisions right below it.
 * "Change" opens the list again; "Show details" shows the full text.
 */
function ChosenSummary ({name, source, meta, onChange, detail, picture}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	return <div className="panel chosen-summary">
		{picture}
		<div className="panel__body row wrap">
			<span className="chosen-summary__check" aria-hidden="true">{"✓"}</span>
			<b className="chosen-summary__name">{name}</b>
			<SourceBadge source={source} />
			{meta ? <span className="small muted">{meta}</span> : null}
			<span className="grow" />
			<button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
				{open ? t("builder.hideDetails") : t("builder.showDetails")}
			</button>
			<button type="button" className="btn btn-sm" onClick={onChange}>{t("builder.change")}</button>
		</div>
		{open ? <div className="panel__body chosen-summary__detail">{detail}</div> : null}
	</div>;
}

/**
 * The list while the player browses, otherwise the summary of the chosen entry. list(done) renders the list; call done()
 * after a pick.
 */
export function PickStep ({chosenItem, list, detail, picture = null}) {
	const t = useT();
	const [browsing, setBrowsing] = useState(!chosenItem);
	useEffect(() => {
		if (!chosenItem) setBrowsing(true);
	}, [chosenItem]);
	if (chosenItem && !browsing) {
		return <ChosenSummary name={chosenItem.name} source={chosenItem.source} meta={chosenItem.meta} onChange={() => setBrowsing(true)}
			detail={detail(chosenItem)} picture={picture} />;
	}
	return <>
		{chosenItem ? <div className="row mb">
			<button type="button" className="btn btn-sm" onClick={() => setBrowsing(false)}>{t("builder.keep", {name: chosenItem.name})}</button>
		</div> : null}
		{list(() => setBrowsing(false))}
	</>;
}
