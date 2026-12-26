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
export const PARTY_VIEWS = {party: "group", initiative: "initiative", partyTreasury: "treasury", partyNotes: "notes", partyPrepare: "prepare", partySettings: "settings"};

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

export function useRoute () {
	const [route, setRoute] = useState(() => parseHash(window.location.hash));
	useEffect(() => {
		const on = () => {
			setRoute(parseHash(window.location.hash));
			pageScroller().scrollTo(0, 0);
		};
		window.addEventListener("hashchange", on);
		return () => window.removeEventListener("hashchange", on);
	}, []);
	return route;
}
