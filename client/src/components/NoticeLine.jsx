// A message above the page in one line, with the rest of it behind "Details". The user can close it. It comes back when it
// says something new.
import {useState} from "react";
import {storage} from "../lib/api.js";
import {useT} from "../i18n/index.js";

const storeKey = id => `ledger.notice.${id}`;

/**
 * `id` names the message in the storage of the browser, and `mark` is a short text for what it says now: a closed message
 * stays away as long as its mark is the same. `action` is a link or a button that is always there. `children` are the
 * details.
 */
export function NoticeLine ({id, mark, text, action, testId, children}) {
	const t = useT();
	const [closed, setClosed] = useState(() => storage.get(storeKey(id)));
	const [isOpen, setOpen] = useState(false);
	if (closed === mark) return null;
	const close = () => {
		storage.set(storeKey(id), mark);
		setClosed(mark);
	};
	return <div className="alert alert-warning notice-line no-print" role="status" data-testid={testId}>
		<div className="notice-line__row">
			<span className={isOpen ? "notice-line__text" : "notice-line__text notice-line__text--short"}>{text}</span>
			{action}
			{children ? <button type="button" className="btn btn-xs" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
				{t("common.details")}
			</button> : null}
			<button type="button" className="plain-btn banner__close" aria-label={t("common.dismiss")} title={t("common.dismiss")}
				onClick={close}>{"✕"}</button>
		</div>
		{isOpen ? <div className="notice-line__details">{children}</div> : null}
	</div>;
}
