// True while the window is not wider than a limit. Both limits are also media queries in styles.css.
import {useSyncExternalStore} from "react";

function maxWidth (px) {
	const query = `(max-width: ${px}px)`;
	const subscribe = onChange => {
		const media = window.matchMedia(query);
		media.addEventListener("change", onChange);
		return () => media.removeEventListener("change", onChange);
	};
	return () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

/** A phone or a small tablet: one column. */
export const useNarrow = maxWidth(800);
export const usePhone = maxWidth(600);
