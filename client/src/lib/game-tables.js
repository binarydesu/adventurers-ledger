// The tables of the encounter planner and the loot generator. They are the same for the whole session, so all users of
// this hook share one request.
import {useEffect, useSyncExternalStore} from "react";
import {get} from "./api.js";

let state = {tables: null, failed: false};
let running = false;
const listeners = new Set();
const subscribe = listener => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

async function load () {
	if (running || (state.tables && !state.failed)) return;
	running = true;
	try {
		state = {tables: (await get("/api/data/game-tables")).tables || {}, failed: false};
	} catch {
		state = {tables: {}, failed: true}; // the next page tries again
	}
	running = false;
	for (const listener of listeners) listener();
}

/** `tables` is null while they load, and {} when the data does not have them or the request `failed`. */
export function useGameTables () {
	const {tables, failed} = useSyncExternalStore(subscribe, () => state);
	useEffect(() => {
		load();
	}, []);
	return {tables, failed, retry: load};
}
