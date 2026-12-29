// The state of the level-up page after "Level up". A reload of this browser tab shows the same decisions again.
import {useEffect, useState} from "react";

/**
 * `levelCount` is the number of levels of the character, or undefined while it loads. Returns {done, shown, lost}:
 * `shown` is {fresh: Set, older: Set} of the decisions, `lost` the planned entries that are not available any more.
 * `record(level, ages, lost)` sets them, `forget()` drops the stored ones.
 */
export function useLevelUpResult (id, levelCount) {
	const [done, setDone] = useState(false);
	const [lost, setLost] = useState([]);
	// Decisions stay visible after they are made, so they can be compared and read. Those of the new level and
	// those that were open before stand apart.
	const [shown, setShown] = useState(null);
	const storeKey = `ledger:levelup:${id}`;
	useEffect(() => {
		if (done || levelCount == null) return;
		try {
			const saved = JSON.parse(sessionStorage.getItem(storeKey) || "null");
			if (saved && saved.level === levelCount && Array.isArray(saved.fresh) && Array.isArray(saved.older)) {
				setShown({fresh: new Set(saved.fresh), older: new Set(saved.older)});
				if (Array.isArray(saved.lost)) setLost(saved.lost);
				setDone(true);
			}
		} catch { /* storage not available */ }
	}, [storeKey, levelCount, done]);
	const record = (level, ages, lostNow) => {
		setLost(lostNow);
		setShown({fresh: new Set(ages.fresh), older: new Set(ages.older)});
		setDone(true);
		try {
			sessionStorage.setItem(storeKey, JSON.stringify({level, ...ages, lost: lostNow}));
		} catch { /* storage not available */ }
	};
	const forget = () => {
		try {
			sessionStorage.removeItem(storeKey);
		} catch { /* storage not available */ }
	};
	return {done, shown, lost, record, forget};
}
