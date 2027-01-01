// What a form of a thing that exists shows in place of "Save": whether the changes are stored, and the way back.
import {useT} from "../i18n/index.js";

/** `state` is that of lib/autosave.js, or null before the first change. `problem` says why a value waits in the form. */
export function SaveState ({state, problem, className = "edit-state"}) {
	const t = useT();
	const reason = problem || (state?.status === "error" ? state.message : null);
	let text = t("common.autosave");
	if (reason) text = t("common.notSavedBecause", {reason});
	else if (state) text = t(state.status === "saving" ? "common.saving" : "common.saved");
	return <span className={`small ${reason ? "text-danger" : "muted"} ${className}`} role="status">{text}</span>;
}

/** The state, "Undo changes" and "Done". `size` is a class such as "btn-sm". */
export function EditButtons ({state, problem, canUndo, onUndo, onDone, size = ""}) {
	const t = useT();
	return <>
		<SaveState state={state} problem={problem} />
		<button type="button" className={`btn ${size}`} disabled={!canUndo} onClick={onUndo}>{t("common.undoChanges")}</button>
		<button type="button" className={`btn btn-primary ${size}`} onClick={onDone}>{t("common.done")}</button>
	</>;
}
