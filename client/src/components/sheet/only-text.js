// Finds the values that stand only in the text of a feature, while the player looks at the tab "Features". Each feature
// needs the character calculated again, so the work goes on in small steps and the page stays quick.
import {useEffect, useMemo, useState} from "react";
import {createTextCheck, shownFeatureOf} from "@shared/engine/only-text.js";

/** Lets the page show first. */
const START_MS = 150;
/** A new list of the features comes with each change of the hit points. The result depends only on the build. */
const buildOf = char => JSON.stringify({...char, state: null, notes: null, updated: null});
const nothing = new Map();

/** Map of a shown feature -> the kinds of its values that the sheet does not have. */
export function useOnlyText (char, idx, features) {
	const build = useMemo(() => buildOf(char), [char]);
	const [found, setFound] = useState({build: null, kinds: []});

	useEffect(() => {
		const check = createTextCheck(char, idx);
		const kinds = [];
		let timer = setTimeout(function next () {
			if (kinds.length === features.length) return setFound({build, kinds});
			kinds.push(check.kindsOf(features[kinds.length]));
			timer = setTimeout(next, 0);
			return undefined;
		}, START_MS);
		return () => clearTimeout(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- "build" stands for the character and its features
	}, [build, idx]);

	return useMemo(() => {
		if (found.build !== build || found.kinds.length !== features.length) return nothing;
		const shown = new Map();
		found.kinds.forEach((kinds, i) => {
			if (!kinds.length) return;
			const feature = shownFeatureOf(features, i);
			shown.set(feature, [...new Set([...(shown.get(feature) || []), ...kinds])]);
		});
		return shown;
	}, [found, build, features]);
}
