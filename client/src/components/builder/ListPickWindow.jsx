// The large window for a long list of the equipment step: search, filters, the text of an entry and one button per row.
// A button stands in place of the list and opens the window.
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {EntityView} from "../EntityView.jsx";
import {FilterList, itemColumns, itemFilterDefs, itemRow} from "../FilterList.jsx";
import {EntityPickList} from "./Choices.jsx";
import {getAnyItem} from "@shared/engine/data-index.js";

/** The button that shows the chosen entry and opens the window. `children(close)` is the list in the window. */
function PickButton ({text, label, title, children}) {
	const [open, setOpen] = useState(false);
	return <>
		<button type="button" className="btn pick-button" aria-haspopup="dialog" aria-label={`${label}: ${text}`} onClick={() => setOpen(true)}>
			{text}
		</button>
		{open ? <Modal title={title} onClose={() => setOpen(false)} variant="picker">{children(() => setOpen(false))}</Modal> : null}
	</>;
}

/** The items of the window. An entry with several reload numbers is one row, with the key of the picked number. */
function ItemList ({entries, picked, ruleset, onPick}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const rows = useMemo(() => entries.map(({name, sizes}) => {
		const key = sizes.find(s => s.key === picked)?.key ?? sizes[0].key;
		const row = itemRow(getAnyItem(idx, key), key, idx);
		return {...row, name, cells: {...row.cells, name}, sort: {...row.sort, name}};
	}), [entries, picked, idx]);
	const filters = useMemo(() => itemFilterDefs(rows, t), [rows, t]);
	return <FilterList kind="item" ruleset={ruleset} rows={rows} columns={itemColumns(t)} filters={filters}
		onShow={r => setPopover(r.entity)}
		renderDetail={r => <EntityView kind="item" entity={r.entity.entity} />}
		action={{label: r => (r.key === picked ? t("common.selected") : t("common.select")), active: r => r.key === picked, onClick: r => onPick(r.key)}} />;
}

/** One item out of a long list, such as "a martial weapon". `text` names the picked item, `label` the kind. */
export function ItemPickButton ({entries, picked, ruleset, text, label, onPick}) {
	const t = useT();
	return <PickButton text={text} label={label} title={t("builder.pickItemTitle", {name: label})}>
		{close => <ItemList entries={entries} picked={picked} ruleset={ruleset} onPick={key => {
			onPick(key);
			close();
		}} />}
	</PickButton>;
}

/** 2014 custom background: the background whose equipment the character takes. `options` are {value, label, source}. */
export function PackagePickButton ({options, picked, text, label, onPick}) {
	return <PickButton text={text} label={label} title={label}>
		{close => <EntityPickList kind="background" options={options} value={picked ? [picked] : []} limit={1} onToggle={key => {
			onPick(key === picked ? "" : key);
			close();
		}} />}
	</PickButton>;
}
