// The banners of the sheet: what the DM sent to the group, and the offer to undo a rest.
import {useT} from "../../i18n/index.js";
import {Banner} from "../ui.jsx";
import {restTime} from "./RestDialog.jsx";

const REST_UNDO_MS = 60e3; // How long the sheet offers to undo a rest.
const REST_CALL_MS = 3600e3; // How long a call of the DM for a rest shows. Later, the group went on.

/** `rests` is the variant of the party for how long rests take. */
export function PartySignalBanner ({id, signal, rests, onDismiss, onRest}) {
	const t = useT();
	const level = signal.kind === "level";
	return <Banner testId="party-signal" onClose={onDismiss} hideAfter={level ? null : REST_CALL_MS} since={Date.parse(signal.at)}>
		<span className="banner__text">
			{t(`signal.got.${signal.kind}`)}{rests && !level ? ` ${t("rest.takesTime", {time: restTime(t, signal.kind, rests)})}` : null}
		</span>
		{level
			? <a className="btn btn-sm btn-primary" href={`#/c/${id}/levelup`} onClick={onDismiss}>{t("sheet.levelUp")}</a>
			: <button type="button" className="btn btn-sm btn-primary" aria-haspopup="dialog" onClick={() => onRest(signal.kind)}>{t("signal.open")}</button>}
	</Banner>;
}

export function RestUndoBanner ({rest, onClose, onUndo}) {
	const t = useT();
	return <Banner testId="rest-undo" onClose={onClose} hideAfter={REST_UNDO_MS} since={rest.at ?? null}>
		<span className="banner__text">{t(`rest.done.${rest.kind}`)}</span>
		<button type="button" className="btn btn-sm" onClick={onUndo}>{t("rest.undo")}</button>
	</Banner>;
}
