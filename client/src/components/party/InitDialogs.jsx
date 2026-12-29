// The dialogs at the start and the end of a fight.
import {useT} from "../../i18n/index.js";
import {keepNote} from "../../lib/note-draft.js";
import {navigate} from "../../lib/router.js";
import {endFight} from "@shared/initiative.js";
import {DieIcon, Modal} from "../ui.jsx";
import {reportText} from "./init-helpers.js";

/** The question before a fight starts while some combatants have no value. */
export function StartDialog ({open, total, onClose, onStart, onRollAndStart}) {
	const t = useT();
	const thenClose = start => () => {
		start();
		onClose();
	};
	return <Modal title={t("init.start")} onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn" onClick={thenClose(onStart)}>{t("init.startAnyway")}</button>
		<button type="button" className="btn btn-primary" onClick={thenClose(onRollAndStart)}><DieIcon /> {t("init.rollAndStart")}</button>
	</>}>
		<p>{t("init.startOpen", {n: open, total})}</p>
	</Modal>;
}

/** The end of a fight. Its report can go into a note of the party, which needs the connection. */
export function EndDialog ({partyId, init, offline, change, onClose}) {
	const t = useT();
	const end = () => change(endFight, t("init.clear"));
	const toNote = () => {
		keepNote(partyId, {title: t("init.report.title"), text: reportText(init, t)});
		end();
		navigate(`/party/${partyId}/notes`);
	};
	const clear = () => {
		end();
		onClose();
	};
	return <Modal title={t("init.clear")} onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn" disabled={offline} onClick={toNote}>{t("init.end.note")}</button>
		<button type="button" className="btn btn-primary" onClick={clear}>{t("init.clear")}</button>
	</>}>
		<p>{t("init.endHint")}</p>
		<p>{t("init.end.noteHint")}</p>
	</Modal>;
}
