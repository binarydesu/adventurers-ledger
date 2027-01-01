// The backend of the normal edition: the Ledger server. `client/vite.config.js` puts this file or `static.js`
// behind the name `@backend`. Both have the same exports.
import {ApiError} from "../lib/api-error.js";

/** Send one request to the API. Always sends the CSRF header; errors become ApiError. */
export async function request (path, {method = "GET", body, signal} = {}) {
	const headers = {"X-Requested-With": "ledger"};
	if (body !== undefined) headers["Content-Type"] = "application/json";
	let res;
	try {
		res = await fetch(path, {method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: "same-origin", signal});
	} catch (e) {
		if (e.name === "AbortError") throw e;
		throw new ApiError(0, "network", "Server not reachable");
	}
	if (res.status === 204) return null;
	let data = null;
	try {
		data = await res.json();
	} catch { /* empty */ }
	if (!res.ok) throw new ApiError(res.status, data?.error || "error", data?.message || res.statusText);
	return data;
}

/** The rules data as one bundle. */
export const loadBundle = () => request("/api/data/compendium");

/** The address of a picture of the data source. */
export const imageUrl = path => `/api/img/${path.split("/").map(encodeURIComponent).join("/")}`;

/** The server reads the pictures and has the login of the data source, so the address is always enough. */
export const loadImage = () => null;

/** The address of the uploaded picture of a character. `char` is a row of the API. */
export const portraitUrl = (id, char) => (char.portrait ? `/api/characters/${id}/portrait` : null);

const EVENTS = ["character", "roll", "initiative", "party", "notes", "clocks", "sidekicks", "treasury", "signal"];

/** The live events of a party: `onEvent(name, data)` and `onState(connected)`. The browser connects again by itself. */
export function openEvents (partyId, onEvent, onState) {
	const source = new EventSource(`/api/parties/${encodeURIComponent(partyId)}/events`, {withCredentials: true});
	source.onopen = () => onState(true);
	source.onerror = () => onState(false);
	for (const name of EVENTS) source.addEventListener(name, e => {
		let data;
		try {
			data = JSON.parse(e.data);
		} catch {
			return; // not from this app
		}
		onEvent(name, data);
	});
	return () => source.close();
}

/** Only for the static edition. */
export const inviteUrl = () => "";
export const siteContentInfo = () => null;
export const inviteParty = () => null;
export const inviteBrews = () => ({brews: [], repo: null});
export const loadInviteBrews = async sources => sources;
export const openStateCopy = () => null;
export const gameData = null;
export const findRoller = async () => null;
export const siteHover = () => null;
export const contentManager = null;
export const siteEncounters = null;

/** The server gives new data at the next load of the page. */
export const onNewData = () => {};
