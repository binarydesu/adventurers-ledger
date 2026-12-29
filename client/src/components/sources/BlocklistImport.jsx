// "Import 5etools blocklist": the button, its file field, and a dialog that says what the file does before
// "Apply" changes the form. The content settings of the server and the sources of a party use it.
import {useRef, useState} from "react";
import {createPortal} from "react-dom";
import {portalRoot} from "../../lib/page.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {BLOCKLIST_LIMITS, BlocklistError, parseBlocklistText} from "@shared/engine/blocklist.js";

const NAMES_SHOWN = 12;
const SKIP_REASONS = ["category", "wildcard", "unknownSource", "invalid"];

/** "1 source", "3 single entries": `kind` is "sources" or "entries". */
export const countText = (t, kind, n) => t(`content.import.${kind}`, {n, s: n === 1 ? "" : "s", y: n === 1 ? "y" : "ies"});

const shortList = (t, names) => {
	const list = names.slice(0, NAMES_SHOWN).join(", ");
	return names.length > NAMES_SHOWN ? t("content.import.more", {list, n: names.length - NAMES_SHOWN}) : list;
};

async function readFile (file, knownIds) {
	try {
		// The size check comes first, so that a huge file is not read at all.
		if (file.size > BLOCKLIST_LIMITS.bytes) throw new BlocklistError("tooLarge");
		return {name: file.name, parsed: parseBlocklistText(await file.text(), knownIds)};
	} catch (e) {
		return {name: file.name, error: e instanceof BlocklistError ? e.code : "notJson"};
	}
}

function Summary ({parsed, result}) {
	const t = useT();
	const {unknownSources, skipped} = parsed;
	const reasons = SKIP_REASONS.map(reason => ({reason, list: skipped.filter(s => s.reason === reason)})).filter(r => r.list.length);
	return <>
		<p><b>{result.headline}</b></p>
		{result.warning ? <div className="alert alert-warning">{result.warning}</div> : null}
		{result.notes.map(note => <p key={note}>{note}</p>)}
		{unknownSources.length
			? <p>{t("content.import.unknown", {sources: countText(t, "sources", unknownSources.length), list: shortList(t, unknownSources)})}</p>
			: null}
		{skipped.length ? <>
			<p>{t("content.import.skipped", {n: skipped.length})}</p>
			<ul>{reasons.map(({
				reason, list
			}) => <li key={reason}>
				{t(`content.import.skip.${reason}`, {n: list.length, categories: shortList(t, [...new Set(list.map(s => s.category))])})}
			</li>)}</ul>
		</> : null}
	</>;
}

/**
 * @param {string[]} knownIds the ids of the sources in the data
 * @param {(parsed: object) => {headline: string, warning: ?string, notes: string[], apply: ?() => void}} plan
 *   what the file does to the form. Without `apply`, the file changes nothing.
 */
export function BlocklistImport ({knownIds, plan, className = "btn btn-xs"}) {
	const t = useT();
	const {toast} = useApp();
	const input = useRef(null);
	const [file, setFile] = useState(null);
	const close = () => setFile(null);
	const result = file?.parsed ? plan(file.parsed) : null;
	return <>
		<button type="button" className={className} onClick={() => input.current?.click()}>{t("content.import")}</button>
		<input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={async e => {
			const chosen = e.target.files?.[0];
			// The same file can be chosen again.
			e.target.value = "";
			if (chosen) setFile(await readFile(chosen, knownIds));
		}} />
		{/* Outside the page: a button of the dialog must not send the form around the import button. */}
		{file ? createPortal(<Modal title={t("content.import")} onClose={close} footer={result?.apply ? <>
			<span className="grow small muted">{t("content.import.hint")}</span>
			<button type="button" className="btn" onClick={close}>{t("common.cancel")}</button>
			<button type="button" className="btn btn-primary" onClick={() => {
				result.apply();
				toast(t("content.import.applied"), "success");
				close();
			}}>{t("content.import.apply")}</button>
		</> : <button type="button" className="btn" onClick={close}>{t("common.close")}</button>}>
			<div className="import-summary">
				<p className="small muted">{file.name}</p>
				{file.error ? <div className="alert alert-danger" role="alert">{t(`content.import.error.${file.error}`)}</div> : <Summary parsed={file.parsed}
					result={result} />}
			</div>
		</Modal>, portalRoot()) : null}
	</>;
}
