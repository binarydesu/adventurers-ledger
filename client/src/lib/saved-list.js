// A list on the server that one page changes: the prepared loot and the prepared encounters of the game master.
import {useCallback, useEffect, useRef, useState} from "react";
import {get} from "./api.js";
import {useApp} from "./app.jsx";

/**
 * Loads `url`, whose answers have the list under `key`. Changes run one after another, and each starts from the latest
 * answer of the server. `onAnswer` gets each answer to a change.
 * @returns {{list: object[]|null, failed: boolean, latest: {current: object[]}, queue: Function, reload: Function}}
 *   `queue(request)` calls request(latest list). It resolves to the answer of the server, or to null when the server
 *   refused. `failed` is true when there is no list because it did not load. The page then offers `reload` (`NoList`).
 */
export function useSavedList (url, key, onAnswer) {
	const {toast} = useApp();
	const [list, setList] = useState(null);
	const [failed, setFailed] = useState(false);
	const latest = useRef([]);
	const chain = useRef(Promise.resolve());
	const answer = useRef(onAnswer);
	answer.current = onAnswer;

	const show = useCallback(next => {
		latest.current = next;
		setList(next);
		setFailed(false);
	}, []);
	const load = useCallback(async () => {
		setFailed(false);
		try {
			show((await get(url))[key]);
		} catch (e) {
			toast(e.message, "error");
			setFailed(true);
		}
	}, [url, key, show, toast]);
	const enqueue = useCallback(work => {
		const next = chain.current.then(work);
		chain.current = next;
		return next;
	}, []);
	const reload = useCallback(() => enqueue(load), [enqueue, load]);
	useEffect(() => {
		reload();
	}, [reload]);

	const queue = useCallback(request => enqueue(async () => {
		try {
			const res = await request(latest.current);
			if (!res) return null;
			show(res[key]);
			answer.current?.(res);
			return res;
		} catch (e) {
			toast(e.message, "error");
			await load();
			return null;
		}
	}), [enqueue, key, load, show, toast]);
	return {list, failed: failed && !list, latest, queue, reload};
}
