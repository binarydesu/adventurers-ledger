// Where the app is in the page. In the static edition, the page around it belongs to a 5etools site.

/** The element for dialogs that must leave their place in the page. The styles of the static edition count only inside #ledger-app. */
export const portalRoot = () => document.getElementById("ledger-app") || document.body;

/** The element that scrolls the page. A 5etools page scrolls a box and not the window, except on a small screen. */
export function pageScroller () {
	const box = document.querySelector(".viewport-wrapper");
	return box && box.scrollHeight > box.clientHeight ? box : document.scrollingElement;
}
