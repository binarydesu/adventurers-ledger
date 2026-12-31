// Hash router: "#/c/abc123/build/class" -> {name: "build", params: {id, step}}
import {pageScroller} from "./page.js";
import {useEffect, useState} from "react";

const ROUTES = [
	["/", "roster"],
	["/new", "new"],
	["/c/:id/build/:step", "build"],
	["/c/:id/build", "build"],
	["/c/:id/sheet", "sheet"],
	["/c/:id/levelup", "levelup"],
	["/c/:id/plan", "plan"],
	["/c/:id/print", "print"],
	["/parties", "parties"],
	["/join/:invite", "join"],
	["/party/:id/initiative", "initiative"],
	["/party/:id/settings", "partySettings"],
	["/party/:id/notes", "partyNotes"],
	["/party/:id/treasury", "partyTreasury"],
	["/party/:id/prepare", "partyPrepare"],
	["/party/:id", "party"],
	["/data", "data"],
	["/homebrew", "homebrew"],
	["/tools", "tools"],
	["/users", "users"],
	["/admin", "admin"],
	["/account", "account"],
];

/** The pages of one party. They share their head and their navigation. */
export const PARTY_VIEWS = {
	party: "group", initiative: "initiative", partyTreasury: "treasury", partyNotes: "notes", partyPrepare: "prepare", partySettings: "settings",
};

const compiled = ROUTES.map(([pattern, name]) => {
	const keys = [];
	const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (m, k) => {
		keys.push(k);
		return "([^/]+)";
	})}$`);
	return {re, keys, name};
});

export function parseHash (hash) {
	const path = (hash || "").replace(/^#/, "") || "/";
	const [p, query] = path.split("?");
	for (const r of compiled) {
		const m = r.re.exec(p);
		if (m) {
			const params = {};
			try {
				r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
			} catch {
				break; // a damaged link, for example one that a messenger cut in a "%" code
			}
			return {name: r.name, params, query: new URLSearchParams(query || "")};
		}
	}
	return {name: "notfound", params: {}, query: new URLSearchParams()};
}

export function navigate (path) {
	if (`#${path}` !== window.location.hash) window.location.hash = path;
}

/** The invite of a link "#/join/<invite>?p=<settings>", with the settings (backend/static/invite.js). */
export function inviteOf ({params, query}) {
	const settings = query.get("p");
	return `${params.invite}${settings ? `?p=${settings}` : ""}`;
}

/** Goes on to `path` after an answer of the server, unless the user left the page `from` (a hash) while it was on its way. */
export function navigateFrom (from, path) {
	if (window.location.hash === from) navigate(path);
}

/** The address of the page that shows. The one of the window can be further already: its event comes later. */
let shown = typeof window === "undefined" ? "" : window.location.hash;
let hold = null; // {hash, ask, wanted} while something on the page is not saved

/**
 * Keeps the page while something on it is not saved. A link or "Back" then calls `ask(leave)`, and `leave()` goes on to the
 * other page. Returns a function that ends it.
 */
export function holdPage (ask) {
	const mine = {hash: shown, ask};
	hold = mine;
	return () => {
		if (hold === mine) hold = null;
	};
}

// The first listener of the window, so it can stop the event before a page hears of it (useRoute).
if (typeof window !== "undefined") {
	window.addEventListener("hashchange", e => {
		if (!hold) {
			shown = window.location.hash;
			return;
		}
		e.stopImmediatePropagation();
		const wanted = window.location.hash;
		if (wanted === hold.hash) return;
		window.history.pushState(null, "", hold.hash);
		const mine = Object.assign(hold, {wanted});
		mine.ask(() => {
			if (hold === mine) hold = null;
			// The answer can take a moment. The last click counts, also one whose event is still on its way.
			if (window.location.hash === mine.hash) window.location.hash = mine.wanted;
		});
	});
}

export function useRoute () {
	const [first] = useState(window.location.hash);
	const [route, setRoute] = useState(() => parseHash(first));
	useEffect(() => {
		const on = () => {
			setRoute(parseHash(window.location.hash));
			pageScroller().scrollTo(0, 0);
		};
		window.addEventListener("hashchange", on);
		// The address can change between the first render and this moment.
		if (window.location.hash !== first) setRoute(parseHash(window.location.hash));
		return () => window.removeEventListener("hashchange", on);
	}, [first]);
	return route;
}
