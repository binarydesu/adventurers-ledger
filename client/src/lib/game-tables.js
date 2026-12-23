// The tables of the encounter planner and the loot generator. They are the same for the whole session.
import {useEffect, useState} from "react";
import {get} from "./api.js";

let loading = null;

/** null while they load, and {} when the data does not have them. */
export function useGameTables () {
	const [tables, setTables] = useState(null);
	useEffect(() => {
		let live = true;
		loading ||= get("/api/data/game-tables").then(r => r.tables || {});
		loading.then(r => live && setTables(r)).catch(() => {
			loading = null; // the next page tries again
			if (live) setTables({});
		});
		return () => {
			live = false;
		};
	}, []);
	return tables;
}
