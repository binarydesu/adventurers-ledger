// The names of entries in the rules texts: a button for an entry of the app, a link to a page of 5etools, or a button for
// an entry that only the 5etools site around the page has. On such a site, each one shows the hover window of the site.
import {useEffect, useRef} from "react";
import {siteHover} from "@backend";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";

/** The props for an element that shows the window of the site while the mouse is on it. A finger has no such window. */
function useHover (tag, body) {
	const shown = useRef(null); // {window, element} while the mouse is on the element
	const hide = e => {
		shown.current?.window.leave(e, shown.current.element);
		shown.current = null;
	};
	useEffect(() => () => hide({}), []);
	return {
		hide,
		props: {
			onPointerEnter: e => {
				const window = e.pointerType === "mouse" ? siteHover(tag, body) : null;
				if (!window) return;
				shown.current = {window, element: e.currentTarget};
				window.show(e, e.currentTarget);
			},
			onPointerMove: e => shown.current?.window.move(e, e.currentTarget),
			onPointerLeave: hide,
		},
	};
}

/** An entry of the app. A click opens the window of the app. */
export function EntryRef ({tag, body, onOpen, children}) {
	const {hide, props} = useHover(tag, body);
	return <button type="button" className="rd__ref" {...props} onClick={e => {
		e.stopPropagation();
		hide({}); // the window of the app opens over it
		onOpen();
	}}>{children}</button>;
}

/** An entry with a page on the 5etools website. */
export function PageRef ({tag, body, href, children}) {
	const {props} = useHover(tag, body);
	return <a href={href} target="_blank" rel="noopener noreferrer" {...props}>{children}</a>;
}

/** The tags of entries that the app neither has nor links. */
const SITE_TAGS = new Set([
	"skill", "sense", "itemMastery", "itemProperty", "table", "hazard", "trap", "object", "vehicle", "vehupgrade", "card", "deck", "psionic",
	"reward", "cult", "boon", "recipe", "facility", "charoption",
]);

/** Whether the site around this page can show the entry of this tag. */
export const inSite = (tag, body) => SITE_TAGS.has(tag) && siteHover(tag, body) !== null;

/** An entry that only the site has. A click opens its window, and the window stays until the user closes it. */
export function SiteRef ({tag, body, name, children}) {
	const t = useT();
	const {toast} = useApp();
	const {hide, props} = useHover(tag, body);
	return <button type="button" className="rd__ref rd__ref--site" {...props} onClick={async e => {
		e.stopPropagation();
		const element = e.currentTarget;
		hide({});
		if (!await siteHover(tag, body).open(e, element)) toast(t("entries.notInSite", {name}), "error");
	}}>{children}</button>;
}
